/* eslint-disable @typescript-eslint/no-explicit-any */
export type Vehicle = Record<string, any>;
export const NI = "No indicado";
export const eur = (n: number | null | undefined) => (n == null ? null : `${n.toLocaleString("es-ES")} €`);
export const km = (n: number | null | undefined) => (n == null ? NI : `${n.toLocaleString("es-ES")} km`);
export const val = (x: unknown) => (x == null || x === "" ? NI : String(x));
export const fecha = (d: string | null | undefined) => (d ? new Date(d).toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" }) : null);
export const fechaHora = (d: string | null | undefined) => (d ? new Date(d).toLocaleString("es-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—");
const HOUR = 3600000;
export const within = (d: string | null | undefined, hours: number) => !!d && Date.now() - new Date(d).getTime() < hours * HOUR;

export const PRICE_LABEL: Record<string, string> = { fijo: "Precio", salida: "Precio de salida (subasta)", puja_actual: "Puja actual (subasta)", adjudicado: "Precio de adjudicación", estimacion: "Estimación" };
export const FUEL: Record<string, string> = { diesel: "Diésel", gasolina: "Gasolina" };
export function fuelEs(f: string | null | undefined) { if (!f) return NI; return /di[eé]sel|gasoil/i.test(f) ? "Diésel" : /essence|gasol/i.test(f) ? "Gasolina" : f; }
export function gearEs(t: string | null | undefined) { if (!t) return NI; return /manu/i.test(t) ? "Manual" : /auto/i.test(t) ? "Automática" : t; }
export const sellerEs = (s: string | null | undefined) => (s === "particular" ? "Particular" : s === "profesional" ? "Profesional" : NI);

export function flags(v: Vehicle) {
  return {
    nuevo: within(v.first_seen_at, 72),
    rebajado: v.previous_price_eur != null && v.price_eur != null && v.previous_price_eur > v.price_eur,
    verificado: within(v.last_verified_at, 24) && v.availability === "disponible",
    pendiente: v.classification !== "confirmado",
    retirado: v.availability === "retirado",
  };
}
export function versionTag(v: Vehicle): string {
  const t = `${v.title_fr ?? ""} ${v.version ?? ""}`;
  if (/\btzd\b/i.test(t)) return "TZD Turbo";
  if (/\btrd\b/i.test(t)) return "TRD Turbo";
  if (/ourane/i.test(t)) return "Ourane";
  if (/mill[ée]sime/i.test(t)) return "Millésime";
  if (/break|evasion/i.test(t)) return "Break / Evasion";
  if (/turbo\s*d|tbo\s*d|\btd\b|turbo/i.test(t)) return "Turbo D";
  return "Sin precisar";
}
export function conditionTag(v: Vehicle): string {
  const t = `${v.primary?.condition_note ?? ""}`;
  if (/restaurer|non roulant|en l'[ée]tat|rouille|corrosion/i.test(t)) return "A restaurar / con defectos";
  if (/tr[èe]s bon|bel [ée]tat|exceptionnel|concours|restaur[ée]/i.test(t)) return "Muy buen estado";
  if (/bon [ée]tat|correct|roulant|origine/i.test(t)) return "Buen estado";
  return NI;
}
export const title = (v: Vehicle) => v.title_es || v.title_fr || "Citroën BX";
