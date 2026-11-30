import type { Adapter, AdapterContext, RawListing } from "../types";
import { sha, parseKm, parsePrice, parseYear, clean } from "../text";
import { jsonLdBlocks } from "../http";

/* eslint-disable @typescript-eslint/no-explicit-any */
/** Convierte cualquier bloque schema.org (Vehicle/Car/Product, ItemList) en anuncios. */
export function listingsFromJsonLd(html: string, baseUrl: string): RawListing[] {
  const out: RawListing[] = [];
  const visit = (n: any) => {
    if (!n || typeof n !== "object") return;
    if (Array.isArray(n)) return n.forEach(visit);
    const type = [n["@type"]].flat().join(" ");
    if (/ItemList|SearchResultsPage|CollectionPage/.test(type)) { visit(n.itemListElement); visit(n.mainEntity); return; }
    if (/ListItem/.test(type)) { visit(n.item ?? { ...n, "@type": "Product" }); return; }
    if (!/Vehicle|Car|Product/.test(type)) return;
    const name = clean(n.name);
    const rawUrl = n.url ?? n.offers?.url ?? n["@id"];
    if (!name || !rawUrl) return;
    let url: string;
    try { url = new URL(String(rawUrl), baseUrl).toString(); } catch { return; }
    const offer = Array.isArray(n.offers) ? n.offers[0] : n.offers;
    const addr = offer?.seller?.address ?? n.address;
    out.push({
      externalId: sha(url).slice(0, 24), url, title: name, description: clean(n.description),
      priceEur: parsePrice(offer?.price ?? offer?.lowPrice ?? null),
      make: clean(n.brand?.name ?? n.brand ?? n.manufacturer?.name), model: clean(n.model?.name ?? n.model),
      year: parseYear(n.productionDate ?? n.vehicleModelDate ?? n.dateVehicleFirstRegistered ?? name),
      mileageKm: parseKm(n.mileageFromOdometer?.value ?? null), fuel: clean(n.fuelType), transmission: clean(n.vehicleTransmission), color: clean(n.color),
      location: clean(addr?.addressLocality), postalCode: clean(addr?.postalCode), country: clean(addr?.addressCountry?.name ?? addr?.addressCountry),
      images: [n.image].flat().filter((i) => typeof i === "string" || i?.url).map((i: any) => (typeof i === "string" ? i : i.url)),
    });
  };
  visit(jsonLdBlocks(html));
  return out;
}

/**
 * Adaptador configurable para fuentes descubiertas: basta registrar en source_registry.config
 * { "urls": ["https://…/citroen/bx"] } y la fuente se integra si publica datos schema.org.
 */
export function genericJsonLdAdapter(id: string): Adapter {
  return {
    id,
    async search(ctx: AdapterContext) {
      const urls = (ctx.config.urls as string[] | undefined) ?? [];
      if (!urls.length) throw new Error("Fuente sin URLs configuradas");
      const map = new Map<string, RawListing>();
      for (const url of urls) {
        const r = await ctx.fetch(url);
        const ls = listingsFromJsonLd(r.text, url).filter((l) => /\bbx\b/i.test(`${l.title} ${l.model ?? ""}`));
        ctx.logQuery({ url, label: "Listado configurado", status: r.status, count: ls.length, hash: sha(ls.map((l) => l.externalId + l.priceEur).join("|")) });
        for (const l of ls) map.set(l.externalId, l);
      }
      return { listings: [...map.values()], complete: ctx.config.complete === true };
    },
  };
}

export const classictrader: Adapter = {
  id: "classictrader",
  async search(ctx) {
    const url = "https://www.classic-trader.com/fr/voitures/recherche/citroen/bx";
    const r = await ctx.fetch(url);
    const all = listingsFromJsonLd(r.text, url).filter((l) => /\bbx\b/i.test(`${l.title} ${l.model ?? ""}`));
    ctx.logQuery({ url, label: "Citroën BX (todas las ofertas)", status: r.status, count: all.length, hash: sha(all.map((l) => l.externalId + l.priceEur).join("|")) });
    // Classic Trader es internacional: solo se conservan los vehículos situados en Francia.
    const fr = all.filter((l) => !l.country || /^(fr|france|frankreich)$/i.test(l.country));
    return { listings: fr, complete: all.length < 20 };
  },
};
