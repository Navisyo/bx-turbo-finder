# BX Turbo Finder — Francia

Buscador especializado que localiza **Citroën BX Turbo Diesel de segunda mano a la venta en Francia**. Interfaz en español, anuncios reales traducidos, búsqueda manual con un botón y búsqueda automática diaria a las 07:00 (hora de París).

- Sin datos ficticios: si no hay vehículos, muestra cero resultados.
- Solo fuentes públicas que lo permiten; nunca se eluden CAPTCHA, logins ni bloqueos.
- Documentación complementaria: [docs/FUENTES.md](docs/FUENTES.md) · [docs/INFORME.md](docs/INFORME.md)

## Arquitectura

| Capa | Dónde | Qué hace |
|---|---|---|
| Interfaz | `src/app/page.tsx`, `src/components/*` | Next.js (App Router) + React + Tailwind + Framer Motion. Mobile-first. Mapa con Leaflet. |
| API | `src/app/api/*` | `search` (botón), `search/[id]` (progreso por sondeo), `vehicles`, `favorites`, `cron`, `worker`, `admin/*`. |
| Orquestador | `src/lib/engine/orchestrator.ts` | Cola de tareas en base de datos: una tarea por fuente, concurrencia controlada, reintentos exponenciales, relevo entre invocaciones. |
| Trabajadores | `src/lib/engine/adapters/*` | Un adaptador independiente por fuente + adaptador genérico configurable (schema.org). |
| Inteligencia | `classify.ts`, `dedupe.ts`, `translate.ts`, `discovery.ts` | Reglas deterministas primero, IA opcional después; duplicados por puntos con vetos; traducción con caché. |
| Persistencia | `supabase/migrations/*.sql`, `src/lib/db.ts` | PostgreSQL (Supabase). En local, sin `DATABASE_URL`, usa PGlite (PostgreSQL embebido) con las mismas migraciones. |

La petición del botón **no** hace la extracción: crea la búsqueda, responde al instante y el trabajo corre después de la respuesta (`after()`), acotado en tiempo y con relevo a `/api/worker` si queda trabajo. El navegador sondea el progreso real cada 2,5 s.

> Nota sobre el stack: se pedía «preferentemente» Trigger.dev/Inngest, shadcn/ui y Firecrawl. Para no crear cuentas ni gastos, las tareas largas se resuelven con la cola propia en PostgreSQL (equivalente funcional: reintentos, relevo, idempotencia), los componentes son propios con el mismo enfoque (Tailwind + Lucide) y la extracción es HTTP directo respetando `robots.txt`.

## Instalación local

```bash
npm install
cp .env.example .env.local   # rellene ADMIN_PASSWORD y CRON_SECRET (DATABASE_URL es opcional en local)
npm run dev
```

Abra http://localhost:3000 y pulse **BUSCAR EN TODA FRANCIA**. Panel privado en `/admin`.

| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo |
| `npm run search` | Lanza una búsqueda completa desde la terminal (con el servidor parado) |
| `npm test` | Pruebas unitarias y de integración (Vitest, base de datos en memoria) |
| `npm run e2e` | Pruebas end-to-end con Playwright (escritorio y móvil) |
| `npm run build` | Compilación de producción |

## Despliegue (Vercel + Supabase)

1. **Supabase**: cree un proyecto (región `eu-west-3`, París). En *Connect → Transaction pooler* copie la cadena de conexión.
2. **Migraciones**: se aplican solas en el primer arranque (tabla `schema_migrations`). También puede ejecutar `supabase/migrations/0001_init.sql` en el editor SQL.
3. **Vercel**: `vercel link`, y defina las variables de `.env.example` (`DATABASE_URL`, `ADMIN_PASSWORD`, `CRON_SECRET`; opcionales las de IA y búsqueda web) en *Production*.
4. `vercel --prod`.

### Automatización diaria (07:00 París)

`vercel.json` programa dos disparos de Vercel Cron: **05:00 UTC** (`/api/cron`) y **06:00 UTC** (`/api/cron/invierno`). El servidor calcula la hora real de `Europe/Paris` y ejecuta solo el disparo que cae en las 07:xx (el de 05:00 UTC en horario de verano, el de 06:00 UTC en invierno); el otro responde `started: false`. Tampoco repite si ya hubo búsqueda automática ese día. La lógica está en `src/lib/schedule.ts` y cubierta por pruebas.
En el plan Hobby de Vercel el disparo puede retrasarse dentro de esa hora. Prueba manual: `curl -H "Authorization: Bearer $CRON_SECRET" "https://<dominio>/api/cron?force=1"`.

## Mantenimiento y ampliación

- **Variantes del vehículo**: `src/config/variants.ts` (patrones que confirman, indicios, exclusiones, términos). Términos extra también desde `/admin → Configuración`.
- **Nueva fuente con datos schema.org**: `/admin → Fuentes nuevas → Integrar` (adaptador `generic-jsonld`, sin programar).
- **Nueva fuente a medida**: cree `src/lib/engine/adapters/<fuente>.ts` implementando `Adapter`, regístrela en `adapters/index.ts` y añádala a `src/config/sources.ts`. Guarde una página real en `tests/fixtures/` y añada su prueba.
- **Si una fuente cambia su HTML**: la fuente aparecerá con 0 anuncios o error en `/admin → Fuentes / Errores`; actualice el *parser* y su fixture.
- **Activar IA**: defina `ANTHROPIC_API_KEY` (traducción completa y segunda opinión en los «pendientes»; la IA nunca confirma sin citar una frase literal del anuncio).
- **Activar búsqueda web y descubrimiento por buscador**: defina `BRAVE_SEARCH_API_KEY` y active la fuente «Búsqueda web» en `/admin`.
- **Límites y presupuesto**: `/admin → Configuración` (fichas por búsqueda, caracteres de traducción/día, USD de IA/día, pausa entre peticiones, concurrencia).
- **Historial**: nada se borra automáticamente; los anuncios retirados pasan a «Vendido o retirado» tras dos verificaciones fallidas (o cuando la propia ficha lo declara).

## Seguridad

- Claves solo en variables de entorno del servidor; el navegador nunca habla con la base de datos.
- RLS activado en todas las tablas, sin políticas para `anon`/`authenticated`.
- `/admin` protegido por contraseña (cookie firmada HMAC, `httpOnly`, `sameSite=strict`, 12 h, límite de intentos). `/api/cron` y `/api/worker` exigen `CRON_SECRET`.
- Una sola búsqueda activa a la vez (índice único parcial) y pausa mínima entre búsquedas manuales.

## Créditos

Imagen del hero: *1992 Citroën BX 17 TZD Turbo Diesel*, foto de Charlie (Wikimedia Commons), licencia CC BY 2.0. Es ilustrativa y no representa un vehículo en venta. Mapa: © OpenStreetMap, © CARTO. Geocodificación: geo.api.gouv.fr.
