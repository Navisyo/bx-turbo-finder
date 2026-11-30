# Informe de entrega — BX Turbo Finder (30/11/2026)

## 1. Resultados de la primera búsqueda real

Cuatro ejecuciones completas contra las fuentes reales (la última: 47 s, incremental).

| Métrica (última ejecución) | Valor |
|---|---|
| Fuentes consultadas / inaccesibles | 5 / 0 |
| Anuncios de Citroën BX detectados en Francia | 52 |
| Anuncios Turbo Diesel confirmados | 12 → **9 vehículos** tras agrupar duplicados (8 disponibles, 1 retirado) |
| Vehículos pendientes de confirmación (probables + pendientes) | 11 |
| Descartados (gasolina, diésel atmosférico, piezas) | 28 |
| Duplicados agrupados | 4 anuncios en 2 vehículos |
| Coste de APIs | 0,00 $ |

**BX Turbo Diesel confirmados** (precio ascendente; todos con enlace al anuncio original):

| Vehículo (título original) | Año | Km | Precio | Ubicación | Fuente(s) |
|---|---|---|---|---|---|
| BX GTD TURBO DIESEL | 1992 | 365 000 | 1 600 € | Perrex (01) | Le Parking → leboncoin.fr |
| CITROEN BX OURANE TD | 1991 | 318 000 | 2 000 € | Nice (06) | Le Parking → leboncoin.fr |
| CITROËN BX TZD TURBO 1992 - CLIM | 1992 | 236 700 | 3 700 € | Carsac-Aillac (24) | Le Parking (leboncoin, carandclassic, lesanciennes) + LesAnciennes |
| BX TZD Turbo «brun castor» *(retirado)* | 1990 | 155 000 | 3 800 € | Isserpent (03) | LesAnciennes |
| CITROËN BX TURBO D 1ÈRE MAIN | 1993 | 130 000 | 5 000 € | Pessac (33) | Le Parking → leboncoin.fr |
| CITROEN BX EVASION TURBO DIESEL | 1990 | 233 000 | 5 800 € | Arces-Dilo (89) | Le Parking → leboncoin.fr |
| Citroën BX 19 TD Evasion | 1992 | 140 000 | 7 300 € | Sainte-Vaubourg (08) | LesAnciennes |
| Citroën BX Tbo D Ourane | 1993 | 190 000 | 8 000 € | Magrie (11) | ParuVendu + Le Parking |
| CITROËN BX OURANE 1.8 TURBO DIESEL | 1992 | 142 800 | 8 500 € | Ajaccio (2A) | Le Parking → leboncoin.fr |

Casos que validan el diseño:
- Un anuncio de LesAnciennes categorizado por el vendedor como «BX TGE» (gasolina) resultó ser un **TZD Turbo** según su descripción y combustible: se clasificó bien, y la ficha indicaba que ya estaba retirado → aparece como «Vendido o retirado».
- El Ourane de Magrie aparece en ParuVendu y en Le Parking: se muestra **una sola tarjeta** con ambas fuentes (misma foto, km, código postal y precio).
- «BX diésel», «BX Ourane» o «BX TZD» sin mención de turbo quedan en **Pendientes de confirmación**, nunca entre los confirmados.

## 2. Errores encontrados y corregidos durante la validación

| Problema detectado | Corrección |
|---|---|
| Tres fuentes devolvían 403 | La cabecera User-Agent contenía una «ë»; ahora es ASCII. |
| Le Parking colaba anuncios de Marruecos, Polonia, España… (un código postal 20000 de Casablanca pasaba por Córcega) | Solo se aceptan anuncios con etiqueta de región francesa. |
| Piezas de LesAnciennes entre los pendientes | Sin ficha leída no se guarda el anuncio; filtro de *slug* ampliado. |
| **Fotos de «anuncios similares» mezcladas en la galería de LesAnciennes** | La galería se limita a las fotos propias del anuncio; la galería guardada se sincroniza en cada búsqueda. |
| Descripción completa sustituida por el resumen del listado en la segunda búsqueda | La ficha completa prevalece sobre el resumen. |
| Anuncios retirados que LesAnciennes sigue listando | Se lee el aviso de retirada de la propia ficha. |
| «Ourane TD» no reconocido; combustible de Le Parking no leído | Patrones y *parser* corregidos. |
| Desbordamiento horizontal en móvil (sección Cobertura) | Corregido y cubierto por prueba e2e. |

## 3. Informe de pruebas

| Suite | Resultado | Cobertura |
|---|---|---|
| Vitest (`npm test`) | **29/29** | Clasificación (confirmados, atmosféricos, gasolina, 4TC, piezas, contradicciones), deduplicación (vetos y evidencias), *parsers* de las 5 fuentes sobre páginas reales, robots.txt, horario 07:00 París verano/invierno, pipeline completo sobre PostgreSQL en memoria (idempotencia, historial de precios, agrupación, búsqueda única). |
| Playwright (`npm run e2e`) | **20/20** (10 en escritorio 1440 px + 10 en móvil Pixel 7) | Español, hero, botón → búsqueda real en backend, sin búsquedas duplicadas, orden por precio con «sin precio» al final, enlaces originales, pendientes separados, filtros, ficha con francés original e historial, favoritos persistentes, comparador, mapa, sin desbordamiento, rutas privadas 401, panel de administración. |
| ESLint / TypeScript / `next build` | Sin errores | — |

Las pruebas de *parsers* usan páginas reales que no se versionan (contenido de terceros); sin ellas ese bloque se omite (`scripts/fetch-fixtures.sh`).
No probado: el despliegue en Vercel y el disparo real de Vercel Cron (pendientes de la base de datos de producción); la rama de IA (sin `ANTHROPIC_API_KEY`) y la de búsqueda web (sin `BRAVE_SEARCH_API_KEY`).

## 4. Informe de costes

| Concepto | Coste | Nota |
|---|---|---|
| Extracción (HTTP directo, ~60-70 peticiones por búsqueda, 1,2 s entre peticiones por dominio) | 0 $ | Sin Firecrawl ni proxies. |
| Traducción (MyMemory, gratuito) | 0 $ | ~4 500 caracteres/día (límite configurado). Caché persistente: cada texto se traduce una vez. |
| Geocodificación (geo.api.gouv.fr) | 0 $ | API pública oficial. |
| IA (opcional, Anthropic) | 0 $ hoy | Tope diario configurable (0,50 $ por defecto); coste estimado por tokens y registrado por búsqueda. |
| Vercel Hobby + Postgres gratuito | 0 $ | — |

Optimización aplicada: reglas antes que IA; ficha de detalle solo para diésel o combustible desconocido y solo si no es reciente; títulos sin palabras francesas no se traducen; el coste y el consumo se ven en `/admin → Costes`.

## 5. Limitaciones pendientes

1. **Despliegue**: falta conectar la base de datos de producción (ver README). Supabase rechazó crear el proyecto por el límite de 2 proyectos gratuitos de la cuenta; la alternativa elegida (Neon vía Vercel) requiere aceptar sus términos en el navegador.
2. **Cobertura**: Leboncoin, La Centrale, Car & Classic, Automobile.fr, Interencheres, Drouot, Ouest-France Auto y Facebook bloquean el acceso automatizado. Solo hay cobertura indirecta de los anuncios que indexa Le Parking, que puede ir con retraso y no incluye la descripción completa ni todas las fotos.
3. **Traducción**: con el traductor gratuito, 6 de 20 vehículos tenían la descripción aún sin traducir tras el primer día (se muestra el francés con la etiqueta «Traducción pendiente» y se completa en días siguientes). Con `ANTHROPIC_API_KEY` se traduce todo en la misma búsqueda.
4. **Subastas y clubes**: sin adaptadores todavía (Benzin, Aguttes, Artcurial) ni búsqueda web (falta clave).
5. **Descubrimiento**: sin clave de búsqueda web solo ve los dominios que aparecen en el agregador; no descubrió fuentes nuevas.
6. **Clasificación por fotografía**: no implementada; el hash perceptual se usa solo para detectar duplicados.
7. **Horario**: desde el panel solo se puede elegir entre 05:00-08:00 de París sin editar `vercel.json`; en Vercel Hobby el disparo puede retrasarse hasta una hora.
8. **Datos de los anunciantes**: kilometrajes o años absurdos (p. ej. 494 092 km) se muestran tal cual los publica el vendedor.
