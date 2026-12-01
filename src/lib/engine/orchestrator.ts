import { q, q1, getSetting, type Row } from "@/lib/db";
import { SEARCH_TERMS } from "@/config/variants";
import { getAdapter } from "./adapters";
import { politeFetch, BlockedError, RobotsError } from "./http";
import { ingestListing, emptyStats, refreshVehicle, type IngestStats } from "./ingest";
import { noteDomain, runDiscovery } from "./discovery";
import type { AdapterContext, QueryLog } from "./types";

type Limits = { max_detail_fetches_per_run: number; manual_search_cooldown_seconds: number; source_concurrency: number; request_delay_ms: number };
const MAX_ATTEMPTS = 3;

export async function activeRun(): Promise<Row | null> {
  return q1("select * from search_runs where status in ('en_cola','en_curso') order by started_at desc limit 1");
}

/** Crea una búsqueda. Si ya hay una en curso (o se acaba de lanzar una manual) devuelve esa: nunca se duplican. */
export async function startRun(trigger: "manual" | "cron" | "admin"): Promise<{ run: Row; created: boolean; reason?: string }> {
  // Una búsqueda sin latido durante 10 minutos se da por caída y se cierra para no bloquear las siguientes.
  await q("update search_runs set status = 'fallida', finished_at = now(), report = jsonb_build_object('error','Búsqueda interrumpida (sin actividad durante 10 minutos)') where status in ('en_cola','en_curso') and heartbeat_at < now() - interval '10 minutes'");
  const act = await activeRun();
  if (act) return { run: act, created: false, reason: "Ya hay una búsqueda en curso" };
  const limits = await getSetting<Limits>("limits");
  if (trigger === "manual") {
    const recent = await q1("select * from search_runs where status = 'completada' and finished_at > now() - ($1::int * interval '1 second') order by finished_at desc limit 1", [limits.manual_search_cooldown_seconds]);
    if (recent) return { run: recent, created: false, reason: "Se acaba de completar una búsqueda; se muestran sus resultados" };
  }
  let run: Row;
  try {
    run = (await q1("insert into search_runs (trigger, status) values ($1,'en_cola') returning *", [trigger]))!;
  } catch {
    const again = await activeRun(); // otra petición simultánea ganó la carrera (índice único)
    if (again) return { run: again, created: false, reason: "Ya hay una búsqueda en curso" };
    throw new Error("No se pudo crear la búsqueda");
  }
  const sources = await q("select * from source_registry where enabled = true and adapter is not null and status in ('operativa','inaccesible') order by priority desc");
  for (const s of sources) {
    if (s.adapter === "websearch" && !process.env.BRAVE_SEARCH_API_KEY) continue;
    await q("insert into search_tasks (run_id, source_id, kind, status) values ($1,$2,'fuente','pendiente') on conflict do nothing", [run.id, s.id]);
  }
  await q("insert into search_tasks (run_id, kind, status) values ($1,'descubrimiento','pendiente')", [run.id]);
  await q("insert into search_tasks (run_id, kind, status) values ($1,'finalizar','pendiente')", [run.id]);
  return { run, created: true };
}

async function claimTask(runId: string): Promise<Row | null> {
  return q1(
    `update search_tasks set status = 'en_curso', started_at = now(), attempts = attempts + 1
     where id = (select id from search_tasks where run_id = $1 and kind <> 'finalizar' and status = 'pendiente' and next_attempt_at <= now() order by id limit 1 for update skip locked)
     returning *`, [runId]);
}

async function runSourceTask(task: Row, runId: string): Promise<void> {
  const source = (await q1("select * from source_registry where id = $1", [task.source_id]))!;
  const adapter = getAdapter(source.adapter, source.id);
  const limits = await getSetting<Limits>("limits");
  const extra = await getSetting<string[]>("extra_search_terms");
  const stats: IngestStats = emptyStats();
  const queries: QueryLog[] = [];
  const t0 = Date.now();
  let httpStatus: number | null = null;
  const fresh = new Set((await q("select external_id from listings where source_id = $1 and detail_fetched_at > now() - interval '6 days'", [source.id])).map((r) => r.external_id));
  let budget = limits.max_detail_fetches_per_run;
  // Latido: renueva la marca de la tarea y de la búsqueda (como mucho cada 10 s).
  let lastBeat = 0;
  const beat = async () => { if (Date.now() - lastBeat < 10000) return; lastBeat = Date.now(); await q("update search_tasks set started_at = now() where id = $1", [task.id]); await q("update search_runs set heartbeat_at = now() where id = $1", [runId]); };
  const saveProgress = () => q("update search_tasks set result = $2::jsonb where id = $1", [task.id, JSON.stringify({ ...stats, queries: queries.length })]);
  const ctx: AdapterContext = {
    sourceId: source.id, config: source.config ?? {}, terms: [...SEARCH_TERMS, ...(Array.isArray(extra) ? extra : [])],
    fetch: async (url) => { await beat(); const r = await politeFetch(url, { delayMs: limits.request_delay_ms }); httpStatus = r.status; return r; },
    hasFreshDetail: (id) => fresh.has(id),
    takeDetailBudget: () => budget-- > 0,
    logQuery: (qq) => { queries.push(qq); },
    logError: (url, stage, message) => { void q("insert into extraction_errors (run_id, source_id, url, stage, message) values ($1,$2,$3,$4,$5)", [runId, source.id, url, stage, message.slice(0, 500)]); },
    seenDomain: (d, u) => { void noteDomain(d, u, `agregador: ${source.name}`).catch(() => {}); },
  };
  try {
    if (!adapter) throw new Error("Fuente sin adaptador");
    const result = await adapter.search(ctx);
    for (const qq of queries) {
      await q(`insert into search_queries (source_id, url, label, last_run_id, last_fetched_at, last_status, content_hash, results_count)
               values ($1,$2,$3,$4,now(),$5,$6,$7) on conflict (source_id, url) do update set label = excluded.label, last_run_id = excluded.last_run_id, last_fetched_at = now(),
               last_status = excluded.last_status, results_count = excluded.results_count,
               unchanged_count = case when search_queries.content_hash = excluded.content_hash then search_queries.unchanged_count + 1 else 0 end, content_hash = excluded.content_hash`,
        [source.id, qq.url, qq.label, runId, qq.status, qq.hash ?? null, qq.count]);
    }
    const french = result.listings.filter((l) => !l.country || /^(fr|france)$/i.test(l.country));
    for (const l of french) {
      try { await ingestListing(l, source.id, runId, stats); }
      catch (e) { ctx.logError(l.url, "ingesta", String((e as Error).message)); }
      await beat();
      if (stats.detected % 5 === 0) await saveProgress();
    }
    // Disponibilidad: un anuncio solo se da por retirado tras DOS verificaciones fallidas consecutivas en búsquedas correctas.
    const unseen = await q("select id, url, vehicle_id, missing_count from listings where source_id = $1 and (last_run_id is null or last_run_id <> $2) and availability <> 'retirado' and classification <> 'no_relevante'", [source.id, runId]);
    let verified = 0;
    for (const u of unseen) {
      let gone = result.complete;
      if (!result.complete) {
        if (verified++ >= 10) continue;
        try { const r = await politeFetch(u.url, { retries: 0, delayMs: limits.request_delay_ms }); gone = r.status === 404 || r.status === 410; if (!gone) { await q("update listings set last_verified_at = now(), missing_count = 0, availability = 'disponible' where id = $1", [u.id]); continue; } }
        catch { continue; } // fallo temporal: no cuenta como ausencia
      }
      if (gone) {
        await q("update listings set missing_count = missing_count + 1, availability = case when missing_count + 1 >= 2 then 'retirado' else 'no_verificado' end, last_verified_at = now() where id = $1", [u.id]);
        if (u.vehicle_id) await refreshVehicle(u.vehicle_id);
      }
    }
    await q("insert into source_health (source_id, run_id, ok, http_status, duration_ms, listings_found) values ($1,$2,true,$3,$4,$5)", [source.id, runId, httpStatus, Date.now() - t0, stats.detected]);
    await q("update source_registry set status = 'operativa', last_success_at = now(), consecutive_failures = 0, total_listings_found = total_listings_found + $2, updated_at = now() where id = $1", [source.id, stats.detected]);
    await q("update search_tasks set status = 'completada', finished_at = now(), error = null, result = $2::jsonb where id = $1", [task.id, JSON.stringify({ ...stats, queries: queries.length, complete: result.complete })]);
  } catch (e) {
    const blocked = e instanceof BlockedError || e instanceof RobotsError;
    const msg = String((e as Error).message ?? e).slice(0, 500);
    const final = blocked || task.attempts >= MAX_ATTEMPTS;
    await q("insert into extraction_errors (run_id, source_id, stage, message) values ($1,$2,'fuente',$3)", [runId, source.id, msg]);
    await q("insert into source_health (source_id, run_id, ok, http_status, duration_ms, listings_found, error) values ($1,$2,false,$3,$4,$5,$6)", [source.id, runId, blocked ? (e as BlockedError).status ?? null : httpStatus, Date.now() - t0, stats.detected, msg]);
    await q("update source_registry set last_failure_at = now(), consecutive_failures = consecutive_failures + 1, status = case when $2 then 'inaccesible' else status end, updated_at = now() where id = $1", [source.id, final]);
    if (final) await q("update search_tasks set status = 'fallida', finished_at = now(), error = $2, result = $3::jsonb where id = $1", [task.id, msg, JSON.stringify({ ...stats, queries: queries.length })]);
    else await q("update search_tasks set status = 'pendiente', error = $2, next_attempt_at = now() + ($3::int * interval '1 second') where id = $1", [task.id, msg, 20 * 2 ** task.attempts]);
  }
}

async function runTask(task: Row, runId: string) {
  if (task.kind === "fuente") return runSourceTask(task, runId);
  try {
    const r = await runDiscovery();
    await q("update search_tasks set status = 'completada', finished_at = now(), result = $2::jsonb where id = $1", [task.id, JSON.stringify(r)]);
  } catch (e) {
    await q("update search_tasks set status = 'fallida', finished_at = now(), error = $2 where id = $1", [task.id, String((e as Error).message).slice(0, 500)]);
  }
}

async function finalize(runId: string) {
  const fin = await q1("update search_tasks set status = 'en_curso', started_at = now() where run_id = $1 and kind = 'finalizar' and status = 'pendiente' returning id", [runId]);
  if (!fin) return;
  const progress = await getProgress(runId);
  const cost = (await q1("select coalesce(sum(cost_usd),0)::float8 as c from api_usage where run_id = $1", [runId]))?.c ?? 0;
  const errors = (await q1("select count(*)::int as n from extraction_errors where run_id = $1", [runId]))?.n ?? 0;
  const totals = await q1("select count(*) filter (where classification = 'confirmado' and availability <> 'retirado')::int as confirmados, count(*) filter (where classification in ('probable','pendiente') and availability <> 'retirado')::int as dudosos, count(*) filter (where availability = 'retirado' and classification <> 'no_relevante')::int as retirados from vehicles");
  const report = { ...progress, coste_usd: cost, errores: errors, totales: totals, generado: new Date().toISOString() };
  const allFailed = progress.fuentes.total > 0 && progress.fuentes.fallidas === progress.fuentes.total;
  await q("update search_tasks set status = 'completada', finished_at = now() where id = $1", [fin.id]);
  await q("update search_runs set status = $2, finished_at = now(), heartbeat_at = now(), stats = $3::jsonb, report = $4::jsonb, cost_usd = $5 where id = $1", [runId, allFailed ? "fallida" : "completada", JSON.stringify(progress.contadores), JSON.stringify(report), cost]);
}

/** Procesa tareas de una búsqueda durante `budgetMs` como máximo. Devuelve true cuando la búsqueda ha terminado. */
export async function processRun(runId: string, budgetMs = 45000): Promise<boolean> {
  const t0 = Date.now();
  const limits = await getSetting<Limits>("limits");
  await q("update search_runs set status = 'en_curso', heartbeat_at = now() where id = $1 and status = 'en_cola'", [runId]);
  // Tareas huérfanas: cada tarea renueva su marca (started_at) mientras trabaja; 90 s sin renovarla = instancia cortada → vuelve a la cola.
  const requeue = () => q("update search_tasks set status = 'pendiente' where run_id = $1 and status = 'en_curso' and kind <> 'finalizar' and started_at < now() - interval '90 seconds'", [runId]);
  await requeue();
  const worker = async () => {
    while (Date.now() - t0 < budgetMs) {
      const task = await claimTask(runId);
      if (!task) {
        const open = await q1("select count(*)::int as n from search_tasks where run_id = $1 and kind <> 'finalizar' and status in ('pendiente','en_curso')", [runId]);
        if (!open?.n) return;
        await new Promise((r) => setTimeout(r, 3000));
        await requeue();
        await q("update search_runs set heartbeat_at = now() where id = $1", [runId]);
        continue;
      }
      await runTask(task, runId);
      await q("update search_runs set heartbeat_at = now() where id = $1", [runId]);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, limits.source_concurrency) }, worker));
  const open = await q1("select count(*)::int as n from search_tasks where run_id = $1 and kind <> 'finalizar' and status in ('pendiente','en_curso')", [runId]);
  if (!open?.n) { await finalize(runId); return true; }
  return false;
}

/** Progreso REAL de una búsqueda, calculado a partir de las tareas registradas (sin porcentajes inventados). */
export async function getProgress(runId: string) {
  const run = await q1("select * from search_runs where id = $1", [runId]);
  const tasks = await q("select t.*, s.name as source_name from search_tasks t left join source_registry s on s.id = t.source_id where t.run_id = $1 order by t.id", [runId]);
  const src = tasks.filter((t) => t.kind === "fuente");
  const sum = (k: string) => src.reduce((n, t) => n + (t.result?.[k] ?? 0), 0);
  return {
    id: runId, estado: run?.status ?? "desconocida", origen: run?.trigger, inicio: run?.started_at, fin: run?.finished_at,
    fuentes: {
      total: src.length, consultadas: src.filter((t) => t.status === "completada").length, en_curso: src.filter((t) => t.status === "en_curso").length,
      pendientes: src.filter((t) => t.status === "pendiente").length, fallidas: src.filter((t) => t.status === "fallida").length,
      detalle: src.map((t) => ({ id: t.source_id, nombre: t.source_name, estado: t.status, intentos: t.attempts, error: t.error, anuncios: t.result?.detected ?? 0, confirmados: t.result?.confirmed ?? 0 })),
    },
    contadores: {
      anuncios_detectados: sum("detected"), bx_turbo_confirmados: sum("confirmed"), probables: sum("probable"), pendientes_confirmacion: sum("pending"),
      no_relevantes: sum("irrelevant"), duplicados_agrupados: sum("duplicates"), nuevos_vehiculos: sum("created"), reducciones_precio: sum("priceDrops"), traducciones: sum("translated"),
    },
  };
}
