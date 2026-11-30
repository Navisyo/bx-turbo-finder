import { jaccard, tokens } from "./text";

export type DedupeFields = {
  id?: string; sourceId: string; canonicalUrl: string; originDomain?: string | null; title: string | null; description: string | null;
  year: number | null; mileageKm: number | null; priceEur: number | null; postalCode: string | null; departmentCode: string | null; phash: string | null;
};
export type MatchResult = { match: boolean; score: number; evidence: string[] };

export function hamming(a: string, b: string): number {
  if (a.length !== b.length) return 64;
  let d = 0;
  for (let i = 0; i < a.length; i++) {
    let x = parseInt(a[i], 16) ^ parseInt(b[i], 16);
    while (x) { d += x & 1; x >>= 1; }
  }
  return d;
}

/**
 * ¿Son dos anuncios el mismo vehículo? Sistema de puntos con vetos.
 * Regla de oro: nunca se fusiona solo por características parecidas (año + precio + modelo);
 * hace falta al menos una evidencia FUERTE (km exacto no redondo, foto idéntica o descripción casi idéntica).
 */
export function matchListings(a: DedupeFields, b: DedupeFields): MatchResult {
  const evidence: string[] = [];
  if (a.canonicalUrl === b.canonicalUrl) return { match: true, score: 10, evidence: ["Misma URL canónica"] };

  // Vetos: datos presentes en ambos y claramente distintos.
  if (a.year != null && b.year != null && Math.abs(a.year - b.year) > 1) return { match: false, score: 0, evidence: ["Años distintos"] };
  if (a.mileageKm != null && b.mileageKm != null) {
    const diff = Math.abs(a.mileageKm - b.mileageKm);
    if (diff > Math.max(1500, 0.02 * Math.max(a.mileageKm, b.mileageKm))) return { match: false, score: 0, evidence: ["Kilometrajes distintos"] };
  }
  if (a.departmentCode && b.departmentCode && a.departmentCode !== b.departmentCode) return { match: false, score: 0, evidence: ["Departamentos distintos"] };

  let score = 0;
  let strong = 0;
  if (a.year != null && a.year === b.year) { score += 1; evidence.push(`Mismo año (${a.year})`); }
  if (a.mileageKm != null && b.mileageKm != null) {
    if (a.mileageKm === b.mileageKm) {
      if (a.mileageKm % 1000 !== 0) { score += 3; strong++; evidence.push(`Kilometraje idéntico (${a.mileageKm} km)`); }
      else { score += 1.5; evidence.push(`Mismo kilometraje redondo (${a.mileageKm} km)`); }
    } else { score += 1; evidence.push("Kilometraje casi idéntico"); }
  }
  if (a.postalCode && a.postalCode === b.postalCode) { score += 1.5; evidence.push(`Mismo código postal (${a.postalCode})`); }
  else if (a.departmentCode && a.departmentCode === b.departmentCode) { score += 0.5; evidence.push(`Mismo departamento (${a.departmentCode})`); }
  if (a.priceEur != null && b.priceEur != null) {
    if (a.priceEur === b.priceEur) { score += 1; evidence.push(`Mismo precio (${a.priceEur} €)`); }
    else if (Math.abs(a.priceEur - b.priceEur) <= 0.05 * Math.max(a.priceEur, b.priceEur)) { score += 0.5; evidence.push("Precio muy similar"); }
  }
  const tj = jaccard(tokens(a.title), tokens(b.title));
  if (tj >= 0.6) { score += tj >= 0.85 ? 2 : 1; evidence.push(`Títulos similares (${Math.round(tj * 100)} %)`); if (tj >= 0.85 && tokens(a.title).size >= 6) strong++; }
  if (a.description && b.description && a.description.length > 80 && b.description.length > 80) {
    const dj = jaccard(tokens(a.description), tokens(b.description));
    if (dj >= 0.7) { score += 3; strong++; evidence.push(`Descripciones casi idénticas (${Math.round(dj * 100)} %)`); }
  }
  if (a.phash && b.phash) {
    const h = hamming(a.phash, b.phash);
    if (h <= 6) { score += 3; strong++; evidence.push(`Fotografía principal idéntica (distancia perceptual ${h})`); }
  }
  // Un agregador que apunta al dominio de la otra fuente refuerza la coincidencia.
  if ((a.originDomain && b.canonicalUrl.includes(a.originDomain)) || (b.originDomain && a.canonicalUrl.includes(b.originDomain))) {
    score += 1; evidence.push("El agregador indica como origen el portal del otro anuncio");
  }
  return { match: strong >= 1 && score >= 4.5, score, evidence };
}
