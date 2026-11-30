import { q, q1, getSetting } from "@/lib/db";
import { sha } from "./text";

type Limits = { max_translation_chars_per_day: number; max_ai_usd_per_day: number };
export type Translation = { text: string; provider: string } | null;

export const aiProvider = () => (process.env.ANTHROPIC_API_KEY ? "anthropic" : "ninguno");
export const translationProvider = () => (process.env.TRANSLATION_PROVIDER ?? (process.env.ANTHROPIC_API_KEY ? "anthropic" : "mymemory"));

export async function logUsage(runId: string | null, provider: string, operation: string, units: number, costUsd: number) {
  await q("insert into api_usage (run_id, provider, operation, units, cost_usd) values ($1,$2,$3,$4,$5)", [runId, provider, operation, units, costUsd]);
}
async function usedToday(provider: string): Promise<{ units: number; cost: number }> {
  const r = await q1("select coalesce(sum(units),0)::int as units, coalesce(sum(cost_usd),0)::float8 as cost from api_usage where provider = $1 and created_at > now() - interval '24 hours'", [provider]);
  return { units: r?.units ?? 0, cost: r?.cost ?? 0 };
}

export function chunkText(text: string, max = 450): string[] {
  const out: string[] = [];
  let cur = "";
  for (const piece of text.split(/(?<=[.!?;\n])\s+/)) {
    for (let p = piece; p.length; ) {
      const part = p.length > max ? p.slice(0, p.lastIndexOf(" ", max) > 50 ? p.lastIndexOf(" ", max) : max) : p;
      p = p.slice(part.length).trimStart();
      if ((cur + " " + part).trim().length > max) { if (cur) out.push(cur); cur = part; } else cur = (cur + " " + part).trim();
    }
  }
  if (cur) out.push(cur);
  return out;
}

async function myMemory(text: string): Promise<string> {
  const parts: string[] = [];
  for (const c of chunkText(text)) {
    const res = await fetch(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(c)}&langpair=fr|es`, { signal: AbortSignal.timeout(15000), cache: "no-store" });
    if (!res.ok) throw new Error(`MyMemory HTTP ${res.status}`);
    const j = (await res.json()) as { responseStatus: number | string; responseData?: { translatedText?: string } };
    const t = j.responseData?.translatedText ?? "";
    if (Number(j.responseStatus) !== 200 || !t || /MYMEMORY WARNING|QUERY LENGTH LIMIT/i.test(t)) throw new Error("MyMemory: cuota gratuita agotada o respuesta no válida");
    parts.push(t);
  }
  return parts.join(" ");
}

const PRICE_IN = Number(process.env.AI_USD_PER_MTOK_INPUT ?? 1);
const PRICE_OUT = Number(process.env.AI_USD_PER_MTOK_OUTPUT ?? 5);

export async function anthropicMessage(system: string, user: string, maxTokens: number): Promise<{ text: string; costUsd: number }> {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST", signal: AbortSignal.timeout(45000), cache: "no-store",
    headers: { "x-api-key": process.env.ANTHROPIC_API_KEY!, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: process.env.AI_MODEL ?? "claude-haiku-5-5", max_tokens: maxTokens, system, messages: [{ role: "user", content: user }] }),
  });
  if (!res.ok) throw new Error(`Anthropic HTTP ${res.status}`);
  const j = (await res.json()) as { content: { type: string; text?: string }[]; usage?: { input_tokens: number; output_tokens: number } };
  const costUsd = ((j.usage?.input_tokens ?? 0) * PRICE_IN + (j.usage?.output_tokens ?? 0) * PRICE_OUT) / 1e6;
  return { text: j.content.filter((c) => c.type === "text").map((c) => c.text).join(""), costUsd };
}

const SYSTEM = `Eres un traductor profesional de anuncios de automóviles del francés al español de España.
Traduce de forma literal y fiel. Conserva EXACTAMENTE precios, kilometrajes, fechas, cifras, datos técnicos, defectos declarados, observaciones y condiciones de venta.
No embellezcas, no resumas, no añadas ni omitas nada. Mantén siglas francesas útiles (CT, FFVE, LHM) tal cual. Devuelve únicamente la traducción.`;

/** Traduce FR→ES con caché persistente: el mismo texto nunca se traduce (ni se paga) dos veces. */
export async function translate(text: string | null | undefined, runId: string | null): Promise<Translation> {
  const src = (text ?? "").trim();
  if (!src) return null;
  const hash = sha("fr>es:" + src);
  const hit = await q1("select translated_text, provider from translation_cache where hash = $1", [hash]);
  if (hit) return { text: hit.translated_text, provider: hit.provider };

  const limits = await getSetting<Limits>("limits");
  const provider = translationProvider();
  try {
    let out: string; let cost = 0;
    if (provider === "anthropic" && process.env.ANTHROPIC_API_KEY) {
      if ((await usedToday("anthropic")).cost >= limits.max_ai_usd_per_day) return null;
      const r = await anthropicMessage(SYSTEM, src, Math.min(4000, Math.ceil(src.length / 2) + 200));
      out = r.text.trim(); cost = r.costUsd;
    } else if (provider === "mymemory") {
      if ((await usedToday("mymemory")).units + src.length > limits.max_translation_chars_per_day) return null;
      out = await myMemory(src);
    } else return null;
    if (!out) return null;
    await q("insert into translation_cache (hash, source_text, translated_text, provider, chars, cost_usd) values ($1,$2,$3,$4,$5,$6) on conflict (hash) do nothing", [hash, src, out, provider, src.length, cost]);
    await logUsage(runId, provider, "traduccion", src.length, cost);
    return { text: out, provider };
  } catch (e) {
    await q("insert into extraction_errors (run_id, source_id, stage, message) values ($1,$2,$3,$4)", [runId, null, "traduccion", String((e as Error).message).slice(0, 400)]);
    return null;
  }
}

/**
 * Segunda opinión por IA para anuncios «pendientes» (solo si hay proveedor). Salvaguarda: la IA solo puede
 * confirmar si cita una frase literal del anuncio que mencione el turbo diésel; jamás por el aspecto del coche.
 */
export async function aiReview(text: string, runId: string | null): Promise<{ classification: "confirmado" | "probable" | "pendiente" | "no_relevante"; reason: string } | null> {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  const limits = await getSetting<Limits>("limits");
  if ((await usedToday("anthropic")).cost >= limits.max_ai_usd_per_day) return null;
  try {
    const r = await anthropicMessage(
      `Clasificas anuncios franceses de Citroën BX. Objetivo: saber si el coche es un BX Turbo Diesel (motor XUD7TE 1769 cm³, 90 ch).
Responde SOLO JSON: {"clasificacion":"confirmado|probable|pendiente|no_relevante","cita":"frase literal del anuncio que lo justifica o cadena vacía","motivo":"explicación breve en español"}.
"confirmado" exige una cita literal que mencione turbo diésel. Un BX diésel atmosférico o de gasolina es "no_relevante". Si no hay datos, "pendiente".`,
      text.slice(0, 3000), 300);
    await logUsage(runId, "anthropic", "clasificacion", text.length, r.costUsd);
    const j = JSON.parse(r.text.match(/\{[\s\S]*\}/)?.[0] ?? "{}");
    let c = j.clasificacion as "confirmado" | "probable" | "pendiente" | "no_relevante";
    if (!["confirmado", "probable", "pendiente", "no_relevante"].includes(c)) return null;
    const cited = typeof j.cita === "string" && j.cita.length > 4 && text.toLowerCase().includes(j.cita.toLowerCase()) && /turbo|td\b/i.test(j.cita);
    if (c === "confirmado" && !cited) c = "probable";
    return { classification: c, reason: `IA: ${String(j.motivo ?? "").slice(0, 200)}${cited ? ` (cita: «${j.cita}»)` : ""}` };
  } catch { return null; }
}
