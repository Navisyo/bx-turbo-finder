import { q, q1, type Row } from "@/lib/db";
import type { RawListing, Classification } from "./types";
import { classifyByRules } from "./classify";
import { matchListings, type DedupeFields } from "./dedupe";
import { canonicalUrl, sha, extractNote, NOTE_PATTERNS, departmentFromPostal, clean } from "./text";
import { geocodePostal, prettyRegion } from "./geo";
import { imageDHash } from "./phash";
import { translate, aiReview } from "./translate";

export type IngestStats = { detected: number; relevant: number; confirmed: number; probable: number; pending: number; irrelevant: number; duplicates: number; created: number; priceDrops: number; priceChanges: number; translated: number };
export const emptyStats = (): IngestStats => ({ detected: 0, relevant: 0, confirmed: 0, probable: 0, pending: 0, irrelevant: 0, duplicates: 0, created: 0, priceDrops: 0, priceChanges: 0, translated: 0 });

const FRENCH_WORDS = /\b(à|a vendre|vends?|de|du|des|avec|sans|clim|[ée]tat|bon|tr[èe]s|main|vitres|carte grise|bo[iî]te|r[ée]vis[ée]e?|contr[ôo]le|premi[èe]re|[èe]re|rare|mod[èe]le|travaux|[ée]lectriques?|voiture|ench[èe]res|occasion|et|pour|en)\b/i;
const RANK: Record<Classification, number> = { confirmado: 3, probable: 2, pendiente: 1, no_relevante: 0 };
const pick = <T,>(a: T | null | undefined, b: T | null | undefined): T | null => (a != null && a !== "" ? a : b ?? null);

function dedupeFields(r: Row): DedupeFields {
  return { id: r.id, sourceId: r.source_id, canonicalUrl: r.canonical_url, originDomain: r.origin_domain, title: r.title_fr, description: r.description_fr, year: r.year, mileageKm: r.mileage_km, priceEur: r.price_eur, postalCode: r.postal_code, departmentCode: r.department_code, phash: r.image_phash };
}

/** Inserta o actualiza un anuncio de forma idempotente y lo asocia a su vehículo (agrupando duplicados). */
export async function ingestListing(raw: RawListing, sourceId: string, runId: string, stats: IngestStats): Promise<void> {
  stats.detected++;
  const old = await q1("select * from listings where source_id = $1 and external_id = $2", [sourceId, raw.externalId]);

  // Los datos nuevos prevalecen; lo que la fuente no entrega hoy se conserva de verificaciones anteriores.
  const m = {
    // Si ya se leyó la ficha completa y hoy solo llega el resumen del listado, se conserva el texto completo.
    title: old?.detail_fetched_at && !raw.detailFetched ? old.title_fr : pick(clean(raw.title), old?.title_fr),
    description: old?.detail_fetched_at && !raw.detailFetched && old.description_fr ? old.description_fr : pick(clean(raw.description), old?.description_fr),
    version: pick(raw.version, old?.version), year: pick(raw.year, old?.year), mileageKm: pick(raw.mileageKm, old?.mileage_km),
    engine: pick(raw.engine, old?.engine), powerHp: pick(raw.powerHp, old?.power_hp), fuel: pick(raw.fuel, old?.fuel),
    transmission: pick(raw.transmission, old?.transmission), color: pick(raw.color, old?.color),
    location: pick(raw.location, old?.location), postalCode: pick(raw.postalCode, old?.postal_code),
    sellerType: pick(raw.sellerType, old?.seller_type), make: pick(raw.make, old?.make), model: pick(raw.model, old?.model),
    price: raw.priceEur ?? null, priceKind: raw.priceKind ?? old?.price_kind ?? "fijo",
    images: raw.images?.length ? raw.images : null,
  };

  let cls = classifyByRules({ title: m.title ?? "", description: m.description, version: m.version, fuel: m.fuel, powerHp: m.powerHp, engine: m.engine, year: m.year, make: m.make, model: m.model });
  const contentHash = sha(`${m.title}\n${m.description ?? ""}`);
  const changed = !old || old.content_hash !== contentHash;
  if (cls.classification === "pendiente" && changed) {
    const ai = await aiReview(`${m.title}\n${m.description ?? ""}\nCarburant: ${m.fuel ?? "?"} Puissance: ${m.powerHp ?? "?"} ch`, runId);
    if (ai && ai.classification !== "pendiente") cls = { classification: ai.classification, confidence: ai.classification === "confirmado" ? 0.8 : 0.55, reasons: [...cls.reasons, ai.reason] };
  } else if (old && !changed && RANK[old.classification as Classification] !== RANK[cls.classification] && (old.reasons ?? []).some((r: string) => r.startsWith("IA:"))) {
    cls = { classification: old.classification, confidence: old.confidence, reasons: old.reasons };
  }
  const relevant = cls.classification !== "no_relevante";
  stats[cls.classification === "confirmado" ? "confirmed" : cls.classification === "probable" ? "probable" : cls.classification === "pendiente" ? "pending" : "irrelevant"]++;
  if (relevant) stats.relevant++;

  // Precio e historial
  let previousPrice: number | null = old?.previous_price_eur ?? null;
  const price = m.price ?? old?.price_eur ?? null;
  const priceMoved = old && m.price != null && old.price_eur != null && m.price !== old.price_eur;
  if (priceMoved) { previousPrice = old.price_eur; stats.priceChanges++; if (m.price! < old.price_eur) stats.priceDrops++; }

  // Localización (API pública geo.api.gouv.fr) — solo si aún no la tenemos
  let geo = { department_code: old?.department_code ?? departmentFromPostal(m.postalCode), department: old?.department ?? null, region: old?.region ?? prettyRegion(raw.regionHint), lat: old?.lat ?? null, lng: old?.lng ?? null };
  let location = m.location;
  if (relevant && m.postalCode && geo.lat == null) {
    const g = await geocodePostal(m.postalCode);
    if (g) { geo = { department_code: g.departmentCode, department: g.department, region: g.region ?? geo.region, lat: g.lat, lng: g.lng }; location = location ?? g.city; }
  }

  // Traducción (solo anuncios relevantes y solo si el texto original cambió)
  let titleEs: string | null = old?.title_es ?? null; let descEs: string | null = old?.description_es ?? null; let provider: string | null = old?.translation_provider ?? null;
  if (relevant && (changed || (!descEs && m.description) || !titleEs)) {
    // Un título sin palabras francesas («CITROËN BX TZD TURBO») no necesita traductor: ahorra cuota.
    if (!FRENCH_WORDS.test(m.title ?? "")) titleEs = m.title;
    else { const t = await translate(m.title, runId); if (t) { titleEs = t.text; provider = t.provider; } else if (changed) titleEs = null; }
    if (m.description) { const d = await translate(m.description, runId); if (d) { descEs = d.text; provider = d.provider; stats.translated++; } else if (changed) descEs = null; }
  }

  // Hash perceptual de la foto principal (para detectar el mismo coche en varios portales)
  const mainImage = m.images?.[0] ?? old?.main_image ?? null;
  let phash: string | null = old?.image_phash ?? null;
  if (relevant && mainImage && (!phash || mainImage !== old?.main_image)) phash = (await imageDHash(mainImage)) ?? phash;

  const availability = raw.available === false ? "retirado" : "disponible";
  const notes = {
    ct: extractNote(m.description ?? m.title, NOTE_PATTERNS.ct), susp: extractNote(m.description, NOTE_PATTERNS.suspension),
    maint: extractNote(m.description ?? m.title, NOTE_PATTERNS.maintenance), cond: extractNote(m.description ?? m.title, NOTE_PATTERNS.condition),
  };
  const row = (await q1(
    `insert into listings (source_id, external_id, url, canonical_url, origin_domain, title_fr, title_es, description_fr, description_es, translation_provider, content_hash,
       price_eur, previous_price_eur, price_kind, published_at, modified_at, make, model, version, year, mileage_km, engine, power_hp, fuel, transmission, color,
       condition_note, suspension_note, ct_note, maintenance_note, location, postal_code, department_code, department, region, lat, lng, seller_type, main_image, image_phash,
       classification, confidence, reasons, availability, missing_count, last_seen_at, last_verified_at, last_run_id, detail_fetched_at, raw)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31,$32,$33,$34,$35,$36,$37,$38,$39,$40,$41,$42,$43::jsonb,$44,0,now(),now(),$45,$46,$47::jsonb)
     on conflict (source_id, external_id) do update set
       url = excluded.url, canonical_url = excluded.canonical_url, origin_domain = coalesce(excluded.origin_domain, listings.origin_domain),
       title_fr = excluded.title_fr, title_es = excluded.title_es, description_fr = excluded.description_fr, description_es = excluded.description_es,
       translation_provider = excluded.translation_provider, content_hash = excluded.content_hash, price_eur = excluded.price_eur, previous_price_eur = excluded.previous_price_eur,
       price_kind = excluded.price_kind, published_at = coalesce(excluded.published_at, listings.published_at), modified_at = coalesce(excluded.modified_at, listings.modified_at),
       make = excluded.make, model = excluded.model, version = excluded.version, year = excluded.year, mileage_km = excluded.mileage_km, engine = excluded.engine, power_hp = excluded.power_hp,
       fuel = excluded.fuel, transmission = excluded.transmission, color = excluded.color, condition_note = excluded.condition_note, suspension_note = excluded.suspension_note,
       ct_note = excluded.ct_note, maintenance_note = excluded.maintenance_note, location = excluded.location, postal_code = excluded.postal_code, department_code = excluded.department_code,
       department = excluded.department, region = excluded.region, lat = excluded.lat, lng = excluded.lng, seller_type = excluded.seller_type, main_image = excluded.main_image,
       image_phash = excluded.image_phash, classification = excluded.classification, confidence = excluded.confidence, reasons = excluded.reasons, availability = excluded.availability,
       missing_count = 0, last_seen_at = now(), last_verified_at = now(), last_run_id = excluded.last_run_id,
       detail_fetched_at = coalesce(excluded.detail_fetched_at, listings.detail_fetched_at), raw = excluded.raw
     returning *`,
    [sourceId, raw.externalId, raw.url, canonicalUrl(raw.url), raw.originDomain ?? null, m.title, titleEs, m.description, descEs, provider, contentHash,
      price, previousPrice, m.priceKind, raw.publishedAt ?? null, raw.modifiedAt ?? null, m.make, m.model, m.version, m.year, m.mileageKm, m.engine, m.powerHp, m.fuel, m.transmission, m.color,
      notes.cond, notes.susp, notes.ct, notes.maint, location, m.postalCode, geo.department_code, geo.department, geo.region, geo.lat, geo.lng, m.sellerType, mainImage, phash,
      cls.classification, cls.confidence, JSON.stringify(cls.reasons), availability, runId, raw.detailFetched ? new Date().toISOString() : null, JSON.stringify({ regionHint: raw.regionHint ?? null, country: raw.country ?? null })],
  ))!;

  if (!old || priceMoved) await q("insert into price_history (listing_id, vehicle_id, price_eur, price_kind, run_id) values ($1,$2,$3,$4,$5)", [row.id, row.vehicle_id, price, m.priceKind, runId]);
  if (m.images) {
    // La galería guardada refleja exactamente la del anuncio hoy (las fotos que ya no están se retiran).
    const keep = m.images.slice(0, 15);
    if (raw.detailFetched) await q(`delete from listing_images where listing_id = $1 and url not in (${keep.map((_, i) => `$${i + 2}`).join(",")})`, [row.id, ...keep]);
    for (let i = 0; i < Math.min(m.images.length, 15); i++) {
      await q("insert into listing_images (listing_id, url, position, phash) values ($1,$2,$3,$4) on conflict (listing_id, url) do update set position = excluded.position", [row.id, m.images[i], i, i === 0 ? phash : null]);
    }
  }

  // Asociación a vehículo
  let vehicleId: string | null = row.vehicle_id;
  if (!relevant) {
    if (vehicleId) await refreshVehicle(vehicleId);
    return;
  }
  if (!vehicleId) {
    const blocked = await q1("select 1 as x from duplicate_clusters where listing_id = $1 and status = 'separado'", [row.id]);
    if (!blocked) {
      const candidates = await q("select * from listings where vehicle_id is not null and classification <> 'no_relevante' and id <> $1 and ($2::int is null or year is null or abs(year - $2::int) <= 1)", [row.id, row.year]);
      let best: { cand: Row; score: number; evidence: string[] } | null = null;
      for (const c of candidates) {
        const r = matchListings(dedupeFields(row), dedupeFields(c));
        if (r.match && (!best || r.score > best.score)) best = { cand: c, score: r.score, evidence: r.evidence };
      }
      if (best) {
        vehicleId = best.cand.vehicle_id;
        stats.duplicates++;
        await q("insert into duplicate_clusters (vehicle_id, listing_id, matched_listing_id, score, evidence) values ($1,$2,$3,$4,$5::jsonb) on conflict (listing_id) do update set vehicle_id = excluded.vehicle_id, matched_listing_id = excluded.matched_listing_id, score = excluded.score, evidence = excluded.evidence", [vehicleId, row.id, best.cand.id, best.score, JSON.stringify(best.evidence)]);
      }
    }
    if (!vehicleId) {
      vehicleId = (await q1("insert into vehicles (classification, confidence, first_seen_at) values ($1,$2,now()) returning id", [cls.classification, cls.confidence]))!.id;
      stats.created++;
    }
    await q("update listings set vehicle_id = $1 where id = $2", [vehicleId, row.id]);
    await q("update price_history set vehicle_id = $1 where listing_id = $2", [vehicleId, row.id]);
  }
  await q("insert into listing_sources (vehicle_id, listing_id, source_id, url, price_eur) values ($1,$2,$3,$4,$5) on conflict (listing_id) do update set vehicle_id = excluded.vehicle_id, url = excluded.url, price_eur = excluded.price_eur", [vehicleId, row.id, sourceId, raw.url, price]);
  await refreshVehicle(vehicleId!);
}

/** Recalcula la ficha agregada del vehículo a partir de todos sus anuncios. */
export async function refreshVehicle(vehicleId: string): Promise<void> {
  const v = await q1("select * from vehicles where id = $1", [vehicleId]);
  if (!v) return;
  const ls = await q("select * from listings where vehicle_id = $1", [vehicleId]);
  if (!ls.length) { await q("update vehicles set classification = 'no_relevante', availability = 'retirado', updated_at = now() where id = $1 and manual_override = false", [vehicleId]); return; }
  const live = ls.filter((l) => l.availability !== "retirado" && l.classification !== "no_relevante");
  const pool = live.length ? live : ls;
  const ordered = [...pool].sort((a, b) =>
    RANK[b.classification as Classification] - RANK[a.classification as Classification] ||
    (b.description_fr ? 1 : 0) - (a.description_fr ? 1 : 0) || (a.price_eur ?? 1e12) - (b.price_eur ?? 1e12));
  const primary = ordered[0];
  const first = (k: string) => ordered.map((l) => l[k]).find((x) => x != null && x !== "") ?? null;
  const prices = pool.map((l) => l.price_eur).filter((p): p is number => p != null);
  const minPrice = prices.length ? Math.min(...prices) : null;
  const cheapest = pool.find((l) => l.price_eur === minPrice) ?? primary;
  const best = ls.reduce((a, l) => (RANK[l.classification as Classification] > RANK[a.classification as Classification] ? l : a), ls[0]);
  const availability = ls.some((l) => l.availability === "disponible") ? "disponible" : ls.some((l) => l.availability === "no_verificado") ? "no_verificado" : "retirado";
  const dates = (k: string) => ls.map((l) => l[k]).filter(Boolean).map((d) => new Date(d).getTime());
  const minDate = (k: string) => (dates(k).length ? new Date(Math.min(...dates(k))).toISOString() : null);
  const maxDate = (k: string) => (dates(k).length ? new Date(Math.max(...dates(k))).toISOString() : null);
  const reasons = [...new Set(ls.filter((l) => l.classification === best.classification).flatMap((l) => l.reasons ?? []))];
  await q(
    `update vehicles set classification = case when manual_override then classification else $2 end, confidence = case when manual_override then confidence else $3 end,
       reasons = case when manual_override then reasons else $4::jsonb end, title_fr = $5, title_es = $6, version = $7, year = $8, mileage_km = $9, fuel = $10, power_hp = $11,
       transmission = $12, color = $13, price_eur = $14, previous_price_eur = $15, price_kind = $16, location = $17, postal_code = $18, department_code = $19, department = $20,
       region = $21, lat = $22, lng = $23, seller_type = $24, main_image = $25, availability = $26, published_at = $27, first_seen_at = coalesce($28, first_seen_at),
       last_verified_at = $29, primary_listing_id = $30, updated_at = now() where id = $1`,
    [vehicleId, best.classification, best.confidence, JSON.stringify(reasons), primary.title_fr, primary.title_es, first("version"), first("year"), first("mileage_km"), first("fuel"), first("power_hp"),
      first("transmission"), first("color"), minPrice, cheapest.previous_price_eur, cheapest.price_kind, first("location"), first("postal_code"), first("department_code"), first("department"),
      first("region"), first("lat"), first("lng"), first("seller_type"), first("main_image"), availability, minDate("published_at"), minDate("first_seen_at"), maxDate("last_verified_at"), primary.id],
  );
  await q("update listing_sources set is_primary = (listing_id = $2) where vehicle_id = $1", [vehicleId, primary.id]);
}
