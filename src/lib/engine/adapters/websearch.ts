import type { Adapter, RawListing } from "../types";
import { sha, parsePrice, parseYear, clean } from "../text";

/* eslint-disable @typescript-eslint/no-explicit-any */
export type WebHit = { url: string; title: string; snippet: string };

/** Búsqueda web mediante API autorizada (Brave Search). Sin clave → devuelve null y la fuente queda «pendiente». */
export async function braveSearch(query: string): Promise<WebHit[] | null> {
  const key = process.env.BRAVE_SEARCH_API_KEY;
  if (!key) return null;
  const res = await fetch(`https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&country=fr&search_lang=fr&count=20`, {
    headers: { "X-Subscription-Token": key, Accept: "application/json" }, signal: AbortSignal.timeout(15000), cache: "no-store",
  });
  if (!res.ok) throw new Error(`Brave Search HTTP ${res.status}`);
  const j: any = await res.json();
  return (j.web?.results ?? []).map((r: any) => ({ url: r.url, title: clean(r.title) ?? "", snippet: clean(String(r.description ?? "").replace(/<[^>]+>/g, "")) ?? "" }));
}

const INTEGRATED = /leparking\.fr|paruvendu\.fr|autoscout24\.|lesanciennes\.com|classic-trader\.com/i;
const NOT_LISTING = /wikipedia|youtube|forum|caradisiac\.com\/(?:fiches|modele)|largus\.fr\/fiche|pinterest|facebook\.com|instagram|ebay\.[a-z]+\/b\//i;

export const websearch: Adapter = {
  id: "websearch",
  async search(ctx) {
    if (!process.env.BRAVE_SEARCH_API_KEY) throw new Error("BRAVE_SEARCH_API_KEY no configurada: búsqueda web no ejecutada");
    const map = new Map<string, RawListing>();
    const maxQueries = Number(ctx.config.max_queries ?? 6);
    for (const term of ctx.terms.slice(0, maxQueries)) {
      const qy = `${term} à vendre France`;
      const hits = (await braveSearch(qy)) ?? [];
      ctx.logQuery({ url: `brave:${qy}`, label: qy, status: 200, count: hits.length });
      for (const h of hits) {
        let host = "";
        try { host = new URL(h.url).hostname.replace(/^www\./, ""); } catch { continue; }
        ctx.seenDomain(host, h.url);
        if (INTEGRATED.test(host) || NOT_LISTING.test(h.url) || !/\bbx\b/i.test(h.title)) continue;
        if (!/vend|vente|occasion|annonce|prix|€|ench[èe]re/i.test(`${h.title} ${h.snippet}`)) continue;
        map.set(h.url, {
          externalId: sha(h.url).slice(0, 24), url: h.url, originDomain: host, title: h.title, description: h.snippet,
          priceEur: /€/.test(h.snippet) ? parsePrice(h.snippet.match(/([\d\s.]{3,9})\s*€/)?.[1] ?? null) : null,
          year: parseYear(h.title), make: "Citroën", model: "BX",
        });
      }
    }
    return { listings: [...map.values()], complete: false };
  },
};
