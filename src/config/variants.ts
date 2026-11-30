/**
 * CONFIGURACIÓN CENTRAL DE VARIANTES — Citroën BX Turbo (mercado francés).
 * Modificar este archivo (o los "términos extra" del panel de administración) basta para
 * cambiar qué se busca y cómo se clasifica; no hay que tocar el motor.
 *
 * Referencia técnica usada por las reglas:
 *  - BX Turbo Diesel: motor XUD7TE, 1769 cm³, 90 ch (66 kW), 1988-1994.
 *  - BX diésel atmosféricos (NO turbo): 1.7 D (XUD7, 1769 cm³, 60 ch) y 1.9 D (XUD9, 1905 cm³, 64-71 ch).
 *  - La cilindrada 1769 cm³ es común al 1.7 D atmosférico y al Turbo D: por sí sola NO confirma el turbo.
 */

/** Términos que, en un anuncio de un BX, confirman la motorización Turbo Diesel. */
export const CONFIRM_PATTERNS: { re: RegExp; label: string }[] = [
  { re: /\bturbo[\s\-]*d(?:i[eé]sel)?\b/i, label: "menciona «Turbo D / Turbo Diesel»" },
  { re: /\bturbo[\s\-]*di[eé]sel\b/i, label: "menciona «Turbo Diesel»" },
  { re: /\bturbodi[eé]sel\b/i, label: "menciona «turbodiesel»" },
  { re: /\bt(?:ur)?bo\.?\s*d\b/i, label: "abreviatura «Tbo D»" },
  { re: /\b(?:trd|tzd|tgd|rd|d)[\s\-]*turbo\b/i, label: "versión «TRD/TZD Turbo»" },
  { re: /\bdi[eé]sel[\s\-]*turbo\b/i, label: "menciona «Diesel Turbo»" },
  { re: /\b1[.,]?[78][\s\-]*td\b/i, label: "menciona «1.7/1.8 TD»" },
  { re: /\bbx[\s\-]*(?:1[79][\s\-]*)?td\b/i, label: "denominación «BX TD»" },
  { re: /\b(?:ourane|mill[ée]sime|evasion|break|image)\s+td\b/i, label: "denominación «TD» tras el acabado" },
  { re: /\bxud\s*7\s*te\b/i, label: "código de motor XUD7TE" },
  { re: /\bturbo\b[^.]{0,40}\bgasoil\b|\bgasoil\b[^.]{0,40}\bturbo\b/i, label: "menciona turbo + gasoil" },
];

/** Indicios débiles: sugieren turbo diésel pero no lo demuestran. */
export const PROBABLE_PATTERNS: { re: RegExp; label: string }[] = [
  { re: /\b(?:trd|tzd)\b/i, label: "acabado TRD/TZD (existió con y sin turbo)" },
  { re: /\bturbo\b/i, label: "menciona «turbo» sin precisar combustible" },
  { re: /\btd\b/i, label: "menciona «TD»" },
  { re: /\bintercooler\b|\b[ée]changeur\b/i, label: "menciona intercooler/échangeur" },
  { re: /\bourane\b|\bmill[ée]sime\b/i, label: "serie Ourane/Millésime (se ofreció en Turbo D)" },
];

/** Turbo de gasolina / preparaciones: nunca se mezclan con el Turbo Diesel. */
export const PETROL_TURBO_PATTERNS: RegExp[] = [/\b4\s*tc\b/i, /\bgroupe\s*b\b/i, /\bturbo\s*essence\b/i];

/** Indicios de que NO es un vehículo completo en venta. */
export const NOT_A_CAR_PATTERNS: { re: RegExp; label: string }[] = [
  { re: /\b(pi[èe]ces?|pi[èe]ces d[ée]tach[ée]es|pour pi[èe]ces uniquement)\b/i, label: "piezas" },
  { re: /\b(alternateur|d[ée]marreur|compteur|phare|feu|pare[\s\-]?chocs?|jantes?|si[èe]ges?|banquette|moteur seul|bo[iî]te de vitesses? seule|turbo seul|culasse|radiateur|calandre|r[ée]troviseur|porti[èe]re|capot|aile|sph[èe]res? (?:neuves? )?[àa] vendre|pompe [àa] injection)\b/i, label: "componente suelto" },
  { re: /\b(miniature|1\/43|1\/18|1\/24|norev|solido|maquette|jouet|mod[èe]le r[ée]duit)\b/i, label: "miniatura/juguete" },
  { re: /\b(revue technique|rta|manuel|brochure|catalogue|affiche|notice|documentation|plaque [ée]maill[ée]e)\b/i, label: "documentación" },
  { re: /\b(recherche|cherche|achète|achete)\b.{0,30}\bbx\b/i, label: "anuncio de búsqueda, no de venta" },
];

/** Potencias (ch) coherentes con cada motor diésel del BX. */
export const TURBO_D_HP = { min: 88, max: 92 };
export const ATMO_D_HP = { min: 58, max: 73 };

/** Variantes buscadas (se combinan con los adaptadores de cada fuente). */
export const SEARCH_TERMS: string[] = [
  "Citroën BX Turbo Diesel",
  "Citroën BX Turbo D",
  "Citroën BX TRD Turbo",
  "Citroën BX TZD Turbo",
  "Citroën BX TD",
  "Citroën BX 1.7 Turbo Diesel",
  "Citroën BX 1.8 Turbo Diesel",
  "Citroën BX 1769 cm³ Turbo Diesel",
  "Citroën BX turbodiesel",
  "BX Turbo à vendre",
  "BX Turbo Diesel occasion",
  "BX TRD Turbo occasion",
  "BX TZD Turbo occasion",
  "BX Turbo Diesel collection",
  "BX Turbo Diesel particulier",
  "BX Turbo Diesel garage",
  "BX Turbo Diesel enchères",
];

/**
 * Denominaciones históricas adicionales. Solo las marcadas `verified: true` participan en la clasificación;
 * el resto queda documentado a la espera de verificación con documentación de época.
 */
export const HISTORICAL_NAMES: { name: string; verified: boolean; note: string }[] = [
  { name: "BX TRD Turbo", verified: true, note: "Acabado medio Turbo D (1988-1992)." },
  { name: "BX TZD Turbo", verified: true, note: "Acabado alto Turbo D (1989-1993)." },
  { name: "BX Turbo D", verified: true, note: "Denominación de final de serie (1992-1994)." },
  { name: "BX Ourane Turbo D", verified: true, note: "Serie especial; visto en anuncios reales como «Tbo D Ourane»." },
  { name: "BX Millésime Turbo D", verified: false, note: "Serie especial de final de serie; pendiente de verificar que todas fueran Turbo D." },
  { name: "BX Evasion Turbo D (break)", verified: true, note: "Carrocería familiar «Evasion» con motor Turbo D." },
  { name: "BX 4TC", verified: true, note: "Turbo de GASOLINA (Grupo B). Excluido del ámbito Turbo Diesel." },
];

export const NOT_INDICATED = "No indicado";
