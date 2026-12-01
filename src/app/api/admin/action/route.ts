import { q, q1, setSetting, getSetting } from "@/lib/db";
import { isAdmin } from "@/lib/admin";
import { startRun } from "@/lib/engine/orchestrator";
import { refreshVehicle } from "@/lib/engine/ingest";
import { kickRun } from "@/lib/runner";

export const dynamic = "force-dynamic";
export const maxDuration = 300;
/* eslint-disable @typescript-eslint/no-explicit-any */
const uuid = (s: unknown): s is string => typeof s === "string" && /^[0-9a-f-]{36}$/i.test(s);
const bad = (m: string) => Response.json({ error: m }, { status: 400 });

export async function POST(req: Request) {
  if (!(await isAdmin())) return Response.json({ error: "No autorizado" }, { status: 401 });
  if (req.headers.get("origin") && new URL(req.headers.get("origin")!).host !== new URL(req.url).host) return Response.json({ error: "Origen no permitido" }, { status: 403 });
  const b = (await req.json().catch(() => ({}))) as any;
  switch (b.action) {
    case "toggle_source": {
      const s = await q1("select * from source_registry where id = $1", [String(b.id)]);
      if (!s) return bad("Fuente desconocida");
      if (!s.adapter && b.enabled) return bad("Esta fuente no tiene adaptador: no se puede activar");
      if (s.status === "bloqueada" && b.enabled) return bad("Fuente bloqueada por su propietario: no se activa para no eludir su protección");
      await q("update source_registry set enabled = $2, status = case when $2 and status in ('pendiente','desactivada') then 'operativa' when not $2 and status = 'inaccesible' then 'operativa' else status end, updated_at = now() where id = $1", [s.id, !!b.enabled]);
      break;
    }
    case "set_schedule": {
      const hour = Number(b.hour);
      if (!Number.isInteger(hour) || hour < 0 || hour > 23) return bad("Hora no válida");
      await setSetting("schedule", { hour, timezone: "Europe/Paris", enabled: b.enabled !== false });
      break;
    }
    case "set_terms": {
      if (!Array.isArray(b.terms)) return bad("Lista no válida");
      await setSetting("extra_search_terms", b.terms.map((t: unknown) => String(t).trim().slice(0, 80)).filter(Boolean).slice(0, 40));
      break;
    }
    case "set_limits": {
      const cur = await getSetting<Record<string, number>>("limits");
      const next: Record<string, number> = { ...cur };
      for (const k of Object.keys(cur)) if (b.limits?.[k] != null && Number.isFinite(Number(b.limits[k])) && Number(b.limits[k]) >= 0) next[k] = Number(b.limits[k]);
      next.source_concurrency = Math.min(5, Math.max(1, Math.round(next.source_concurrency)));
      next.request_delay_ms = Math.max(500, next.request_delay_ms);
      await setSetting("limits", next);
      break;
    }
    case "classify_vehicle": {
      if (!uuid(b.id) || !["confirmado", "probable", "pendiente", "no_relevante"].includes(b.classification)) return bad("Datos no válidos");
      await q("update vehicles set classification = $2, manual_override = true, confidence = 1, reasons = reasons || $3::jsonb, updated_at = now() where id = $1", [b.id, b.classification, JSON.stringify([`Revisión manual del administrador: ${b.classification}`])]);
      break;
    }
    case "split_listing": {
      if (!uuid(b.listingId)) return bad("Anuncio no válido");
      const l = await q1("select * from listings where id = $1", [b.listingId]);
      if (!l?.vehicle_id) return bad("El anuncio no está agrupado");
      const nv = (await q1("insert into vehicles (classification, confidence) values ($1,$2) returning id", [l.classification, l.confidence]))!.id;
      await q("update listings set vehicle_id = $2 where id = $1", [l.id, nv]);
      await q("update listing_sources set vehicle_id = $2 where listing_id = $1", [l.id, nv]);
      await q("update price_history set vehicle_id = $2 where listing_id = $1", [l.id, nv]);
      await q("update duplicate_clusters set status = 'separado', vehicle_id = $2 where listing_id = $1", [l.id, nv]);
      await refreshVehicle(l.vehicle_id); await refreshVehicle(nv);
      break;
    }
    case "confirm_cluster": {
      await q("update duplicate_clusters set status = 'confirmado' where id = $1", [Number(b.id)]);
      break;
    }
    case "merge_vehicles": {
      if (!uuid(b.from) || !uuid(b.into) || b.from === b.into) return bad("Vehículos no válidos");
      const ls = await q("select id from listings where vehicle_id = $1", [b.from]);
      const target = await q1("select primary_listing_id from vehicles where id = $1", [b.into]);
      if (!target) return bad("Vehículo de destino desconocido");
      for (const l of ls) {
        await q("update listings set vehicle_id = $2 where id = $1", [l.id, b.into]);
        await q("update listing_sources set vehicle_id = $2 where listing_id = $1", [l.id, b.into]);
        await q("update price_history set vehicle_id = $2 where listing_id = $1", [l.id, b.into]);
        await q("insert into duplicate_clusters (vehicle_id, listing_id, matched_listing_id, score, evidence, status) values ($1,$2,$3,10,$4::jsonb,'confirmado') on conflict (listing_id) do update set vehicle_id = excluded.vehicle_id, status = 'confirmado'", [b.into, l.id, target.primary_listing_id, JSON.stringify(["Fusión manual del administrador"])]);
      }
      await q("update favorites set vehicle_id = $2 where vehicle_id = $1 and not exists (select 1 from favorites f where f.client_id = favorites.client_id and f.vehicle_id = $2)", [b.from, b.into]);
      await refreshVehicle(b.into); await refreshVehicle(b.from);
      break;
    }
    case "candidate": {
      const c = await q1("select * from discovery_candidates where id = $1", [Number(b.id)]);
      if (!c) return bad("Candidato desconocido");
      if (b.status === "integrar") {
        let url: URL;
        try { url = new URL(String(b.url)); } catch { return bad("URL de listado no válida"); }
        if (!url.hostname.endsWith(c.domain)) return bad("La URL debe pertenecer al dominio del candidato");
        const id = c.domain.replace(/[^a-z0-9]/g, "");
        await q(`insert into source_registry (id, name, domain, kind, adapter, status, enabled, access_notes, priority, discovered, config)
                 values ($1,$2,$3,'portal','generic-jsonld','operativa',true,$4,30,true,$5::jsonb) on conflict (id) do update set config = excluded.config, enabled = true, status = 'operativa'`,
          [id, c.domain, c.domain, "Fuente descubierta automáticamente e integrada con el adaptador configurable (schema.org).", JSON.stringify({ urls: [url.toString()] })]);
        await q("update discovery_candidates set status = 'integrado' where id = $1", [c.id]);
      } else if (["descartado", "nuevo"].includes(b.status)) {
        await q("update discovery_candidates set status = $2 where id = $1", [c.id, b.status]);
      } else return bad("Estado no válido");
      break;
    }
    case "start_search": {
      const { run, created, reason } = await startRun("admin");
      if (created) await kickRun(run.id, new URL(req.url).origin);
      return Response.json({ ok: true, run: run.id, created, reason: reason ?? null });
    }
    default: return bad("Acción desconocida");
  }
  return Response.json({ ok: true });
}
