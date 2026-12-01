import "server-only";
import fs from "node:fs";
import path from "node:path";
import { SOURCE_SEEDS, DEFAULT_SETTINGS } from "@/config/sources";

/**
 * Capa de persistencia. Un único dialecto (PostgreSQL):
 *  - Producción: Supabase PostgreSQL mediante DATABASE_URL (pooler, solo servidor).
 *  - Desarrollo / pruebas sin DATABASE_URL: PGlite (PostgreSQL embebido) en .data/.
 */
export type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Driver = { query: (text: string, params?: unknown[]) => Promise<Row[]>; exec: (text: string) => Promise<void>; kind: string };

const g = globalThis as unknown as { __bxDb?: Promise<Driver> };

async function createDriver(): Promise<Driver> {
  const url = process.env.DATABASE_URL;
  let driver: Driver;
  if (url) {
    const { default: postgres } = await import("postgres");
    const connect = () => postgres(url, { prepare: false, max: 4, idle_timeout: 10, connect_timeout: 10, onnotice: () => {} });
    let sql = connect();
    let lastUse = Date.now();
    let busy = 0;
    // En serverless la instancia se suspende entre peticiones y los sockets del pool mueren sin avisar.
    // Por eso: (1) tras 4 s de inactividad se abre un pool nuevo; (2) si una consulta no responde en 12 s,
    // se descarta el pool y se reintenta UNA vez con conexión nueva; (3) nunca se espera indefinidamente.
    // El pool antiguo se cierra con margen: las consultas que aún viajan por él pueden terminar.
    const renew = () => { const old = sql; sql = connect(); void old.end({ timeout: 20 }).catch(() => {}); };
    // Cola propia: postgres.js (con prepare:false tras un pooler) deja colgadas las consultas que esperan conexión libre.
    // Nunca se le entregan más consultas simultáneas que conexiones tiene el pool.
    const MAX = 3;
    let inFlight = 0;
    const waiters: (() => void)[] = [];
    const acquire = () => (inFlight < MAX ? (inFlight++, Promise.resolve()) : new Promise<void>((res) => waiters.push(res)));
    const release = () => { const next = waiters.shift(); if (next) next(); else inFlight--; };
    const run = async (text: string, params: unknown[], used?: { client?: unknown }): Promise<Row[]> => {
      await acquire();
      try { return await runNow(text, params, used); } finally { release(); }
    };
    const runNow = async (text: string, params: unknown[], used?: { client?: unknown }): Promise<Row[]> => {
      if (busy === 0 && Date.now() - lastUse > 4000) renew();
      const client = sql;
      if (used) used.client = client;
      busy++;
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const pending = params.length ? client.unsafe(text, params as never[]) : client.unsafe(text);
        const timeout = new Promise<never>((_, rej) => { timer = setTimeout(() => rej(new Error(`SIN_RESPUESTA: ${text.replace(/\s+/g, " ").slice(0, 90)}`)), 12000); });
        pending.catch(() => {});
        return (await Promise.race([pending, timeout])) as unknown as Row[];
      } finally { clearTimeout(timer); busy--; lastUse = Date.now(); }
    };
    const safe = async (text: string, params: unknown[] = []): Promise<Row[]> => {
      const used: { client?: unknown } = {};
      try { return await run(text, params, used); }
      catch (e) {
        const msg = String((e as Error).message);
        if (!/SIN_RESPUESTA|CONNECTION_(CLOSED|ENDED|DESTROYED)|ECONNRESET|EPIPE|ETIMEDOUT|CONNECT_TIMEOUT/.test(msg + String((e as { code?: string }).code ?? ""))) throw e;
        if (used.client === sql) renew(); // si otra petición ya renovó el pool, se reutiliza el nuevo
        return run(text, params).catch((e2) => { throw new Error(`Base de datos sin respuesta: ${String((e2 as Error).message).replace("SIN_RESPUESTA: ", "")}`); });
      }
    };
    driver = {
      kind: "postgres",
      // postgres.js vuelve a serializar los parámetros tipados como jsonb: se envían como texto y los convierte el servidor.
      query: (text, params = []) => safe(text.replace(/\$(\d+)::jsonb/g, "$$$1::text::jsonb"), params),
      exec: async (text) => { await safe(text); },
    };
  } else {
    if (process.env.VERCEL) throw new Error("DATABASE_URL no está configurada: la base de datos de producción no está conectada.");
    const { PGlite } = await import("@electric-sql/pglite");
    const dir = process.env.PGLITE_DIR ?? path.join(process.cwd(), ".data", "pglite");
    const memory = dir === "memory";
    if (!memory) fs.mkdirSync(dir, { recursive: true });
    const db = memory ? new PGlite() : new PGlite(dir);
    driver = {
      kind: "pglite",
      query: async (text, params = []) => (await db.query(text, params as never[])).rows as Row[],
      exec: async (text) => { await db.exec(text); },
    };
  }
  await migrate(driver);
  await seed(driver);
  return driver;
}

async function migrate(d: Driver) {
  await d.exec("create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())");
  const done = new Set((await d.query("select name from schema_migrations")).map((r) => r.name));
  const dir = path.join(process.cwd(), "supabase", "migrations");
  if (!fs.existsSync(dir)) return;
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    if (done.has(f)) continue;
    await d.exec(fs.readFileSync(path.join(dir, f), "utf8"));
    await d.query("insert into schema_migrations (name) values ($1) on conflict do nothing", [f]);
  }
}

async function seed(d: Driver) {
  // Arranques en frío: si el registro ya está sembrado con todas las fuentes, no se repite (ahorra ~20 consultas).
  const have = await d.query("select (select count(*)::int from source_registry where discovered = false) as s, (select count(*)::int from system_settings) as k");
  if (have[0]?.s >= SOURCE_SEEDS.length && have[0]?.k >= Object.keys(DEFAULT_SETTINGS).length) return;
  for (const s of SOURCE_SEEDS) {
    // Inserta fuentes nuevas; en las existentes solo refresca metadatos no editables por el administrador.
    await d.query(
      `insert into source_registry (id, name, domain, kind, adapter, status, enabled, access_notes, priority, config)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb)
       on conflict (id) do update set name = excluded.name, adapter = excluded.adapter, kind = excluded.kind`,
      [s.id, s.name, s.domain, s.kind, s.adapter, s.status, s.enabled, s.notes, s.priority, JSON.stringify(s.config ?? {})],
    );
  }
  for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
    await d.query("insert into system_settings (key, value) values ($1, $2::jsonb) on conflict (key) do nothing", [k, JSON.stringify(v)]);
  }
}

export function db(): Promise<Driver> {
  if (!g.__bxDb) {
    g.__bxDb = createDriver().catch((e) => { g.__bxDb = undefined; throw e; });
  }
  return g.__bxDb;
}

export async function q<T = Row>(text: string, params: unknown[] = []): Promise<T[]> {
  return (await (await db()).query(text, params)) as T[];
}
export async function q1<T = Row>(text: string, params: unknown[] = []): Promise<T | null> {
  return ((await q<T>(text, params))[0] ?? null) as T | null;
}

export async function getSetting<T>(key: string): Promise<T> {
  const r = await q1("select value from system_settings where key = $1", [key]);
  const def = DEFAULT_SETTINGS[key];
  const v = r?.value;
  if (v && typeof v === "object" && !Array.isArray(v) && def && typeof def === "object") return { ...(def as object), ...v } as T;
  return (v ?? def) as T;
}
export async function setSetting(key: string, value: unknown) {
  await q("insert into system_settings (key, value, updated_at) values ($1, $2::jsonb, now()) on conflict (key) do update set value = excluded.value, updated_at = now()", [key, JSON.stringify(value)]);
}
