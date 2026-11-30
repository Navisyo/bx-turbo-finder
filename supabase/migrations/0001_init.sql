-- BX Turbo Finder — esquema inicial (PostgreSQL / Supabase)
-- Idempotente: se puede ejecutar varias veces sin efectos secundarios.

create table if not exists schema_migrations (
  name text primary key,
  applied_at timestamptz not null default now()
);

create table if not exists system_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists source_registry (
  id text primary key,
  name text not null,
  domain text not null,
  kind text not null check (kind in ('portal','agregador','subastas','club','buscador','garaje','social','otro')),
  adapter text,
  status text not null check (status in ('operativa','bloqueada','pendiente','inaccesible','desactivada')),
  enabled boolean not null default false,
  access_notes text,
  priority integer not null default 50,
  discovered boolean not null default false,
  config jsonb not null default '{}'::jsonb,
  last_success_at timestamptz,
  last_failure_at timestamptz,
  consecutive_failures integer not null default 0,
  total_listings_found integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists source_registry_domain_idx on source_registry (domain);

create table if not exists search_runs (
  id uuid primary key default gen_random_uuid(),
  trigger text not null check (trigger in ('manual','cron','admin')),
  status text not null check (status in ('en_cola','en_curso','completada','fallida')),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  heartbeat_at timestamptz not null default now(),
  stats jsonb not null default '{}'::jsonb,
  report jsonb,
  cost_usd double precision not null default 0
);
create index if not exists search_runs_started_idx on search_runs (started_at desc);
-- Como máximo una búsqueda activa a la vez (evita búsquedas duplicadas por pulsaciones simultáneas).
create unique index if not exists search_runs_single_active_idx on search_runs ((1)) where status in ('en_cola','en_curso');

create table if not exists search_tasks (
  id bigserial primary key,
  run_id uuid not null references search_runs(id) on delete cascade,
  source_id text references source_registry(id),
  kind text not null check (kind in ('fuente','descubrimiento','finalizar')),
  status text not null check (status in ('pendiente','en_curso','completada','fallida')),
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz,
  error text,
  result jsonb,
  unique (run_id, kind, source_id)
);
create index if not exists search_tasks_run_idx on search_tasks (run_id, status);

create table if not exists search_queries (
  id bigserial primary key,
  source_id text not null references source_registry(id),
  url text not null,
  label text,
  last_run_id uuid,
  last_fetched_at timestamptz,
  last_status integer,
  content_hash text,
  results_count integer not null default 0,
  unchanged_count integer not null default 0,
  unique (source_id, url)
);

create table if not exists source_health (
  id bigserial primary key,
  source_id text not null references source_registry(id),
  run_id uuid references search_runs(id) on delete set null,
  checked_at timestamptz not null default now(),
  ok boolean not null,
  http_status integer,
  duration_ms integer,
  listings_found integer not null default 0,
  error text
);
create index if not exists source_health_source_idx on source_health (source_id, checked_at desc);

create table if not exists vehicles (
  id uuid primary key default gen_random_uuid(),
  classification text not null check (classification in ('confirmado','probable','pendiente','no_relevante')),
  confidence double precision not null default 0,
  reasons jsonb not null default '[]'::jsonb,
  manual_override boolean not null default false,
  title_fr text,
  title_es text,
  version text,
  year integer,
  mileage_km integer,
  fuel text,
  power_hp integer,
  transmission text,
  color text,
  price_eur integer,
  previous_price_eur integer,
  price_kind text not null default 'fijo' check (price_kind in ('fijo','salida','puja_actual','adjudicado','estimacion')),
  location text,
  postal_code text,
  department_code text,
  department text,
  region text,
  lat double precision,
  lng double precision,
  seller_type text,
  main_image text,
  availability text not null default 'disponible' check (availability in ('disponible','no_verificado','retirado')),
  published_at timestamptz,
  first_seen_at timestamptz not null default now(),
  last_verified_at timestamptz,
  primary_listing_id uuid,
  updated_at timestamptz not null default now()
);
create index if not exists vehicles_class_price_idx on vehicles (classification, price_eur);

create table if not exists listings (
  id uuid primary key default gen_random_uuid(),
  vehicle_id uuid references vehicles(id) on delete set null,
  source_id text not null references source_registry(id),
  external_id text not null,
  url text not null,
  canonical_url text not null,
  origin_domain text,
  title_fr text,
  title_es text,
  description_fr text,
  description_es text,
  translation_provider text,
  content_hash text,
  price_eur integer,
  previous_price_eur integer,
  price_kind text not null default 'fijo' check (price_kind in ('fijo','salida','puja_actual','adjudicado','estimacion')),
  published_at timestamptz,
  modified_at timestamptz,
  make text,
  model text,
  version text,
  year integer,
  mileage_km integer,
  engine text,
  power_hp integer,
  fuel text,
  transmission text,
  color text,
  condition_note text,
  suspension_note text,
  ct_note text,
  maintenance_note text,
  location text,
  postal_code text,
  department_code text,
  department text,
  region text,
  lat double precision,
  lng double precision,
  seller_type text,
  main_image text,
  image_phash text,
  classification text not null check (classification in ('confirmado','probable','pendiente','no_relevante')),
  confidence double precision not null default 0,
  reasons jsonb not null default '[]'::jsonb,
  availability text not null default 'disponible' check (availability in ('disponible','no_verificado','retirado')),
  missing_count integer not null default 0,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  last_verified_at timestamptz,
  last_run_id uuid,
  detail_fetched_at timestamptz,
  raw jsonb,
  unique (source_id, external_id)
);
create index if not exists listings_vehicle_idx on listings (vehicle_id);
create index if not exists listings_canonical_idx on listings (canonical_url);
create index if not exists listings_match_idx on listings (year, mileage_km);

create table if not exists listing_images (
  id bigserial primary key,
  listing_id uuid not null references listings(id) on delete cascade,
  url text not null,
  position integer not null default 0,
  phash text,
  unique (listing_id, url)
);

create table if not exists listing_sources (
  id bigserial primary key,
  vehicle_id uuid not null references vehicles(id) on delete cascade,
  listing_id uuid not null references listings(id) on delete cascade,
  source_id text not null references source_registry(id),
  url text not null,
  price_eur integer,
  is_primary boolean not null default false,
  unique (listing_id)
);
create index if not exists listing_sources_vehicle_idx on listing_sources (vehicle_id);

create table if not exists price_history (
  id bigserial primary key,
  listing_id uuid not null references listings(id) on delete cascade,
  vehicle_id uuid references vehicles(id) on delete set null,
  price_eur integer,
  price_kind text not null default 'fijo',
  observed_at timestamptz not null default now(),
  run_id uuid
);
create index if not exists price_history_listing_idx on price_history (listing_id, observed_at);
create index if not exists price_history_vehicle_idx on price_history (vehicle_id, observed_at);

create table if not exists translation_cache (
  hash text primary key,
  source_lang text not null default 'fr',
  target_lang text not null default 'es',
  source_text text not null,
  translated_text text not null,
  provider text not null,
  chars integer not null default 0,
  cost_usd double precision not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists duplicate_clusters (
  id bigserial primary key,
  vehicle_id uuid not null references vehicles(id) on delete cascade,
  listing_id uuid not null references listings(id) on delete cascade,
  matched_listing_id uuid references listings(id) on delete set null,
  score double precision not null,
  evidence jsonb not null default '[]'::jsonb,
  status text not null default 'auto' check (status in ('auto','confirmado','separado')),
  created_at timestamptz not null default now(),
  unique (listing_id)
);

create table if not exists favorites (
  client_id text not null,
  vehicle_id uuid not null references vehicles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (client_id, vehicle_id)
);

create table if not exists discovery_candidates (
  id bigserial primary key,
  domain text not null unique,
  url text,
  found_via text,
  status text not null default 'nuevo' check (status in ('nuevo','evaluado','integrable','descartado','integrado')),
  relevant boolean,
  robots_ok boolean,
  http_status integer,
  has_structured_data boolean,
  quality_score double precision,
  mentions integer not null default 1,
  notes text,
  first_seen_at timestamptz not null default now(),
  evaluated_at timestamptz
);

create table if not exists extraction_errors (
  id bigserial primary key,
  run_id uuid references search_runs(id) on delete set null,
  source_id text,
  url text,
  stage text not null,
  message text not null,
  created_at timestamptz not null default now()
);
create index if not exists extraction_errors_created_idx on extraction_errors (created_at desc);

create table if not exists api_usage (
  id bigserial primary key,
  run_id uuid,
  provider text not null,
  operation text not null,
  units integer not null default 0,
  cost_usd double precision not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists api_usage_created_idx on api_usage (created_at desc);

-- Seguridad: RLS activado en todas las tablas y SIN políticas para anon/authenticated.
-- Todo el acceso se realiza desde el servidor (rol propietario / service role), nunca desde el navegador.
do $$
declare t text;
begin
  for t in select unnest(array[
    'schema_migrations','system_settings','source_registry','search_runs','search_tasks','search_queries',
    'source_health','vehicles','listings','listing_images','listing_sources','price_history',
    'translation_cache','duplicate_clusters','favorites','discovery_candidates','extraction_errors','api_usage'])
  loop
    execute format('alter table %I enable row level security', t);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('revoke all on table %I from anon', t);
    end if;
    if exists (select 1 from pg_roles where rolname = 'authenticated') then
      execute format('revoke all on table %I from authenticated', t);
    end if;
  end loop;
end $$;
