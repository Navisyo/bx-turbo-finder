import { describe, it, expect, beforeAll } from "vitest";
import { q, q1 } from "@/lib/db";
import { ingestListing, emptyStats } from "@/lib/engine/ingest";
import { startRun, getProgress } from "@/lib/engine/orchestrator";
import type { RawListing } from "@/lib/engine/types";

// Integración sobre PostgreSQL embebido en memoria (mismas migraciones que Supabase). Sin red: traducción desactivada.
process.env.TRANSLATION_PROVIDER = "ninguno";
const RUN1 = "00000000-0000-4000-8000-000000000001";
const RUN2 = "00000000-0000-4000-8000-000000000002";
const car = (o: Partial<RawListing> = {}): RawListing => ({ externalId: "A1", url: "https://www.paruvendu.fr/a/voiture-occasion/citroen/bx/A1", title: "Citroën BX TZD Turbo 1992", description: "Vends BX turbo diesel. Contrôle technique OK. Sphères neuves.", priceEur: 4000, year: 1992, mileageKm: 187450, fuel: "Diesel", ...o });

describe("pipeline de ingesta (base de datos real en memoria)", () => {
  beforeAll(async () => {
    await q("insert into search_runs (id, trigger, status) values ($1,'admin','completada'), ($2,'admin','completada')", [RUN1, RUN2]);
  });

  it("migra el esquema completo y siembra las fuentes", async () => {
    const tables = (await q("select table_name from information_schema.tables where table_schema = 'public'")).map((r) => r.table_name);
    for (const t of ["vehicles", "listings", "listing_images", "listing_sources", "source_registry", "source_health", "price_history", "search_runs", "search_tasks", "search_queries", "translation_cache", "duplicate_clusters", "favorites", "discovery_candidates", "extraction_errors", "system_settings"]) expect(tables, t).toContain(t);
    expect((await q1("select count(*)::int as n from source_registry"))!.n).toBeGreaterThan(15);
  });

  it("es idempotente: reingestar el mismo anuncio no duplica nada", async () => {
    const s = emptyStats();
    await ingestListing(car(), "paruvendu", RUN1, s);
    await ingestListing(car(), "paruvendu", RUN1, s);
    expect((await q1("select count(*)::int as n from listings"))!.n).toBe(1);
    expect((await q1("select count(*)::int as n from vehicles"))!.n).toBe(1);
    expect((await q1("select count(*)::int as n from price_history"))!.n).toBe(1);
    const l = (await q1("select * from listings"))!;
    expect(l.classification).toBe("confirmado");
    expect(l.ct_note).toBe("Contrôle technique OK.");
    expect(l.suspension_note).toBe("Sphères neuves.");
    expect(l.description_es).toBeNull(); // sin traductor no se inventa una traducción
  });

  it("registra la bajada de precio y conserva el historial", async () => {
    const s = emptyStats();
    await ingestListing(car({ priceEur: 3600 }), "paruvendu", RUN2, s);
    expect(s.priceDrops).toBe(1);
    const v = (await q1("select * from vehicles"))!;
    expect(v.price_eur).toBe(3600); expect(v.previous_price_eur).toBe(4000);
    expect((await q("select price_eur from price_history order by id")).map((r) => r.price_eur)).toEqual([4000, 3600]);
  });

  it("agrupa el mismo coche de otra fuente y conserva ambos precios", async () => {
    const s = emptyStats();
    await ingestListing(car({ externalId: "LP9", url: "https://www.leparking.fr/voiture-occasion-detail/x/LP9.html", title: "CITROËN BX TZD TURBO 1992", priceEur: 3800, originDomain: "paruvendu.fr" }), "leparking", RUN2, s);
    expect(s.duplicates).toBe(1);
    expect((await q1("select count(*)::int as n from vehicles"))!.n).toBe(1);
    expect((await q("select price_eur from listing_sources order by price_eur")).map((r) => r.price_eur)).toEqual([3600, 3800]);
    expect((await q1("select price_eur from vehicles"))!.price_eur).toBe(3600);
    expect((await q1("select evidence from duplicate_clusters"))!.evidence.join(" ")).toMatch(/Kilometraje idéntico/);
  });

  it("no agrupa un coche distinto y separa los pendientes", async () => {
    const s = emptyStats();
    await ingestListing(car({ externalId: "B2", url: "https://www.paruvendu.fr/a/B2", title: "Citroën BX Turbo D 1992", mileageKm: 240000, priceEur: 3600 }), "paruvendu", RUN2, s);
    await ingestListing(car({ externalId: "C3", url: "https://www.paruvendu.fr/a/C3", title: "BX diesel", description: null, mileageKm: 150000 }), "paruvendu", RUN2, s);
    await ingestListing(car({ externalId: "D4", url: "https://www.paruvendu.fr/a/D4", title: "Citroën BX 16 TRS", description: null, fuel: "Essence" }), "paruvendu", RUN2, s);
    expect(s.duplicates).toBe(0);
    const cls = (await q("select classification, count(*)::int as n from vehicles group by 1 order by 1")).map((r) => `${r.classification}:${r.n}`);
    expect(cls).toEqual(["confirmado:2", "pendiente:1"]);
    expect((await q1("select vehicle_id from listings where external_id = 'D4'"))!.vehicle_id).toBeNull(); // gasolina: guardado como no relevante, sin vehículo
  });

  it("solo permite una búsqueda activa a la vez", async () => {
    const a = await startRun("manual");
    const b = await startRun("manual");
    expect(a.created).toBe(true); expect(b.created).toBe(false); expect(b.run.id).toBe(a.run.id);
    const p = await getProgress(a.run.id);
    expect(p.fuentes.total).toBeGreaterThanOrEqual(4);
    expect(p.fuentes.pendientes).toBe(p.fuentes.total); // progreso real: nada consultado todavía
    await expect(q("insert into search_runs (trigger, status) values ('manual','en_cola')")).rejects.toThrow();
  });
});
