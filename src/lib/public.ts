import "server-only";
import { q, q1, getSetting } from "@/lib/db";
import { translationProvider } from "@/lib/engine/translate";

/* eslint-disable @typescript-eslint/no-explicit-any */
const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : Math.round((s[s.length / 2 - 1] + s[s.length / 2]) / 2)) : null; };

export async function getPublicData(clientId: string | null) {
  const vehicles = await q("select * from vehicles where classification <> 'no_relevante' order by price_eur asc nulls last, first_seen_at desc");
  const listings = await q(`select l.id, l.vehicle_id, l.source_id, s.name as source_name, l.url, l.origin_domain, l.title_fr, l.title_es, l.description_fr, l.description_es, l.translation_provider,
      l.price_eur, l.previous_price_eur, l.price_kind, l.published_at, l.modified_at, l.version, l.engine, l.condition_note, l.suspension_note, l.ct_note, l.maintenance_note,
      l.availability, l.classification, l.first_seen_at, l.last_verified_at, l.seller_type
    from listings l join source_registry s on s.id = l.source_id where l.vehicle_id is not null and l.classification <> 'no_relevante' order by l.price_eur asc nulls last`);
  const images = await q("select i.listing_id, i.url from listing_images i join listings l on l.id = i.listing_id where l.vehicle_id is not null and l.classification <> 'no_relevante' order by i.listing_id, i.position");
  const history = await q("select vehicle_id, listing_id, price_eur, price_kind, observed_at from price_history where vehicle_id is not null order by observed_at asc");
  const favs = clientId ? (await q("select vehicle_id from favorites where client_id = $1", [clientId])).map((r) => r.vehicle_id) : [];
  const sources = await q("select id, name, domain, kind, status, enabled, access_notes, last_success_at from source_registry order by priority desc, name");
  const lastRun = await q1("select id, trigger, status, started_at, finished_at, stats from search_runs order by started_at desc limit 1");
  const lastOk = await q1("select finished_at from search_runs where status = 'completada' order by finished_at desc limit 1");
  const schedule = await getSetting<{ hour: number; timezone: string; enabled: boolean }>("schedule");

  const out = vehicles.map((v: any) => {
    const ls = listings.filter((l: any) => l.vehicle_id === v.id).map((l: any) => ({ ...l, images: images.filter((i: any) => i.listing_id === l.id).map((i: any) => i.url) }));
    const primary = ls.find((l: any) => l.id === v.primary_listing_id) ?? ls[0];
    const gallery = [...new Set([...(primary?.images ?? []), ...ls.flatMap((l: any) => l.images)])];
    return { ...v, primary, listings: ls, gallery, history: history.filter((h: any) => h.vehicle_id === v.id), favorite: favs.includes(v.id) };
  });

  // Mejores oportunidades: solo confirmados, disponibles y con precio. Criterios transparentes y explicados.
  const pool = out.filter((v: any) => v.classification === "confirmado" && v.availability !== "retirado" && v.price_eur != null && v.price_kind === "fijo");
  const med = median(pool.map((v: any) => v.price_eur));
  const medKm = median(pool.filter((v: any) => v.mileage_km != null).map((v: any) => v.mileage_km));
  const opportunities = pool.map((v: any) => {
    const why: string[] = []; let score = 0;
    if (med && v.price_eur < med) { const pct = Math.round(((med - v.price_eur) / med) * 100); if (pct >= 5) { score += Math.min(40, pct); why.push(`Precio un ${pct} % por debajo de la mediana de los confirmados (${med.toLocaleString("es-ES")} €)`); } }
    if (medKm && v.mileage_km != null && v.mileage_km < medKm) { score += 15; why.push(`Kilometraje inferior a la mediana (${medKm.toLocaleString("es-ES")} km)`); }
    if (v.previous_price_eur && v.previous_price_eur > v.price_eur) { score += 10; why.push(`Precio rebajado desde ${v.previous_price_eur.toLocaleString("es-ES")} €`); }
    if (v.primary?.ct_note) { score += 8; why.push("El vendedor menciona el control técnico"); }
    if (v.primary?.maintenance_note) { score += 8; why.push("El vendedor menciona mantenimiento o facturas"); }
    if (v.gallery.length >= 4 && v.primary?.description_fr) { score += 5; why.push("Anuncio bien documentado (descripción y varias fotos)"); }
    return { id: v.id, score, why };
  }).filter((o) => o.score >= 20 && o.why.length >= 2).sort((a, b) => b.score - a.score).slice(0, 3);

  return {
    vehicles: out, opportunities,
    meta: {
      generated_at: new Date().toISOString(), last_run: lastRun, last_success_at: lastOk?.finished_at ?? null, schedule,
      median_price: med, translation_provider: translationProvider(),
      sources: sources.map((s: any) => ({ id: s.id, name: s.name, domain: s.domain, kind: s.kind, status: s.enabled ? s.status : s.status === "operativa" ? "desactivada" : s.status, notes: s.access_notes, last_success_at: s.last_success_at })),
    },
  };
}
