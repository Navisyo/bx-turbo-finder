import type { FetchResult } from "./types";

export const USER_AGENT = "Mozilla/5.0 (compatible; BXTurboFinder/1.0; buscador especializado Citroen BX Turbo)";

export class BlockedError extends Error { constructor(msg: string, public status?: number) { super(msg); } }
export class RobotsError extends Error {}

type Rules = { disallow: string[]; allow: string[] };
const robotsCache = new Map<string, Promise<Rules>>();
const lastHit = new Map<string, number>();
const chains = new Map<string, Promise<unknown>>();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function parseRobots(txt: string): Rules {
  const rules: Rules = { disallow: [], allow: [] };
  let applies = false; let lastWasUA = false;
  for (const raw of txt.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, "").trim();
    const m = line.match(/^([a-z-]+)\s*:\s*(.*)$/i);
    if (!m) continue;
    const k = m[1].toLowerCase(); const v = m[2].trim();
    if (k === "user-agent") {
      const mine = v === "*" || /bxturbofinder/i.test(v);
      applies = lastWasUA ? applies || mine : mine;
      lastWasUA = true;
    } else {
      lastWasUA = false;
      if (!applies) continue;
      if (k === "disallow" && v) rules.disallow.push(v);
      if (k === "allow" && v) rules.allow.push(v);
    }
  }
  return rules;
}
const toRe = (p: string) => new RegExp("^" + p.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\\\$$/, "$"));
export function robotsAllows(rules: Rules, pathAndQuery: string): boolean {
  const best = (list: string[]) => list.filter((p) => toRe(p).test(pathAndQuery)).reduce((n, p) => Math.max(n, p.length), -1);
  const d = best(rules.disallow); const a = best(rules.allow);
  return d < 0 || a >= d;
}

async function rawFetch(url: string, timeoutMs: number): Promise<{ status: number; text: string }> {
  const res = await fetch(url, {
    headers: { "User-Agent": USER_AGENT, "Accept-Language": "fr-FR,fr;q=0.9", Accept: "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8" },
    redirect: "follow", signal: AbortSignal.timeout(timeoutMs), cache: "no-store",
  });
  return { status: res.status, text: await res.text() };
}

async function robotsFor(origin: string): Promise<Rules> {
  if (!robotsCache.has(origin)) {
    robotsCache.set(origin, rawFetch(origin + "/robots.txt", 10000)
      .then((r) => (r.status === 200 ? parseRobots(r.text) : { disallow: [], allow: [] }))
      .catch(() => ({ disallow: [], allow: [] })));
  }
  return robotsCache.get(origin)!;
}

/**
 * Descarga «educada»: respeta robots.txt, serializa las peticiones por dominio con una pausa mínima,
 * reintenta con espera exponencial los fallos transitorios y NUNCA intenta saltarse un bloqueo (403/401/CAPTCHA).
 */
export async function politeFetch(url: string, opts: { delayMs?: number; retries?: number; timeoutMs?: number } = {}): Promise<FetchResult> {
  const { delayMs = 1200, retries = 2, timeoutMs = 20000 } = opts;
  const u = new URL(url);
  const rules = await robotsFor(u.origin);
  if (!robotsAllows(rules, u.pathname + u.search)) throw new RobotsError(`robots.txt de ${u.hostname} no permite ${u.pathname}`);

  const run = async (): Promise<FetchResult> => {
    let lastErr: unknown;
    for (let attempt = 0; attempt <= retries; attempt++) {
      const wait = (lastHit.get(u.hostname) ?? 0) + delayMs - Date.now();
      if (wait > 0) await sleep(wait);
      const t0 = Date.now();
      try {
        lastHit.set(u.hostname, Date.now());
        const r = await rawFetch(url, timeoutMs);
        const ms = Date.now() - t0;
        if (r.status === 401 || r.status === 403) throw new BlockedError(`Acceso denegado por la fuente (HTTP ${r.status})`, r.status);
        if (/captcha-delivery|_Incapsula_Resource|cf-challenge|Just a moment\.\.\./i.test(r.text.slice(0, 4000)) && r.text.length < 20000) {
          throw new BlockedError("La fuente presenta un desafío anti-bot (no se elude)", r.status);
        }
        if (r.status === 429 || r.status >= 500) throw new Error(`HTTP ${r.status}`);
        return { status: r.status, text: r.text, ms, url };
      } catch (e) {
        if (e instanceof BlockedError) throw e;
        lastErr = e;
        if (attempt < retries) await sleep(1500 * 2 ** attempt);
      }
    }
    throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
  };
  const prev = chains.get(u.hostname) ?? Promise.resolve();
  const p = prev.catch(() => {}).then(run);
  chains.set(u.hostname, p);
  return p;
}

export function jsonLdBlocks(html: string): unknown[] {
  const out: unknown[] = [];
  for (const m of html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const d = JSON.parse(m[1].trim());
      if (Array.isArray(d)) out.push(...d); else if (d && Array.isArray(d["@graph"])) out.push(...d["@graph"]); else out.push(d);
    } catch { /* JSON-LD mal formado: se ignora */ }
  }
  return out;
}
