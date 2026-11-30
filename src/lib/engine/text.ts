import crypto from "node:crypto";

export const sha = (s: string) => crypto.createHash("sha256").update(s).digest("hex");

export function decodeEntities(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&euro;/g, "€")
    .replace(/&eacute;/g, "é").replace(/&egrave;/g, "è").replace(/&ecirc;/g, "ê").replace(/&euml;/g, "ë")
    .replace(/&agrave;/g, "à").replace(/&acirc;/g, "â").replace(/&ccedil;/g, "ç").replace(/&ocirc;/g, "ô")
    .replace(/&ucirc;/g, "û").replace(/&ugrave;/g, "ù").replace(/&icirc;/g, "î").replace(/&iuml;/g, "ï")
    .replace(/&Eacute;/g, "É").replace(/&Egrave;/g, "È").replace(/&Agrave;/g, "À").replace(/&Ccedil;/g, "Ç")
    .replace(/&rsquo;/g, "’").replace(/&lsquo;/g, "‘").replace(/&laquo;/g, "«").replace(/&raquo;/g, "»").replace(/&deg;/g, "°")
    .replace(/&hellip;/g, "…").replace(/&ndash;/g, "–").replace(/&mdash;/g, "—").replace(/&oelig;/g, "œ");
}

export function stripTags(html: string): string {
  return decodeEntities(
    html.replace(/<!--[\s\S]*?-->/g, " ").replace(/<(script|style|svg|noscript)[\s\S]*?<\/\1>/gi, " ").replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div|li|h\d)>/gi, "\n").replace(/<[^>]+>/g, " "),
  ).replace(/[ \t  ]+/g, " ").replace(/\s*\n\s*/g, "\n").trim();
}

export const clean = (s: string | null | undefined) => (s == null ? null : decodeEntities(String(s)).replace(/\s+/g, " ").trim() || null);

/** "12 500 €", "€ 1 150", "1.500,00 EUR" → 12500. Devuelve null si no hay cifra (p. ej. «NC»). */
export function parsePrice(s: string | number | null | undefined): number | null {
  if (s == null) return null;
  if (typeof s === "number") return Number.isFinite(s) && s > 0 ? Math.round(s) : null;
  const m = s.replace(/[\s  .]/g, "").match(/(\d{2,7})(?:,\d{1,2})?/);
  if (!m) return null;
  const n = parseInt(m[1], 10);
  return n > 0 ? n : null;
}

export function parseKm(s: string | number | null | undefined): number | null {
  if (s == null) return null;
  if (typeof s === "number") return Number.isFinite(s) && s >= 0 ? Math.round(s) : null;
  const m = s.replace(/[\s  .]/g, "").match(/(\d{1,7})/);
  return m ? parseInt(m[1], 10) : null;
}

export function parseYear(s: string | number | null | undefined): number | null {
  if (s == null) return null;
  const m = String(s).match(/\b(19[5-9]\d|20[0-4]\d)\b/);
  return m ? parseInt(m[1], 10) : null;
}

export function normalizeFuel(s: string | null | undefined): "diesel" | "gasolina" | null {
  if (!s) return null;
  const t = s.toLowerCase();
  if (/di[eé]sel|gasoil|gazole/.test(t)) return "diesel";
  if (/essence|gasoline|petrol|benzin|sans plomb|super/.test(t)) return "gasolina";
  return null;
}

export function canonicalUrl(u: string): string {
  try {
    const x = new URL(u);
    x.hash = "";
    for (const k of [...x.searchParams.keys()]) if (/^(utm_|fbclid|gclid|xtor|ref$|source$)/i.test(k)) x.searchParams.delete(k);
    return `${x.protocol}//${x.hostname.replace(/^www\./, "")}${x.pathname.replace(/\/$/, "")}${x.search}`.toLowerCase();
  } catch { return u.trim().toLowerCase(); }
}

const STOP = new Set(["de", "la", "le", "les", "du", "des", "a", "à", "et", "en", "un", "une", "au", "aux", "vendre", "occasion", "vends", "vend", "voiture", "collection", "ancienne", "citroen", "citroën"]);
export function tokens(s: string | null | undefined): Set<string> {
  return new Set((s ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").split(/[^a-z0-9]+/).filter((t) => t.length > 1 && !STOP.has(t)));
}
export function jaccard(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let i = 0;
  for (const t of a) if (b.has(t)) i++;
  return i / (a.size + b.size - i);
}

/** Extrae del texto del vendedor las frases que hablan de un tema. Devuelve la cita literal, sin interpretar. */
export function extractNote(desc: string | null | undefined, re: RegExp): string | null {
  if (!desc) return null;
  const parts = desc.split(/(?<=[.!?\n])\s+|\s*[+•]\s*|\s+-\s+/).map((s) => s.trim()).filter(Boolean);
  const hits = parts.filter((p) => re.test(p)).slice(0, 2).map((p) => (p.length > 220 ? p.slice(0, 217) + "…" : p));
  return hits.length ? hits.join(" · ") : null;
}
export const NOTE_PATTERNS = {
  ct: /\b(contr[ôo]le technique|ct\b|c\.t\.|contre[\s-]visite)/i,
  suspension: /\b(suspension|hydraulique|hydropneumatique|sph[èe]res?|lhm|accumulateur|correcteur de hauteur)/i,
  maintenance: /\b(entretien|factures?|carnet|r[ée]vision|distribution|vidange|embrayage (?:neuf|refait|chang[ée])|travaux effectu[ée]s)/i,
  condition: /\b(tr[èe]s bon [ée]tat|bon [ée]tat|bel [ée]tat|[ée]tat (?:exceptionnel|concours|moyen|correct|d'origine)|[àa] restaurer|en l'[ée]tat|rouille|corrosion|non roulant|roulante?|restaur[ée]e?)\b/i,
};

/** Código postal francés → código de departamento (incluye Córcega y ultramar). */
export function departmentFromPostal(cp: string | null | undefined): string | null {
  if (!cp || !/^\d{5}$/.test(cp)) return null;
  if (cp.startsWith("97") || cp.startsWith("98")) return cp.slice(0, 3);
  if (cp.startsWith("20")) return parseInt(cp, 10) < 20200 ? "2A" : "2B";
  return cp.slice(0, 2);
}
