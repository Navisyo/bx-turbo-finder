import type { Adapter, RawListing } from "../types";
import { sha, parseKm, parsePrice, parseYear, clean, decodeEntities, stripTags } from "../text";
import { jsonLdBlocks } from "../http";

/* eslint-disable @typescript-eslint/no-explicit-any */
export function parseParuvenduList(html: string): RawListing[] {
  const out: RawListing[] = [];
  for (const m of html.matchAll(/<article[^>]*data-id="(\d+)"[\s\S]*?<\/article>/g)) {
    const a = m[0];
    const href = a.match(/href="(https:\/\/www\.paruvendu\.fr\/a\/voiture-occasion\/[^"]+)"/)?.[1];
    if (!href) continue;
    const titleAttr = decodeEntities(a.match(/title="([^"]+)"/)?.[1] ?? "");
    const h3 = clean(stripTags(a.match(/<h3[^>]*>([\s\S]*?)<\/h3>/)?.[1] ?? ""));
    const meta = clean(stripTags(a.match(/<p class="hidden md:block[^"]*"[^>]*>([\s\S]*?)<\/p>/)?.[1] ?? "")) ?? "";
    const loc = titleAttr.match(/occasion\s+(.+?)\s+(\d{5})\s*$/);
    const img = a.match(/imageElement\.src\s*=\s*'([^']+)'/)?.[1] ?? null;
    const price = a.match(/([\d\s  ]+)\s*(?:&euro;|€)/)?.[1];
    out.push({
      externalId: m[1], url: href,
      title: clean(titleAttr.replace(/\s+occasion\s+.*$/, "")) ?? "Citroën BX",
      description: h3,
      priceEur: parsePrice(price ?? null),
      make: "Citroën", model: "BX",
      version: clean(titleAttr.replace(/^Citro[ëe]n\s+BX\s*/i, "").replace(/\s+(19|20)\d\d\s+occasion.*$/, "")),
      year: parseYear(meta) ?? parseYear(titleAttr),
      mileageKm: /km/i.test(meta) ? parseKm(meta.split("-").find((p) => /km/i.test(p)) ?? null) : null,
      fuel: /diesel|essence/i.exec(meta)?.[0] ?? null,
      transmission: /manuelle|automatique/i.exec(meta)?.[0] ?? null,
      location: loc ? clean(loc[1]) : null, postalCode: loc?.[2] ?? null, country: "FR",
      sellerType: />\s*PRO\s*</.test(a) ? "profesional" : null,
      images: img ? [img] : [],
    });
  }
  return out;
}

export function parseParuvenduDetail(html: string): Partial<RawListing> {
  const v = jsonLdBlocks(html).find((b: any) => b?.["@type"] === "Vehicle") as any;
  if (!v) return {};
  const seller = v.offers?.seller;
  const props: Record<string, string> = {};
  for (const p of v.additionalProperty ?? []) if (p?.name) props[String(p.name).toLowerCase()] = String(p.value ?? "");
  const longDesc = html.match(/<div[^>]*id="txtAnnonceTrunc"[^>]*>([\s\S]*?)<\/div>/)?.[1] ?? html.match(/<div[^>]*class="[^"]*im12_txt_ann[^"]*"[^>]*>([\s\S]*?)<\/div>/)?.[1];
  return {
    description: clean(longDesc ? stripTags(longDesc) : v.description),
    version: clean(v.vehicleConfiguration) ?? undefined,
    color: clean(v.color) ?? undefined,
    fuel: v.fuelType === "Gasoline" ? "Essence" : v.fuelType === "Diesel" ? "Diesel" : v.fuelType ?? undefined,
    transmission: v.vehicleTransmission === "Manual" ? "Manuelle" : v.vehicleTransmission ?? undefined,
    powerHp: typeof v.vehicleEngine?.enginePower?.value === "number" ? v.vehicleEngine.enginePower.value : undefined,
    year: parseYear(v.dateVehicleFirstRegistered) ?? undefined,
    mileageKm: parseKm(v.mileageFromOdometer?.value) ?? undefined,
    priceEur: parsePrice(v.offers?.price) ?? undefined,
    images: Array.isArray(v.image) ? v.image : undefined,
    sellerType: seller?.["@type"] === "AutoDealer" ? "profesional" : seller?.["@type"] === "Person" ? "particular" : undefined,
    location: clean(seller?.address?.addressLocality) ?? undefined,
    postalCode: seller?.address?.postalCode ?? undefined,
    available: v.offers?.availability ? /InStock/i.test(v.offers.availability) : undefined,
    detailFetched: true,
  };
}

export const paruvendu: Adapter = {
  id: "paruvendu",
  async search(ctx) {
    const url = "https://www.paruvendu.fr/a/voiture-occasion/citroen/bx/";
    const r = await ctx.fetch(url);
    const listings = parseParuvenduList(r.text);
    ctx.logQuery({ url, label: "Citroën BX (listado completo)", status: r.status, count: listings.length, hash: sha(listings.map((l) => l.externalId + l.priceEur).join("|")) });
    for (const l of listings) {
      if (/essence/i.test(l.fuel ?? "") || ctx.hasFreshDetail(l.externalId) || !ctx.takeDetailBudget()) continue;
      try { Object.assign(l, Object.fromEntries(Object.entries(parseParuvenduDetail((await ctx.fetch(l.url)).text)).filter(([, v]) => v != null))); }
      catch (e) { ctx.logError(l.url, "detalle", String((e as Error).message)); }
    }
    // ParuVendu muestra todo el modelo en una página cuando hay pocos anuncios (menos de 30).
    return { listings, complete: listings.length < 30 };
  },
};
