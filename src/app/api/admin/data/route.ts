import { q, getSetting } from "@/lib/db";
import { isAdmin, adminConfigured } from "@/lib/admin";
import { translationProvider, aiProvider } from "@/lib/engine/translate";
import { SEARCH_TERMS, HISTORICAL_NAMES } from "@/config/variants";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!adminConfigured()) return Response.json({ error: "Panel desactivado: defina ADMIN_PASSWORD en el servidor.", configured: false }, { status: 503 });
  if (!(await isAdmin())) return Response.json({ error: "No autorizado", configured: true }, { status: 401 });
  const [sources, health, errors, runs, usageDaily, usageTotals, candidates, doubtful, clusters, queries, perf, counts] = await Promise.all([
    q("select * from source_registry order by enabled desc, priority desc, name"),
    q("select distinct on (source_id) source_id, checked_at, ok, http_status, duration_ms, listings_found, error from source_health order by source_id, checked_at desc"),
    q("select e.*, s.name as source_name from extraction_errors e left join source_registry s on s.id = e.source_id order by e.created_at desc limit 60"),
    q("select id, trigger, status, started_at, finished_at, stats, report, cost_usd from search_runs order by started_at desc limit 25"),
    q("select to_char(date_trunc('day', created_at), 'YYYY-MM-DD') as dia, provider, operation, sum(units)::int as unidades, sum(cost_usd)::float8 as coste, count(*)::int as llamadas from api_usage where created_at > now() - interval '30 days' group by 1,2,3 order by 1 desc, 2"),
    q("select provider, sum(units)::int as unidades, sum(cost_usd)::float8 as coste, count(*)::int as llamadas from api_usage group by provider"),
    q("select * from discovery_candidates order by case status when 'integrable' then 0 when 'nuevo' then 1 when 'evaluado' then 2 else 3 end, mentions desc limit 60"),
    q("select v.id, v.classification, v.confidence, v.reasons, v.manual_override, v.title_fr, v.year, v.mileage_km, v.fuel, v.price_eur, v.location, v.postal_code, v.availability, v.main_image, l.url from vehicles v left join listings l on l.id = v.primary_listing_id where v.classification in ('probable','pendiente') and v.availability <> 'retirado' order by v.confidence desc, v.price_eur nulls last"),
    q("select d.id, d.vehicle_id, d.listing_id, d.score, d.evidence, d.status, a.title_fr as a_title, a.url as a_url, a.price_eur as a_price, sa.name as a_source, b.title_fr as b_title, b.url as b_url, b.price_eur as b_price, sb.name as b_source from duplicate_clusters d join listings a on a.id = d.listing_id join source_registry sa on sa.id = a.source_id left join listings b on b.id = d.matched_listing_id left join source_registry sb on sb.id = b.source_id order by d.created_at desc limit 80"),
    q("select sq.*, s.name as source_name from search_queries sq join source_registry s on s.id = sq.source_id order by s.priority desc, sq.results_count desc"),
    q("select h.source_id, s.name, count(*)::int as consultas, count(*) filter (where h.ok)::int as correctas, round(avg(h.duration_ms))::int as ms_medio, round(avg(h.listings_found))::int as anuncios_medio from source_health h join source_registry s on s.id = h.source_id group by h.source_id, s.name order by s.name"),
    q("select (select count(*)::int from vehicles where classification = 'confirmado' and availability <> 'retirado') as confirmados, (select count(*)::int from vehicles where classification in ('probable','pendiente') and availability <> 'retirado') as dudosos, (select count(*)::int from listings) as anuncios, (select count(*)::int from listings where classification = 'no_relevante') as descartados, (select count(*)::int from translation_cache) as traducciones, (select count(*)::int from price_history) as precios"),
  ]);
  return Response.json({
    sources: sources.map((s) => ({ ...s, health: health.find((h) => h.source_id === s.id) ?? null })),
    errors, runs, usageDaily, usageTotals, candidates, doubtful, clusters, queries, perf, counts: counts[0],
    settings: { schedule: await getSetting("schedule"), extra_search_terms: await getSetting("extra_search_terms"), limits: await getSetting("limits") },
    config: { search_terms: SEARCH_TERMS, historical_names: HISTORICAL_NAMES, translation_provider: translationProvider(), ai_provider: aiProvider(), web_search: !!process.env.BRAVE_SEARCH_API_KEY, database: process.env.DATABASE_URL ? "Supabase PostgreSQL" : "PGlite local (desarrollo)", cron_secret: !!process.env.CRON_SECRET },
  }, { headers: { "Cache-Control": "no-store" } });
}
