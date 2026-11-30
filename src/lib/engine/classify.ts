import { CONFIRM_PATTERNS, PROBABLE_PATTERNS, PETROL_TURBO_PATTERNS, NOT_A_CAR_PATTERNS, TURBO_D_HP, ATMO_D_HP } from "@/config/variants";
import type { ClassifyResult, RawListing } from "./types";
import { normalizeFuel } from "./text";

const PETROL_VERSION = /\b(gti|16\s*s(?:oupapes)?|16v|1[4569][\s.]*(?:e|re|te|tge|rs|trs|tgs|tzs|gt|tri|tzi|tgi)\b|tge|trs|tzs|tzi|tri|tgs|sport|digit)\b/i;
const ATMO_DIESEL = /\b(1[.,]9\s*d\b|19\s*(?:t?[rg]d|d)\b|1905\s*cm|1[.,]9\s*di[eé]sel|xud\s*9|di[eé]sel atmosph[ée]rique|non turbo|sans turbo)\b/i;

export type ClassifyInput = Pick<RawListing, "title" | "description" | "version" | "fuel" | "powerHp" | "engine" | "year" | "make" | "model">;

/**
 * Clasificación determinista (primera línea, coste cero). La IA —si hay proveedor configurado— solo
 * interviene después sobre los casos «pendiente», y nunca puede confirmar por aspecto exterior.
 */
export function classifyByRules(l: ClassifyInput): ClassifyResult {
  const title = `${l.title ?? ""} ${l.version ?? ""}`;
  const head = `${l.make ?? ""} ${l.model ?? ""} ${title}`;
  const all = `${head} ${l.engine ?? ""} ${l.description ?? ""}`;
  const reasons: string[] = [];

  if (!/\bbx\b/i.test(head)) return { classification: "no_relevante", confidence: 0.95, reasons: ["El anuncio no corresponde a un Citroën BX"] };

  for (const p of NOT_A_CAR_PATTERNS) {
    if (p.re.test(title) && !/\bpour pi[èe]ces\b/i.test(title)) {
      return { classification: "no_relevante", confidence: 0.9, reasons: [`No es un vehículo completo en venta (${p.label})`] };
    }
  }
  if (PETROL_TURBO_PATTERNS.some((re) => re.test(all))) {
    return { classification: "no_relevante", confidence: 0.9, reasons: ["Turbo de gasolina (BX 4TC o preparación): fuera del ámbito Turbo Diesel"] };
  }

  const fuel = normalizeFuel(l.fuel) ?? null;
  const hp = l.powerHp ?? null;
  const confirm = CONFIRM_PATTERNS.filter((p) => p.re.test(all));
  const confirmInTitle = CONFIRM_PATTERNS.some((p) => p.re.test(title));
  const hpTurbo = hp != null && hp >= TURBO_D_HP.min && hp <= TURBO_D_HP.max;
  const hpAtmo = hp != null && hp >= ATMO_D_HP.min && hp <= ATMO_D_HP.max;

  if (l.year != null && (l.year < 1982 || l.year > 1995)) reasons.push(`Año declarado (${l.year}) fuera de la producción del BX (1982-1994): dato a verificar`);
  else if (l.year != null && l.year < 1988 && confirm.length) reasons.push(`Año declarado (${l.year}) anterior al lanzamiento del Turbo D (1988): dato a verificar`);

  if (confirm.length) {
    reasons.unshift(...confirm.slice(0, 3).map((c) => `El anuncio ${c.label}`));
    if (fuel === "gasolina") {
      return { classification: "pendiente", confidence: 0.35, reasons: [...reasons, "Contradicción: el combustible declarado es gasolina"] };
    }
    if (hpAtmo && fuel === "diesel") {
      return { classification: "pendiente", confidence: 0.4, reasons: [...reasons, `Contradicción: la potencia declarada (${hp} ch) corresponde a un diésel atmosférico`] };
    }
    if (ATMO_DIESEL.test(title) && !confirmInTitle) {
      return { classification: "pendiente", confidence: 0.4, reasons: [...reasons, "Contradicción: el título indica un diésel atmosférico"] };
    }
    let confidence = confirmInTitle ? 0.9 : 0.8;
    if (fuel === "diesel") { confidence += 0.04; reasons.push("Combustible declarado: diésel"); }
    if (hpTurbo) { confidence += 0.05; reasons.push(`Potencia declarada (${hp} ch) coherente con el motor XUD7TE`); }
    return { classification: "confirmado", confidence: Math.min(confidence, 0.99), reasons };
  }

  if (fuel === "gasolina" || (fuel == null && PETROL_VERSION.test(title))) {
    return { classification: "no_relevante", confidence: 0.85, reasons: ["BX de gasolina (sin turbo diésel)"] };
  }
  if (fuel === "diesel" && hpTurbo) {
    return { classification: "confirmado", confidence: 0.85, reasons: [`Diésel de ${hp} ch: en el BX esa potencia solo la ofrece el Turbo D (XUD7TE)`, ...reasons] };
  }
  if (fuel === "diesel" && hpAtmo) {
    return { classification: "no_relevante", confidence: 0.85, reasons: [`Diésel atmosférico (${hp} ch), no Turbo D`] };
  }
  if (ATMO_DIESEL.test(all)) {
    return { classification: "no_relevante", confidence: 0.8, reasons: ["Diésel atmosférico 1.9 D / sin turbo según el anuncio"] };
  }
  const probable = PROBABLE_PATTERNS.filter((p) => p.re.test(all));
  if (probable.length && fuel === "diesel") {
    return { classification: "probable", confidence: 0.6, reasons: [...probable.map((p) => `Indicio: ${p.label}`), "Combustible declarado: diésel", ...reasons] };
  }
  if (probable.length) {
    return { classification: "pendiente", confidence: 0.35, reasons: [...probable.map((p) => `Indicio: ${p.label}`), "Combustible no indicado: motorización sin verificar", ...reasons] };
  }
  if (fuel === "diesel") {
    return { classification: "pendiente", confidence: 0.3, reasons: ["BX diésel sin precisar si es Turbo D o atmosférico", ...reasons] };
  }
  return { classification: "pendiente", confidence: 0.2, reasons: ["Motorización no indicada en el anuncio", ...reasons] };
}
