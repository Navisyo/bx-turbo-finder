# BX Turbo Finder — Francia

Buscador especializado que localiza **Citroën BX Turbo Diesel de segunda mano a la venta en Francia**. Interfaz en español, anuncios reales traducidos, búsqueda manual con un botón y búsqueda automática diaria a las 07:00 (hora de París).

- Sin datos ficticios: si no hay vehículos, muestra cero resultados.
- Solo fuentes públicas que lo permiten; nunca se eluden CAPTCHA, logins ni bloqueos.
- Documentación complementaria: [docs/FUENTES.md](docs/FUENTES.md) · [docs/INFORME.md](docs/INFORME.md)

## Arquitectura

| Capa | Dónde | Qué hace |
|---|---|---|
| Interfaz | `src/app/page.tsx`, `src/components/*` | Next.js (App Router) + React + Tailwind + Framer Motion. Mobile-first. Mapa con Leaflet. |
| API | `src/app/api/*` | `search` (botón), `search/[id]` (progreso y tramos de trabajo), `vehicles`, `favorites`, `cron`, `worker`, `admin/*`. |
| Orquestador | `src/lib/engine/orchestrator.ts` | Cola de tareas en base de datos: una tarea por fuente, concurrencia controlada, reintentos exponenciales, latido por tarea. |
| Trabajadores | `src/lib/engine/adapters/*` | Un adaptador independiente por fuente + adaptador genérico configurable (schema.org). |
| Inteligencia | `classify.ts`, `dedupe.ts`, `translate.ts`, `discovery.ts` | Reglas deterministas primero, IA opcional después; duplicados por puntos con vetos; traducción con caché. |
| Persistencia | `supabase/migrations/*.sql`, `src/lib/db.ts` | PostgreSQL (Supabase). En local, sin `DATABASE_URL`, usa PGlite (PostgreSQL embebido) con las mismas migraciones. |

**Producción**: https://bx-turbo-finder.vercel.app

### Cómo se ejecuta una búsqueda (importante en Vercel)

En Vercel una función solo tiene CPU mientras hay una petición viva esperándola: el trabajo «en segundo plano» tras responder se congela. Por eso no hay trabajo huérfano:

- **Búsqueda manual**: `POST /api/search` crea la búsqueda y responde al instante. El navegador la impulsa encadenando `GET /api/search/<id>?trabajar=1` (cada petición procesa un tramo real) y, en paralelo, sondea el progreso cada 2,5 s. Si se cierra la pestaña, la búsqueda se reanuda al volver a pulsar el botón o con el cron.
- **Búsqueda diaria**: `/api/cron` hace toda la extracción dentro de su propia petición (≈45 s; límite 300 s). `/api/cron/continuar` (25 min después) termina cualquier búsqueda que hubiera quedado a medias.
- **Tareas**: cada fuente es una tarea en base de datos con latido; 90 s sin latido la devuelve a la cola. Reintentos exponenciales (3) y una sola búsqueda activa a la vez.

> Nota sobre el stack: se pedía «preferentemente» Trigger.dev/Inngest, shadcn/ui y Firecrawl. Para no crear cuentas ni gastos, las tareas se resuelven con la cola propia en PostgreSQL, los componentes son propios (Tailwind + Lucide) y la extracción es HTTP directo respetando `robots.txt`.

### Cliente de base de datos (`src/lib/db.ts`)

Tres protecciones que resultaron imprescindibles en producción: (1) cola propia que nunca entrega a `postgres.js` más consultas simultáneas que conexiones (si no, las que esperan se cuelgan tras el pooler); (2) renovación del pool tras 4 s de inactividad y un reintento con conexión nueva (los sockets mueren cuando la instancia se suspende); (3) tiempo máximo de 12 s por consulta. Los parámetros `jsonb` se envían como texto.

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

Estado actual: proyecto de Vercel `bx-turbo-finder` (región `cdg1`, París) + PostgreSQL de Supabase.

**Base de datos en uso**: por el límite de proyectos gratuitos de la cuenta, la app vive dentro del proyecto Supabase `atlanterra-galicia-pilot`, aislada en el esquema **`bx_turbo`** con el usuario **`bx_turbo_app`** (propietario solo de ese esquema, sin permisos sobre las tablas del otro proyecto, `search_path = bx_turbo`). El esquema no está expuesto por la API de Supabase. Para mudarla a un proyecto propio basta con cambiar `DATABASE_URL`: las migraciones se aplican solas.

Desde cero:
1. Cree una base PostgreSQL (Supabase: *Connect → Transaction pooler*) y copie la cadena de conexión.
2. Las migraciones de `supabase/migrations/` se aplican solas en el primer arranque (tabla `schema_migrations`).
3. `vercel link` y defina en *Production* `DATABASE_URL`, `ADMIN_PASSWORD` y `CRON_SECRET` (opcionales: IA y búsqueda web).
4. `vercel --prod`.

Rotar la contraseña de la base: `alter role bx_turbo_app with password '…'`, actualizar `DATABASE_URL` en Vercel y redesplegar.

### Automatización diaria (07:00 París)

`vercel.json` programa cuatro disparos de Vercel Cron: **05:00 UTC** (`/api/cron`) y **06:00 UTC** (`/api/cron/invierno`), más `/api/cron/continuar` a las 05:25 y 06:25 UTC como red de seguridad. El servidor calcula la hora real de `Europe/Paris` y ejecuta solo el disparo que cae en las 07:xx (05:00 UTC en verano, 06:00 UTC en invierno); el otro responde `started: false`. No repite si ya hubo búsqueda automática ese día. Lógica en `src/lib/schedule.ts`, cubierta por pruebas.
Comprobado en producción: el 01/12/2026 Vercel lo disparó solo a las 06:00:26 UTC (07:00 de París). En el plan Hobby el disparo puede retrasarse dentro de esa hora. Prueba manual: `curl -H "Authorization: Bearer $CRON_SECRET" "https://bx-turbo-finder.vercel.app/api/cron?force=1"`.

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
