import { q, q1 } from "@/lib/db";
import { politeFetch, BlockedError, RobotsError, jsonLdBlocks } from "./http";
import { braveSearch } from "./adapters/websearch";

const IGNORE = /google\.|bing\.|facebook\.|instagram\.|youtube\.|wikipedia\.|twitter\.|x\.com|pinterest\.|tiktok\./i;

/** Registra un dominio visto durante una búsqueda como candidato a nueva fuente. */
export async function noteDomain(domain: string, url: string | undefined, via: string) {
  const d = domain.toLowerCase().replace(/^www\./, "");
  if (!d.includes(".") || IGNORE.test(d)) return;
  const known = await q1("select 1 as x from source_registry where domain = $1 or $1 like '%' || domain", [d]);
  if (known) return;
  await q("insert into discovery_candidates (domain, url, found_via) values ($1,$2,$3) on conflict (domain) do update set mentions = discovery_candidates.mentions + 1", [d, url ?? null, via]);
}

/**
 * Agente de descubrimiento: (1) busca nuevas webs con la API de búsqueda si está configurada,
 * (2) evalúa candidatos pendientes: acceso, robots.txt, datos estructurados y relevancia.
 * No integra nada automáticamente sin validación: marca «integrable» para revisión en el panel.
 */
export async function runDiscovery(maxEvaluations = 4): Promise<{ searched: number; evaluated: number; integrable: number }> {
  let searched = 0;
  if (process.env.BRAVE_SEARCH_API_KEY) {
    for (const qy of ["annonces Citroën BX occasion collection", "vente voitures anciennes youngtimers Citroën annonces", "club Citroën BX petites annonces"]) {
      try { for (const h of (await braveSearch(qy)) ?? []) { await noteDomain(new URL(h.url).hostname, h.url, `búsqueda web: ${qy}`); searched++; } } catch { /* la búsqueda web es opcional */ }
    }
  }
  const pending = await q("select * from discovery_candidates where status = 'nuevo' order by mentions desc, first_seen_at asc limit $1", [maxEvaluations]);
  let integrable = 0;
  for (const c of pending) {
    let status = "evaluado"; let http: number | null = null; let robotsOk: boolean | null = true; let structured = false; let relevant = false; let notes = "";
    try {
      const r = await politeFetch(`https://www.${c.domain}/`, { retries: 0, timeoutMs: 12000 }).catch(async (e) => { if (e instanceof BlockedError || e instanceof RobotsError) throw e; return politeFetch(`https://${c.domain}/`, { retries: 0, timeoutMs: 12000 }); });
      http = r.status;
      structured = jsonLdBlocks(r.text).some((b) => /Vehicle|Car|Product|ItemList/.test(JSON.stringify((b as Record<string, unknown>)?.["@type"] ?? "")));
      relevant = /citro[ëe]n/i.test(r.text) && /annonce|occasion|vente|ench[èe]re/i.test(r.text);
      if (r.status === 200 && relevant && structured) { status = "integrable"; integrable++; notes = "Accesible, con datos schema.org: integrable con el adaptador configurable."; }
      else if (r.status === 200 && relevant) notes = "Accesible y relevante, pero sin datos estructurados: requiere adaptador a medida.";
      else notes = r.status === 200 ? "Accesible, sin indicios de anuncios de Citroën en la portada." : `Respuesta HTTP ${r.status}.`;
    } catch (e) {
      if (e instanceof RobotsError) { robotsOk = false; status = "descartado"; notes = "robots.txt no permite el acceso."; }
      else if (e instanceof BlockedError) { http = e.status ?? null; status = "descartado"; notes = `${e.message}. No se elude; solo cobertura indirecta vía agregador.`; }
      else notes = `No se pudo evaluar: ${(e as Error).message}`;
    }
    const quality = Math.min(1, (relevant ? 0.4 : 0) + (structured ? 0.3 : 0) + (http === 200 ? 0.1 : 0) + Math.min(0.2, c.mentions * 0.02));
    await q("update discovery_candidates set status = $2, http_status = $3, robots_ok = $4, has_structured_data = $5, relevant = $6, quality_score = $7, notes = $8, evaluated_at = now() where id = $1", [c.id, status, http, robotsOk, structured, relevant, quality, notes]);
  }
  return { searched, evaluated: pending.length, integrable };
}
