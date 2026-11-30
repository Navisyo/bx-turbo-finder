import { departmentFromPostal } from "./text";

export type Geo = { city: string | null; departmentCode: string | null; department: string | null; region: string | null; lat: number | null; lng: number | null };
const cache = new Map<string, Geo | null>();

/** Geocodifica un código postal francés con la API pública oficial geo.api.gouv.fr (gratuita, sin clave). */
export async function geocodePostal(cp: string): Promise<Geo | null> {
  if (!/^\d{5}$/.test(cp)) return null;
  if (cache.has(cp)) return cache.get(cp)!;
  let geo: Geo | null = null;
  try {
    const res = await fetch(`https://geo.api.gouv.fr/communes?codePostal=${cp}&fields=nom,centre,departement,region&limit=1`, { signal: AbortSignal.timeout(8000), cache: "no-store" });
    if (res.ok) {
      const j = (await res.json()) as { nom: string; centre?: { coordinates: [number, number] }; departement?: { code: string; nom: string }; region?: { nom: string } }[];
      if (j[0]) geo = { city: j[0].nom, departmentCode: j[0].departement?.code ?? departmentFromPostal(cp), department: j[0].departement?.nom ?? null, region: j[0].region?.nom ?? null, lng: j[0].centre?.coordinates[0] ?? null, lat: j[0].centre?.coordinates[1] ?? null };
    }
  } catch { /* sin geocodificación: se conserva solo el código postal */ }
  if (!geo) geo = { city: null, departmentCode: departmentFromPostal(cp), department: null, region: null, lat: null, lng: null };
  cache.set(cp, geo);
  return geo;
}

export function prettyRegion(hint: string | null | undefined): string | null {
  if (!hint) return null;
  return hint.toLowerCase().replace(/(^|[\s-])([a-zà-ü])/g, (_, a, b) => a + b.toUpperCase()).replace(/\b(De|La|D)\b/g, (m) => m.toLowerCase());
}
