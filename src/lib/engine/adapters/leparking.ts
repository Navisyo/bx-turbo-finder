import type { Adapter, RawListing } from "../types";
import { sha, parseKm, parsePrice, parseYear, clean, stripTags } from "../text";
import { jsonLdBlocks } from "../http";

/* eslint-disable @typescript-eslint/no-explicit-any */
const FR_REGIONS = /auvergne|bourgogne|bretagne|centre|corse|grand[\s-]est|hauts[\s-]de[\s-]france|ile[\s-]de[\s-]france|normandie|aquitaine|occitanie|pays[\s-]de[\s-]la[\s-]loire|provence|alsace|lorraine|picardie|limousin|rhone|languedoc|midi|poitou|champagne|franche|guadeloupe|martinique|r[ée]union|guyane/i;

export function parseLeparkingList(html: string): RawListing[] {
  const out: RawListing[] = [];
  for (const it of html.split(/<li class="clearfix li-result/).slice(1)) {
    const id = it.match(/tref="(\d+)/)?.[1];
    const href = it.match(/href="(\/voiture-occasion-detail\/[^"]+)"/)?.[1];
    if (!id || !href) continue;
    const alt = clean(it.match(/<img[^>]*alt="([^"]*)"/)?.[1]);
    const brandModel = [...it.matchAll(/<span class="(?:sub-title )?title-block(?: brand)? three-dots">([^<]*)<\/span>/g)].slice(0, 2).map((m) => clean(m[1])).filter(Boolean).join(" ");
    const tail = stripTags(it.slice(it.indexOf("right-bloc-detail"))).split("\n").map((s) => s.replace(/^(?:-->\s*)+/, "").trim()).filter(Boolean);
    const date = tail.find((t) => /^\d{2}\/\d{2}\/\d{4}$/.test(t));
    const region = tail.find((t) => FR_REGIONS.test(t) && t === t.toUpperCase() && t.length < 40) ?? null;
    const km = tail.find((t) => /^[\d\s]+Km$/i.test(t));
    const year = tail.find((t) => /^(19|20)\d\d$/.test(t));
    const cp = tail.find((t) => /^\d{5}$/.test(t)) ?? null;
    const fuel = tail.find((t) => /^(DIESEL|ESSENCE|GPL|ELECTRIQUE|HYBRIDE)$/i.test(t)) ?? null;
    const origin = it.match(/class="external"\s+name="([^"]+)"/)?.[1] ?? it.match(/name="([a-z0-9.-]+\.[a-z]{2,})"/i)?.[1] ?? null;
    const img = it.match(/<img[^>]*src="(https:\/\/img\.leparking\.fr\/[^"]+)"/)?.[1] ?? null;
    out.push({
      externalId: id, url: "https://www.leparking.fr" + href, originDomain: origin,
      title: alt && alt.length > 3 ? alt : `Citroën ${brandModel || "BX"}`,
      description: null,
      priceEur: parsePrice(it.match(/class="prix">\s*([^<]+)/)?.[1] ?? null),
      priceKind: /ench[èe]res/i.test(alt ?? "") ? "puja_actual" : "fijo",
      publishedAt: date ? `${date.slice(6)}-${date.slice(3, 5)}-${date.slice(0, 2)}T12:00:00Z` : null,
      make: "Citroën", model: /break/i.test(brandModel) ? "BX Break" : "BX",
      year: parseYear(year ?? null), mileageKm: parseKm(km ?? null), fuel,
      transmission: tail.find((t) => /^(MANUELLE|AUTOMATIQUE)$/i.test(t)) ?? null,
      // Le Parking es internacional: solo la etiqueta de región francesa acredita que el coche está en Francia.
      postalCode: region ? cp : null, regionHint: region, country: region ? "FR" : "EXT",
      sellerType: /class="seller"\s*>\s*Particulier/i.test(it) ? "particular" : /class="seller"\s*>\s*Pro/i.test(it) ? "profesional" : null,
      images: img ? [img.replace(/\/\d+x\d+\//, "/640x480/")] : [],
    });
  }
  return out;
}

export function parseLeparkingDetail(html: string): Partial<RawListing> {
  const v = jsonLdBlocks(html).find((b: any) => b?.["@type"] === "Vehicle") as any;
  const imgs = [...new Set([...html.matchAll(/https:\/\/img\.leparking\.fr\/\d+x\d+\/pkg\/[^"'\s)]+/g)].map((m) => m[0].replace(/\/\d+x\d+\//, "/640x480/")))];
  const gone = /annonce (?:n'est plus|a [ée]t[ée] supprim[ée]e|expir[ée]e)|n'est plus disponible/i.test(html);
  // El JSON-LD de Le Parking no siempre es JSON válido: si no se puede interpretar, se leen los campos por patrón.
  const block = html.match(/"@type":\s*"Vehicle"[\s\S]*?<\/script>/)?.[0] ?? "";
  const field = (k: string) => (v?.[k] != null ? String(v[k]) : block.match(new RegExp(`"${k}":\\s*"([^"]*)"`))?.[1] ?? null);
  const rawDesc = field("description");
  if (!rawDesc) return { available: gone ? false : undefined };
  const desc = clean(rawDesc.replace(/\s+Ann[ée]e \d{4} Kilom[èe]tre.*$/i, ""));
  // Le Parking solo conserva el título del anuncio como «descripción»: si no aporta nada nuevo, no se guarda (ni se traduce dos veces).
  const title = clean(html.match(/<title>([^<]*)<\/title>/)?.[1] ?? "") ?? "";
  const same = !!desc && title.toLowerCase().includes(desc.toLowerCase());
  return {
    description: same ? undefined : desc, color: clean(field("color"))?.toLowerCase() ?? undefined,
    images: imgs.length ? imgs.slice(0, 12) : undefined,
    available: gone ? false : undefined, detailFetched: true,
  };
}

const YEARS = [1986, 1987, 1988, 1989, 1990, 1991, 1992, 1993, 1994, 1995];

export const leparking: Adapter = {
  id: "leparking",
  async search(ctx) {
    const map = new Map<string, RawListing>();
    let complete = true;
    // La paginación del sitio pasa por /tools/ (excluida en su robots.txt): en su lugar se trocea la consulta
    // por año para que cada página pública contenga todos sus resultados (25 como máximo por página).
    const slugs = [
      ...YEARS.map((y) => ({ slug: `citroen-bx-diesel-${y}`, label: `BX diésel ${y}` })),
      { slug: "citroen-bx-break-diesel", label: "BX Break diésel" },
      { slug: "citroen-bx-tzd", label: "BX TZD" }, { slug: "citroen-bx-trd", label: "BX TRD" },
      { slug: "citroen-bx-ourane", label: "BX Ourane" }, { slug: "citroen-bx-diesel", label: "BX diésel (control)" },
    ];
    for (const s of slugs) {
      const url = `https://www.leparking.fr/voiture-occasion/${s.slug}.html`;
      try {
        const r = await ctx.fetch(url);
        const ls = parseLeparkingList(r.text);
        if (ls.length >= 25 && s.slug !== "citroen-bx-diesel") complete = false;
        ctx.logQuery({ url, label: s.label, status: r.status, count: ls.length, hash: sha(ls.map((l) => l.externalId + l.priceEur).join("|")) });
        for (const l of ls) { if (!map.has(l.externalId)) map.set(l.externalId, l); if (l.originDomain && l.country === "FR") ctx.seenDomain(l.originDomain, l.url); }
      } catch (e) { complete = false; ctx.logError(url, "listado", String((e as Error).message)); if (map.size === 0 && s === slugs[0]) throw e; }
    }
    const listings = [...map.values()].filter((l) => l.country === "FR" && /\bbx\b/i.test(`${l.title} ${l.model}`));
    for (const l of listings) {
      if (/essence/i.test(l.fuel ?? "") || ctx.hasFreshDetail(l.externalId) || !ctx.takeDetailBudget()) continue;
      try { Object.assign(l, Object.fromEntries(Object.entries(parseLeparkingDetail((await ctx.fetch(l.url)).text)).filter(([, v]) => v != null))); }
      catch (e) { ctx.logError(l.url, "detalle", String((e as Error).message)); }
    }
    return { listings, complete };
  },
};
