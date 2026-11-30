import type { Adapter, RawListing } from "../types";
import { sha, parseKm, parseYear, clean } from "../text";

/* eslint-disable @typescript-eslint/no-explicit-any */
export function parseAutoscoutList(html: string): { listings: RawListing[]; pages: number } {
  const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) throw new Error("AutoScout24: no se encontró el bloque de datos de la página");
  const pp = JSON.parse(m[1])?.props?.pageProps ?? {};
  const listings: RawListing[] = (pp.listings ?? []).map((l: any): RawListing => {
    const v = l.vehicle ?? {};
    const hp = (l.vehicleDetails ?? []).map((d: any) => String(d.data)).join(" ").match(/\((\d+)\s*(?:ch|cv)\)/i);
    const version = clean([v.modelVersionInput, v.variant, v.subtitle].filter((x) => x && x !== v.make).join(" "));
    return {
      externalId: String(l.id),
      url: "https://www.autoscout24.fr" + l.url,
      title: clean(`${v.make ?? "Citroën"} ${v.model ?? ""} ${version ?? ""}`) ?? "Citroën BX",
      description: null,
      priceEur: typeof l.price?.priceRaw === "number" ? l.price.priceRaw : null,
      make: v.make ?? null, model: v.model ?? null, version,
      year: parseYear(l.tracking?.firstRegistration),
      mileageKm: parseKm(l.tracking?.mileage ?? v.mileageInKm),
      fuel: v.fuel ?? null, transmission: v.transmission ?? null,
      powerHp: hp ? parseInt(hp[1], 10) : null,
      location: clean(l.location?.city), postalCode: l.location?.zip ?? null, country: l.location?.countryCode ?? null,
      sellerType: l.seller?.type === "Dealer" ? "profesional" : l.seller?.type ? "particular" : null,
      images: (l.images ?? []).map((u: string) => u.replace(/\/\d+x\d+\.webp$/, "/800x600.webp")),
    };
  });
  return { listings, pages: pp.numberOfPages ?? 1 };
}

export function parseAutoscoutDetail(html: string): Partial<RawListing> {
  const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) return {};
  const d = JSON.parse(m[1])?.props?.pageProps?.listingDetails;
  if (!d) return {};
  const desc = typeof d.description === "string" ? d.description.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, " ") : null;
  return {
    description: clean(desc),
    color: clean(d.vehicle?.bodyColor) ?? null,
    engine: d.vehicle?.rawDisplacementInCCM ? `${d.vehicle.rawDisplacementInCCM} cm³` : null,
    powerHp: d.vehicle?.rawPowerInHp ?? undefined,
    images: Array.isArray(d.images) ? d.images.map((u: string) => u.replace(/\/\d+x\d+\.webp$/, "/800x600.webp")) : undefined,
    detailFetched: true,
  };
}

export const autoscout24: Adapter = {
  id: "autoscout24",
  async search(ctx) {
    const out: RawListing[] = [];
    let complete = true;
    for (let page = 1; page <= 5; page++) {
      const url = `https://www.autoscout24.fr/lst/citroen/bx?cy=F&sort=price&desc=0&page=${page}`;
      const r = await ctx.fetch(url);
      const { listings, pages } = parseAutoscoutList(r.text);
      ctx.logQuery({ url, label: `Citroën BX en Francia (pág. ${page})`, status: r.status, count: listings.length, hash: sha(listings.map((l) => l.externalId + l.priceEur).join("|")) });
      out.push(...listings.filter((l) => !l.country || l.country === "FR"));
      if (page >= pages) break;
      if (page === 5) complete = false;
    }
    for (const l of out) {
      // Solo se descarga la ficha de los diésel o de combustible desconocido: un gasolina nunca es Turbo D.
      if (/essence/i.test(l.fuel ?? "") || ctx.hasFreshDetail(l.externalId) || !ctx.takeDetailBudget()) continue;
      try { Object.assign(l, Object.fromEntries(Object.entries(parseAutoscoutDetail((await ctx.fetch(l.url)).text)).filter(([, v]) => v != null))); }
      catch (e) { ctx.logError(l.url, "detalle", String((e as Error).message)); }
    }
    return { listings: out, complete };
  },
};
