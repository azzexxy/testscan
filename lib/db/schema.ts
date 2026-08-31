/** Applied on first use. Every statement is idempotent. */
export const SCHEMA_SQL = `
create table if not exists clients (
  id text primary key,
  region jsonb,
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  seen_at timestamptz not null default now()
);

create table if not exists alerts (
  id text primary key,
  client_id text not null,
  name text not null,
  enabled boolean not null default true,
  filters jsonb not null,
  created_at timestamptz not null default now(),
  last_scan_at timestamptz,
  last_match_at timestamptz
);
create index if not exists alerts_client_idx on alerts (client_id);
create index if not exists alerts_enabled_idx on alerts (enabled);

create table if not exists listings (
  id text primary key,
  source text not null,
  external_id text not null,
  url text not null,
  title text not null,
  description text,
  price numeric not null,
  currency text not null,
  price_usd numeric not null,
  shipping numeric,
  condition text not null default 'unknown',
  country text,
  city text,
  postal_code text,
  lat double precision,
  lon double precision,
  image_url text,
  seller text,
  posted_at timestamptz,
  seen_at timestamptz not null default now(),
  device_key text,
  device jsonb,
  deal_score double precision,
  market_median_usd numeric,
  deal_reason text
);
create index if not exists listings_device_idx on listings (device_key, condition, seen_at desc);
create index if not exists listings_seen_idx on listings (seen_at desc);

create table if not exists alert_matches (
  alert_id text not null,
  listing_id text not null,
  matched_at timestamptz not null default now(),
  notified boolean not null default false,
  primary key (alert_id, listing_id)
);
create index if not exists matches_alert_idx on alert_matches (alert_id, matched_at desc);

create table if not exists push_subscriptions (
  endpoint text primary key,
  client_id text not null,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now(),
  failures int not null default 0
);
create index if not exists push_client_idx on push_subscriptions (client_id);

create table if not exists scan_runs (
  id bigserial primary key,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  stats jsonb
);
`
