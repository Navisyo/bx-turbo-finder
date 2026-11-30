export type Classification = "confirmado" | "probable" | "pendiente" | "no_relevante";
export type PriceKind = "fijo" | "salida" | "puja_actual" | "adjudicado" | "estimacion";

/** Anuncio tal y como lo entrega un adaptador. Todo campo desconocido queda en null: nunca se inventa. */
export type RawListing = {
  externalId: string;
  url: string;
  originDomain?: string | null; // dominio del anuncio original cuando la fuente es un agregador
  title: string;
  description?: string | null;
  priceEur?: number | null;
  priceKind?: PriceKind;
  publishedAt?: string | null;
  modifiedAt?: string | null;
  make?: string | null;
  model?: string | null;
  version?: string | null;
  year?: number | null;
  mileageKm?: number | null;
  engine?: string | null;
  powerHp?: number | null;
  fuel?: string | null;
  transmission?: string | null;
  color?: string | null;
  location?: string | null;
  postalCode?: string | null;
  regionHint?: string | null;
  country?: string | null;
  sellerType?: "particular" | "profesional" | null;
  images?: string[];
  detailFetched?: boolean;
  available?: boolean; // false si la propia ficha indica vendido/retirado
};

export type FetchResult = { status: number; text: string; ms: number; url: string };
export type QueryLog = { url: string; label: string; status: number; count: number; hash?: string; unchanged?: boolean };

export type AdapterContext = {
  sourceId: string;
  fetch: (url: string) => Promise<FetchResult>;
  /** ¿Ya tenemos la ficha de detalle de este anuncio (y es reciente)? Evita descargas repetidas. */
  hasFreshDetail: (externalId: string) => boolean;
  /** Presupuesto de fichas de detalle restante en esta ejecución. */
  takeDetailBudget: () => boolean;
  terms: string[];
  logQuery: (q: QueryLog) => void;
  logError: (url: string, stage: string, message: string) => void;
  /** Dominios vistos (agregadores): alimenta el agente de descubrimiento. */
  seenDomain: (domain: string, url?: string) => void;
  config: Record<string, unknown>;
};

export type AdapterResult = {
  listings: RawListing[];
  /** true si el listado se recorrió entero: solo entonces la ausencia de un anuncio cuenta como «no visto». */
  complete: boolean;
};

export type Adapter = { id: string; search: (ctx: AdapterContext) => Promise<AdapterResult> };

export type ClassifyResult = { classification: Classification; confidence: number; reasons: string[] };
