/**
 * INVENTARIO DE FUENTES. Estado inicial comprobado el 30/11/2026 con peticiones reales (sin eludir protecciones).
 *  operativa   → adaptador implementado y probado con una consulta real.
 *  bloqueada   → la fuente rechaza el acceso automatizado (403 / anti-bot / login). NO se elude.
 *  pendiente   → acceso posible pero sin adaptador todavía, o requiere credencial/acuerdo.
 */
export type SourceSeed = {
  id: string; name: string; domain: string;
  kind: "portal" | "agregador" | "subastas" | "club" | "buscador" | "garaje" | "social" | "otro";
  adapter: string | null;
  status: "operativa" | "bloqueada" | "pendiente" | "inaccesible" | "desactivada";
  enabled: boolean; priority: number; notes: string; config?: Record<string, unknown>;
};

export const SOURCE_SEEDS: SourceSeed[] = [
  { id: "leparking", name: "Le Parking", domain: "leparking.fr", kind: "agregador", adapter: "leparking", status: "operativa", enabled: true, priority: 100,
    notes: "Agregador público. Indexa legítimamente anuncios de Leboncoin, La Centrale, Car & Classic, LesAnciennes, etc. robots.txt permite /voiture-occasion/." },
  { id: "paruvendu", name: "ParuVendu", domain: "paruvendu.fr", kind: "portal", adapter: "paruvendu", status: "operativa", enabled: true, priority: 90,
    notes: "Listado público /a/voiture-occasion/citroen/bx/ con fichas JSON-LD (schema.org/Vehicle)." },
  { id: "autoscout24", name: "AutoScout24", domain: "autoscout24.fr", kind: "portal", adapter: "autoscout24", status: "operativa", enabled: true, priority: 85,
    notes: "Listado público /lst/citroen/bx?cy=F. Datos estructurados en la propia página. robots.txt solo excluye /dealerarea/ para agentes genéricos." },
  { id: "lesanciennes", name: "LesAnciennes", domain: "lesanciennes.com", kind: "portal", adapter: "lesanciennes", status: "operativa", enabled: true, priority: 80,
    notes: "Buscador público /annonces/?q=. Se filtran piezas y se lee la ficha de cada BX candidato." },
  { id: "classictrader", name: "Classic Trader", domain: "classic-trader.com", kind: "portal", adapter: "classictrader", status: "operativa", enabled: true, priority: 60,
    notes: "Listado público con JSON-LD ItemList. En la verificación inicial devolvía 0 ofertas de BX." },
  { id: "leboncoin", name: "Leboncoin", domain: "leboncoin.fr", kind: "portal", adapter: null, status: "bloqueada", enabled: false, priority: 0,
    notes: "HTTP 403 (protección anti-bot DataDome). No se elude. Cobertura indirecta: sus anuncios indexados aparecen a través de Le Parking. Vía autorizada: acuerdo/API con Leboncoin." },
  { id: "lacentrale", name: "La Centrale", domain: "lacentrale.fr", kind: "portal", adapter: null, status: "bloqueada", enabled: false, priority: 0,
    notes: "HTTP 403 (anti-bot). No se elude. Cobertura indirecta parcial vía Le Parking." },
  { id: "carandclassic", name: "Car & Classic", domain: "carandclassic.com", kind: "portal", adapter: null, status: "bloqueada", enabled: false, priority: 0,
    notes: "HTTP 403 (Cloudflare). No se elude. Cobertura indirecta vía Le Parking." },
  { id: "automobilefr", name: "Automobile.fr", domain: "automobile.fr", kind: "portal", adapter: null, status: "bloqueada", enabled: false, priority: 0,
    notes: "HTTP 403 a clientes automatizados. No se elude." },
  { id: "largus", name: "L'Argus", domain: "largus.fr", kind: "portal", adapter: null, status: "pendiente", enabled: false, priority: 0,
    notes: "Accesible, pero la URL de anuncios de BX devolvió 404; falta localizar un listado público estable." },
  { id: "interencheres", name: "Interencheres", domain: "interencheres.com", kind: "subastas", adapter: null, status: "bloqueada", enabled: false, priority: 0,
    notes: "HTTP 403 a clientes automatizados. No se elude." },
  { id: "drouot", name: "Drouot / Gazette Drouot", domain: "drouot.com", kind: "subastas", adapter: null, status: "bloqueada", enabled: false, priority: 0,
    notes: "HTTP 403 a clientes automatizados. No se elude." },
  { id: "aguttes", name: "Aguttes", domain: "aguttes.com", kind: "subastas", adapter: null, status: "pendiente", enabled: false, priority: 0,
    notes: "Casa de subastas: catálogos puntuales, sin listado permanente de BX. Pendiente de adaptador de catálogo." },
  { id: "artcurial", name: "Artcurial Motorcars", domain: "artcurial.com", kind: "subastas", adapter: null, status: "pendiente", enabled: false, priority: 0,
    notes: "Casa de subastas: catálogos puntuales. Pendiente de adaptador de catálogo." },
  { id: "benzin", name: "Benzin", domain: "benzin.fr", kind: "subastas", adapter: null, status: "pendiente", enabled: false, priority: 0,
    notes: "Accesible (HTTP 200). Subastas en línea; pendiente de adaptador que distinga puja actual / adjudicación." },
  { id: "ouestfranceauto", name: "Ouest-France Auto", domain: "ouestfrance-auto.com", kind: "portal", adapter: null, status: "bloqueada", enabled: false, priority: 0,
    notes: "Protección Incapsula (desafío JavaScript). No se elude." },
  { id: "facebook", name: "Facebook Marketplace y grupos", domain: "facebook.com", kind: "social", adapter: null, status: "bloqueada", enabled: false, priority: 0,
    notes: "Requiere autenticación y sus condiciones prohíben la extracción automatizada. No se integra." },
  { id: "websearch", name: "Búsqueda web (API autorizada)", domain: "api.search.brave.com", kind: "buscador", adapter: "websearch", status: "pendiente", enabled: false, priority: 40,
    notes: "Adaptador implementado (Brave Search API). Inactivo hasta definir BRAVE_SEARCH_API_KEY. Cubriría clubes, garajes y clasificados regionales indexados." },
];

export const DEFAULT_SETTINGS: Record<string, unknown> = {
  schedule: { hour: 7, timezone: "Europe/Paris", enabled: true },
  extra_search_terms: [],
  limits: {
    max_detail_fetches_per_run: 60,
    max_translation_chars_per_day: 4500,
    max_ai_usd_per_day: 0.5,
    manual_search_cooldown_seconds: 90,
    source_concurrency: 3,
    request_delay_ms: 1200,
  },
};
