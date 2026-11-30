# Inventario de fuentes y estado de integración

Estado comprobado el **30/11/2026** con peticiones reales desde un cliente identificado (`BXTurboFinder/1.0`), respetando `robots.txt` y sin eludir protecciones. El estado en vivo está en `/admin → Fuentes` y en la sección «Cobertura» de la portada.

## Operativas (adaptador implementado y verificado con búsquedas reales)

| Fuente | Método | Observaciones |
|---|---|---|
| **Le Parking** (agregador) | Páginas públicas `/voiture-occasion/citroen-bx-diesel-<año>.html` | Indexa Leboncoin, La Centrale, Car & Classic, LesAnciennes, ParuVendu… Es la vía legítima de cobertura indirecta de los portales bloqueados. Su paginación pasa por `/tools/` (excluido en robots.txt), así que la consulta se trocea por año (1986-1995) para que cada página contenga todos sus resultados. Solo se aceptan anuncios con región francesa. No conserva la descripción completa del anuncio original. |
| **ParuVendu** | Listado público + ficha JSON-LD `schema.org/Vehicle` | Datos completos (potencia, color, vendedor, 8+ fotos). |
| **AutoScout24 (.fr)** | Datos estructurados incluidos en la página de listado, filtro `cy=F` | En la verificación: 3 BX en Francia, ninguno Turbo D. |
| **LesAnciennes** | Buscador público + ficha | Mezcla coches y piezas: se filtra por *slug* y la ficha confirma si es «pièce détachée». La ficha indica si el anuncio fue retirado. |
| **Classic Trader** | JSON-LD `ItemList` | 0 ofertas de BX en la verificación (resultado real). |

## Bloqueadas por la propia fuente (no se eluden)

| Fuente | Evidencia | Alternativa autorizada |
|---|---|---|
| Leboncoin | HTTP 403 (anti-bot DataDome) | Cobertura indirecta vía Le Parking; acuerdo/API con Leboncoin |
| La Centrale | HTTP 403 | Cobertura indirecta parcial vía Le Parking; feed profesional |
| Car & Classic | HTTP 403 (Cloudflare) | Cobertura indirecta vía Le Parking |
| Automobile.fr | HTTP 403 | Feed/acuerdo |
| Interencheres | HTTP 403 | Acuerdo/API |
| Drouot / Gazette Drouot | HTTP 403 | Acuerdo/API |
| Ouest-France Auto | Desafío JavaScript (Incapsula) | Acuerdo |
| Facebook Marketplace y grupos | Requiere login; condiciones prohíben la extracción | Ninguna automatizable |

## Pendientes de integración

| Fuente | Motivo |
|---|---|
| Búsqueda web (Brave Search API) | Adaptador implementado; falta `BRAVE_SEARCH_API_KEY`. Daría cobertura de clubes, garajes independientes y clasificados regionales indexados. |
| Benzin | Accesible; falta adaptador de subastas (puja actual / adjudicación). El modelo de datos ya distingue `salida`, `puja_actual`, `adjudicado`. |
| Aguttes, Artcurial Motorcars | Catálogos puntuales de subasta, sin listado permanente de BX. |
| L'Argus | La URL de anuncios probada devolvió 404; falta localizar un listado público estable. |
| Clubes y comunidades BX | Los dominios probados no respondieron; dependen del descubrimiento por búsqueda web. |

## Agente de descubrimiento

En cada búsqueda: (1) anota los dominios franceses de origen que aparecen en el agregador y, si hay clave, los resultados de la búsqueda web; (2) evalúa candidatos nuevos: acceso, `robots.txt`, datos `schema.org`, relevancia; (3) los marca `integrable`, `evaluado` o `descartado`; (4) un candidato `integrable` se incorpora desde `/admin → Fuentes nuevas` indicando la URL de su listado, y entra en el siguiente ciclo con el adaptador configurable.
Sin `BRAVE_SEARCH_API_KEY` el descubrimiento se limita a los dominios vistos en el agregador (en la primera ejecución todos eran portales ya inventariados, por lo que no surgió ninguna fuente nueva).
