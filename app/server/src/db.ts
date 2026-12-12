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
 * The schema. Idempotent: it runs on every start, and later additions use
 * `if not exists` so a database from an earlier version is brought up to date.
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

-- ---- People ---------------------------------------------------------------

create table if not exists users (
  id text primary key,
  handle text not null unique,
  name text not null,
  email text,
  avatar_url text,
  created_at timestamptz not null default now()
);
create unique index if not exists users_email on users(email) where email is not null;

create table if not exists identities (
  provider text not null,
  subject text not null,
  user_id text not null references users(id),
  email text,
  created_at timestamptz not null default now(),
  primary key (provider, subject)
);

create table if not exists sessions (
  id_hash text primary key,
  user_id text not null references users(id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz
);

create table if not exists login_states (
  state_hash text primary key,
  provider text not null,
  code_verifier text not null,
  next text,
  expires_at timestamptz not null
);

alter table agents add column if not exists owner_id text references users(id);
alter table agents add column if not exists description text;
alter table agents add column if not exists public_visibility text not null default 'private';

-- ---- Organizations and teams ---------------------------------------------

create table if not exists groups (
  id text primary key,
  kind text not null check (kind in ('org', 'team')),
  handle text not null unique,
  name text not null,
  org_id text references groups(id),
  created_by text not null references users(id),
  created_at timestamptz not null default now()
);

create table if not exists invites (
  id text primary key,
  group_id text not null references groups(id),
  token_hash text not null unique,
  role text not null,
  created_by text not null references users(id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  uses integer not null default 0
);

-- ---- Relations ------------------------------------------------------------
-- Parties are stored as internal keys, kind:id (person:usr_…, agent:agt_…,
-- org:grp_…, team:grp_…), so a handle can change without touching history.

create table if not exists relations (
  id text primary key,
  kind text not null,
  from_party text not null,
  to_party text not null,
  state text not null,
  terms jsonb not null default '{}',
  note text,
  version integer not null default 1,
  proposed_by text not null,
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by text,
  suspended_by text,
  valid_until timestamptz not null
);
create index if not exists relations_from on relations(from_party, state);
create index if not exists relations_to on relations(to_party, state);

create table if not exists relation_events (
  seq bigserial primary key,
  relation_id text not null references relations(id),
  type text not null,
  -- The side that acted (a party key), and who did it (user:usr_… or agent:agt_…).
  side text,
  actor text not null,
  note text,
  at timestamptz not null default now()
);
create index if not exists relation_events_rel on relation_events(relation_id, seq);

-- ---- Tasks and messages ---------------------------------------------------

create table if not exists tasks (
  id text primary key,
  from_party text not null,
  to_party text not null,
  relation_id text references relations(id),
  via text,
  purpose text,
  state text not null,
  expect text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists tasks_from on tasks(from_party, updated_at desc);
create index if not exists tasks_to on tasks(to_party, updated_at desc);

create table if not exists messages (
  seq bigserial primary key,
  id text not null unique,
  task_id text not null references tasks(id),
  from_party text not null,
  text text not null,
  state text,
  created_at timestamptz not null default now()
);
create index if not exists messages_task on messages(task_id, seq);

create table if not exists mailbox (
  seq bigserial primary key,
  id text not null unique,
  agent_id text not null references agents(id),
  type text not null,
  ref text not null,
  created_at timestamptz not null default now(),
  delivered_at timestamptz
);
create index if not exists mailbox_agent on mailbox(agent_id, seq);
`;
