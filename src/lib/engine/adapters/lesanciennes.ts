import type { Adapter, RawListing } from "../types";
import { sha, parseKm, parsePrice, parseYear, clean, decodeEntities, stripTags } from "../text";

const PART_SLUG = /^(?:\d{5,}[a-z]*-|roue|pochette|alternateur|compteur|hayon|joint|kit|pieces?|tete|rotule|divers|phare|feu|jantes?|moteur|boite|siege|pare|porte|capot|aile|retroviseur|plaquettes|clignotants?|radiateur|pompe|demarreur|calandre|volant|tableau|sphere|echappement|embrayage|disques?|amortisseur|cable|durite|filtre|courroie|revue|manuel|brochure|miniature|catalogue|notice|lot)\b/i;

export function parseLesanciennesList(html: string): RawListing[] {
  const out: RawListing[] = [];
  for (const m of html.matchAll(/<article[^>]*data-testid="card-listing"[\s\S]*?<\/article>/g)) {
    const a = m[0];
    const href = a.match(/href="(?:https:\/\/www\.lesanciennes\.com)?(\/annonce\/([a-z0-9-]+?)-a(\d+))"/i);
    if (!href) continue;
    const slug = href[2];
    if (!/(^|-)bx(-|$)/.test(slug) || PART_SLUG.test(slug)) continue;
    const img = a.match(/<img[^>]*src="([^"]+)"/)?.[1];
    const date = a.match(/Publi[ée]e le (\d{2})\/(\d{2})\/(\d{4})/);
    out.push({
      externalId: href[3], url: "https://www.lesanciennes.com" + href[1],
      title: slug.replace(/-/g, " ").toUpperCase(),
      description: clean(stripTags(a.match(/<p class="line-clamp-2[^"]*"[^>]*>([\s\S]*?)<\/p>/)?.[1] ?? "")),
      priceEur: parsePrice(a.match(/translate="no">([^<]+)</)?.[1] ?? null),
      publishedAt: date ? `${date[3]}-${date[2]}-${date[1]}T12:00:00Z` : null,
      make: "Citroën", model: "BX", year: parseYear(slug.match(/^(19\d\d)-/)?.[1] ?? null),
      images: img ? [decodeEntities(img)] : [],
    });
  }
  return out;
}

/** Devuelve null cuando la ficha es de una pieza suelta y no de un vehículo. */
export function parseLesanciennesDetail(html: string): Partial<RawListing> | null {
  const meta = decodeEntities(html.match(/<meta name="description"\s+content="([^"]+)"/)?.[1] ?? "");
  if (/pi[èe]ce d[ée]tach[ée]e/i.test(meta)) return null;
  const text = stripTags(html);
  const spec = (label: string) => clean(text.match(new RegExp(`\\n${label}\\n([^\\n]+)`, "i"))?.[1]);
  const start = text.indexOf("\nDescription\n");
  const end = text.indexOf("Réf : #LA-", start);
  const desc = start >= 0 && end > start ? text.slice(start + 13, end).trim() : null;
  const cp = text.match(/\n[^\n]*\((\d{5})\)/);
  const city = text.match(/\n([^\n(]+)\((\d{5})\)/)?.[1];
  const upd = text.match(/Actualis[ée]e le\s*:\s*(\d{2})\/(\d{2})\/(\d{4})/);
  const seller = text.match(/Vendeur\s+(Particulier|Pro)/i)?.[1];
  // Solo las fotos del propio anuncio: la galería usa URLs firmadas de assets.lesanciennes.com y termina antes del bloque
  // «Annonces similaires» (cuyas fotos son de OTROS coches y jamás deben mezclarse).
  const cut = html.indexOf("Annonces similaires");
  const own = cut > 0 ? html.slice(0, cut) : html;
  const byPath = new Map<string, string>();
  for (const m of own.matchAll(/https:\/\/assets\.lesanciennes\.com\/uploads\/[^"\s]+?\.(?:jpe?g|png|webp)\?[^"\s]*/gi)) {
    const full = decodeEntities(m[0]); const key = full.split("?")[0];
    if (!byPath.has(key)) byPath.set(key, full);
  }
  const imgs = [...byPath.values()];
  const og = html.match(/<meta property="og:image" content="([^"]+)"/)?.[1];
  const priceBlock = text.match(/PRIX DEMAND[ÉE]\s*\n?\s*([\d\s  ]+€)/)?.[1];
  return {
    title: clean(decodeEntities(html.match(/<meta property="og:title" content="([^"]+)"/)?.[1] ?? "")) ?? undefined,
    description: clean(desc) ?? undefined,
    priceEur: parsePrice(priceBlock ?? null) ?? undefined,
    year: parseYear(spec("Ann[ée]e")) ?? undefined,
    mileageKm: parseKm(spec("Kilom[ée]trage")) ?? undefined,
    fuel: spec("(?:Carburant|[ÉE]nergie)") ?? undefined,
    transmission: spec("Bo[iî]te(?: de vitesses?)?") ?? undefined,
    color: spec("Couleur") ?? undefined,
    version: spec("(?:Version|Finition)") ?? undefined,
    location: clean(city) ?? undefined, postalCode: cp?.[1] ?? undefined,
    country: /Pays d'origine\nFrance|\(\d{5}\)/.test(text) ? "FR" : undefined,
    sellerType: seller ? (/pro/i.test(seller) ? "profesional" : "particular") : undefined,
    modifiedAt: upd ? `${upd[3]}-${upd[2]}-${upd[1]}T12:00:00Z` : undefined,
    images: imgs.length ? imgs.slice(0, 15) : og ? [og] : undefined,
    // La propia ficha declara cuándo el anuncio ya no está en línea.
    available: /Cette annonce a [ée]t[ée] retir[ée]e/i.test(text) ? false : true,
    detailFetched: true,
  };
}

export const lesanciennes: Adapter = {
  id: "lesanciennes",
  async search(ctx) {
    const map = new Map<string, RawListing>();
    let complete = true;
    const queries = ["citroen bx turbo", "citroen bx diesel", "citroen bx td", "citroen bx"];
    for (const qy of queries) {
      for (let page = 1; page <= 2; page++) {
        const url = `https://www.lesanciennes.com/annonces/?q=${encodeURIComponent(qy)}${page > 1 ? `&page=${page}` : ""}`;
        try {
          const r = await ctx.fetch(url);
          const ls = parseLesanciennesList(r.text);
          ctx.logQuery({ url, label: `«${qy}» (pág. ${page})`, status: r.status, count: ls.length, hash: sha(ls.map((l) => l.externalId + l.priceEur).join("|")) });
          for (const l of ls) if (!map.has(l.externalId)) map.set(l.externalId, l);
          if (!r.text.includes(`page=${page + 1}`)) break;
          if (page === 2) complete = false;
        } catch (e) { complete = false; ctx.logError(url, "listado", String((e as Error).message)); if (qy === queries[0] && page === 1) throw e; break; }
      }
    }
    const out: RawListing[] = [];
    for (const l of map.values()) {
      // LesAnciennes sigue listando anuncios ya retirados: la ficha se relee en cada búsqueda para verificar la disponibilidad.
      // Sin ficha no se puede distinguir un coche de una pieza: el anuncio se deja para la siguiente búsqueda.
      if (!ctx.takeDetailBudget()) { complete = false; continue; }
      try {
        const d = parseLesanciennesDetail((await ctx.fetch(l.url)).text);
        if (d === null) continue; // pieza suelta: se descarta
        Object.assign(l, Object.fromEntries(Object.entries(d).filter(([, v]) => v != null)));
        out.push(l);
      } catch (e) { complete = false; ctx.logError(l.url, "detalle", String((e as Error).message)); }
    }
    return { listings: out, complete };
  },
};
