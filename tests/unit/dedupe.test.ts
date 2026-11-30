import { describe, it, expect } from "vitest";
import { matchListings, hamming, type DedupeFields } from "@/lib/engine/dedupe";

const base: DedupeFields = { sourceId: "a", canonicalUrl: "https://a.fr/1", title: "Citroën BX Tbo D Ourane 1993", description: null, year: 1993, mileageKm: 190000, priceEur: 8000, postalCode: "11300", departmentCode: "11", phash: "ffeeddccbbaa9988" };

describe("deduplicación", () => {
  it("agrupa el mismo coche publicado en dos portales (foto idéntica)", () => {
    const r = matchListings(base, { ...base, sourceId: "b", canonicalUrl: "https://b.fr/9", title: "CITROËN BX TBO D OURANE", phash: "ffeeddccbbaa9989" });
    expect(r.match).toBe(true);
    expect(r.evidence.join(" ")).toMatch(/Fotografía/);
  });
  it("misma URL canónica = mismo anuncio", () => {
    expect(matchListings(base, { ...base }).match).toBe(true);
  });
  it("NO fusiona vehículos distintos con características parecidas", () => {
    const other = { ...base, sourceId: "b", canonicalUrl: "https://b.fr/2", title: "Citroën BX Turbo D", phash: null, postalCode: null, departmentCode: null };
    expect(matchListings(base, other).match).toBe(false); // mismo año, km redondo y precio: insuficiente
  });
  it("veta por año, kilometraje o departamento distintos", () => {
    const u = { ...base, sourceId: "b", canonicalUrl: "https://b.fr/3" };
    expect(matchListings(base, { ...u, year: 1990 }).match).toBe(false);
    expect(matchListings(base, { ...u, mileageKm: 230000 }).match).toBe(false);
    expect(matchListings(base, { ...u, departmentCode: "75", postalCode: "75001" }).match).toBe(false);
  });
  it("conserva precios distintos al agrupar", () => {
    const r = matchListings(base, { ...base, sourceId: "b", canonicalUrl: "https://b.fr/4", priceEur: 7800 });
    expect(r.match).toBe(true);
  });
  it("distancia de Hamming", () => { expect(hamming("ff", "fe")).toBe(1); expect(hamming("00", "ff")).toBe(8); });
});
