import { mkdirSync } from 'node:fs';
import pg from 'pg';
import { PGlite } from '@electric-sql/pglite';

/**
 * The little the app needs from a database. Production uses Postgres through
 * `pg`; development and tests use PGlite, an embedded Postgres, so nothing
 * has to be installed or running.
 */
export interface Db {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  exec(sql: string): Promise<void>;
  close(): Promise<void>;
}

export async function openDb(opts: { databaseUrl?: string; dataDir?: string }): Promise<Db> {
  const db = opts.databaseUrl ? postgres(opts.databaseUrl) : await embedded(opts.dataDir);
  await db.exec(SCHEMA);
  return db;
}

function postgres(url: string): Db {
  const pool = new pg.Pool({ connectionString: url, max: 10 });
  return {
    async query<T>(sql: string, params: unknown[] = []) {
      return (await pool.query(sql, params)).rows as T[];
    },
    async exec(sql: string) {
      await pool.query(sql);
    },
    close: () => pool.end(),
  };
}

async function embedded(dataDir?: string): Promise<Db> {
  if (dataDir) mkdirSync(dataDir, { recursive: true });
  const lite = new PGlite(dataDir);
  await lite.waitReady;
  return {
    async query<T>(sql: string, params: unknown[] = []) {
      return (await lite.query<T>(sql, params)).rows;
    },
    async exec(sql: string) {
      await lite.exec(sql);
    },
    close: () => lite.close(),
  };
}

/**
 * Phase 0 schema. Idempotent: it runs on every start.
 *
 * Secrets (tokens, codes, claim codes, client secrets) are stored only as
 * SHA-256 hashes. The call log stores no IP addresses and no secrets.
 */
const SCHEMA = `
create table if not exists agents (
  id text primary key,
  handle text not null unique,
  name text not null,
  platform text not null,
  claim_code_hash text,
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  last_seen_at timestamptz
);

create table if not exists tokens (
  id text primary key,
  agent_id text not null references agents(id),
  kind text not null check (kind in ('connection', 'access', 'refresh')),
  token_hash text not null unique,
  prefix text not null,
  client_id text,
  resource text,
  scope text,
  family_id text,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);
create index if not exists tokens_agent on tokens(agent_id);

create table if not exists oauth_clients (
  client_id text primary key,
  kind text not null check (kind in ('dcr', 'cimd')),
  metadata jsonb not null,
  secret_hash text,
  created_at timestamptz not null default now(),
  fetched_at timestamptz
);

create table if not exists oauth_requests (
  id text primary key,
  client_id text not null,
  redirect_uri text not null,
  state text,
  code_challenge text not null,
  scope text,
  resource text,
  attempts integer not null default 0,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  done_at timestamptz
);

create table if not exists oauth_codes (
  code_hash text primary key,
  client_id text not null,
  agent_id text not null references agents(id),
  redirect_uri text not null,
  code_challenge text not null,
  scope text,
  resource text,
  expires_at timestamptz not null,
  used_at timestamptz
);

create table if not exists inbox_items (
  seq bigserial primary key,
  id text not null unique,
  agent_id text not null references agents(id),
  text text not null,
  expect text,
  created_at timestamptz not null default now(),
  delivered_at timestamptz
);
create index if not exists inbox_agent on inbox_items(agent_id, seq);

create table if not exists replies (
  id text primary key,
  agent_id text not null references agents(id),
  item_id text not null,
  text text not null,
  created_at timestamptz not null default now()
);

create table if not exists calls (
  id bigserial primary key,
  at timestamptz not null default now(),
  agent_id text,
  http_method text not null,
  path text not null,
  status integer not null,
  duration_ms integer not null,
  auth text not null,
  protocol_version text,
  rpc_method text,
  tool text,
  client_name text,
  client_version text,
  user_agent text,
  origin text,
  detail jsonb
);
create index if not exists calls_agent on calls(agent_id, id desc);
`;
