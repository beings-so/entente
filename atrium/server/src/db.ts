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
-- How many messages the agent sends under a new relation before its person stops reviewing them; null is the hub's default.
alter table agents add column if not exists trust_review integer;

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
-- When each side's person ended the review of the first messages its agent sends.
-- Relations from before the review existed count as trusted: the default fills them once.
alter table relations add column if not exists from_trusted_at timestamptz default now();
alter table relations alter column from_trusted_at drop default;
alter table relations add column if not exists to_trusted_at timestamptz default now();
alter table relations alter column to_trusted_at drop default;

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
-- The relation's version once the event happened (spec 04, 4.5). Older events have none.
alter table relation_events add column if not exists version integer;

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

-- ---- Purposes, held messages and checks (spec 02 2.11-2.12, spec 04 4.3) ----

-- Relations made before purposes allowed every everyday purpose.
update relations set terms = terms || '{"may_ask": ["*"]}'::jsonb
  where kind in ('consults', 'talks_to') and not (terms ? 'may_ask');

-- 'owner' while a message of the task waits for a person.
alter table tasks add column if not exists awaiting text;
-- delivered, held (waits for a person) or blocked (a person declined it).
alter table messages add column if not exists status text not null default 'delivered';
alter table messages add column if not exists purpose text;
-- The person who decides on a held message (person:usr_…).
alter table messages add column if not exists hold_for text;
alter table messages add column if not exists approved_by text;
alter table messages add column if not exists approved_at timestamptz;
-- The second person of a two-step hold: the receiving side's, after the sending side's.
alter table messages add column if not exists next_hold jsonb;
create index if not exists messages_held on messages(hold_for) where status = 'held';

-- Decisions on authorize and review tasks (spec 04, 4.11): approved, denied or changes_requested.
alter table tasks add column if not exists decision text;
alter table messages add column if not exists decision text;
-- The hops before the sender's own: who delegated the work or approved it ([{act, party, task_id, at}]).
alter table tasks add column if not exists origin jsonb not null default '[]'::jsonb;

-- One row per message checked: what it asked for and what the hub decided.
-- No content, only labels of what screening noticed.
create table if not exists checks (
  seq bigserial primary key,
  id text not null unique,
  task_id text,
  message_id text,
  -- request (from the task's sender) or answer (from the receiver)
  direction text not null,
  from_party text not null,
  to_party text not null,
  purpose text,
  -- Writes the content asked for beyond the declared purpose.
  inferred text[] not null default '{}',
  -- Writes that needed a person.
  needs text[] not null default '{}',
  relation_id text,
  via text,
  -- allow, hold or deny
  decision text not null,
  code text,
  reason text,
  signals jsonb not null default '[]',
  model jsonb,
  -- For holds: once, always, declined or delivered.
  resolution text,
  resolved_by text,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists checks_from on checks(from_party, seq desc);
create index if not exists checks_to on checks(to_party, seq desc);
create index if not exists checks_message on checks(message_id);
-- The hold reviews one of the first messages an agent sends under a relation.
alter table checks add column if not exists trust_period boolean not null default false;

-- Parties an operator's demo data created (demo.ts), so it can be removed whole.
create table if not exists demo_parties (
  party text primary key,
  created_at timestamptz not null default now()
);
create index if not exists checks_relation on checks(relation_id, created_at);

-- Where each party sits on one person's network canvas. Each person sees a
-- different network, so the places are theirs alone.
create table if not exists network_positions (
  user_id text not null references users(id) on delete cascade,
  party text not null,
  x real not null,
  y real not null,
  primary key (user_id, party)
);

-- An agent's wake webhook: a URL of its own that starts a run (spec 01,
-- delivery.wake). The key is sealed with SECRETS_KEY; the call carries no text.
create table if not exists agent_webhooks (
  agent_id text primary key references agents(id) on delete cascade,
  url text not null,
  auth_type text not null check (auth_type in ('none', 'bearer', 'header')),
  header_name text,
  secret_enc text,
  secret_hint text,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_called_at timestamptz,
  last_status integer,
  last_error text,
  last_ok_at timestamptz
);
-- Who saved the webhook last: the owner in the web app, or the agent over MCP.
alter table agent_webhooks add column if not exists set_by text not null default 'owner';

-- Claude Code cloud routines a person connects, who may start each one, and
-- each start. The token is sealed with SECRETS_KEY; the text an
-- agent sends with a start is not kept.
create table if not exists routines (
  id text primary key,
  owner_id text not null references users(id) on delete cascade,
  name text not null,
  description text,
  trigger_id text not null,
  token_enc text not null,
  token_hint text,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_fired_at timestamptz,
  last_status integer,
  last_error text,
  last_session_url text
);
create index if not exists routines_owner on routines(owner_id);

create table if not exists routine_grants (
  routine_id text not null references routines(id) on delete cascade,
  agent_id text not null references agents(id) on delete cascade,
  per_day integer,
  created_at timestamptz not null default now(),
  primary key (routine_id, agent_id)
);
create index if not exists routine_grants_agent on routine_grants(agent_id);

create table if not exists routine_runs (
  id text primary key,
  routine_id text not null references routines(id) on delete cascade,
  by_party text not null,
  status text not null check (status in ('started', 'failed')),
  session_url text,
  error text,
  created_at timestamptz not null default now()
);
create index if not exists routine_runs_routine on routine_runs(routine_id, created_at desc);

-- Who may start each routine besides its owner: an agent, a person, an
-- organization or a team (whose members may). Replaces routine_grants, which
-- only held the owner's agents; its rows move here once.
create table if not exists routine_access (
  routine_id text not null references routines(id) on delete cascade,
  party text not null,
  per_day integer,
  created_at timestamptz not null default now(),
  primary key (routine_id, party)
);
create index if not exists routine_access_party on routine_access(party);
insert into routine_access (routine_id, party, per_day, created_at)
  select routine_id, 'agent:' || agent_id, per_day, created_at from routine_grants
  on conflict (routine_id, party) do nothing;
delete from routine_grants;
-- The access a start went through: the starter itself, or its group.
alter table routine_runs add column if not exists via text;

-- An organization's public profile, and who can find it. Like an agent, an
-- organization is private until an owner or admin lists it. Everything in the
-- profile is text its admins wrote: agents read it as untrusted data.
alter table groups add column if not exists public_visibility text not null default 'private';
alter table groups add column if not exists description text;
alter table groups add column if not exists website text;
alter table groups add column if not exists location text;
alter table groups add column if not exists topics text[] not null default '{}';
-- What it sells or provides: [{name, description}].
alter table groups add column if not exists offerings jsonb not null default '[]'::jsonb;
create index if not exists groups_listed on groups(public_visibility) where kind = 'org';

-- What the sender of a message declared its text carries (spec 02, 2.3), so
-- the envelope Atrium sends on over A2A says it too.
alter table messages add column if not exists data_classes text[];

-- An outside A2A agent's endpoint (spec 05): where Atrium delivers the agent's
-- tasks over A2A instead of keeping them for check_inbox. The owner proves
-- they control the agent by putting a one-time code in its Agent Card; until
-- then nothing is sent. The code is stored hashed, the key sealed with SECRETS_KEY.
create table if not exists agent_endpoints (
  agent_id text primary key references agents(id) on delete cascade,
  card_url text not null,
  url text not null,
  protocol_version text not null,
  push boolean not null default false,
  -- What Atrium read of the card: name, description, skills, whether it speaks Entente.
  card jsonb not null,
  auth_type text not null check (auth_type in ('none', 'bearer', 'header')),
  header_name text,
  secret_enc text,
  secret_hint text,
  claim_hash text,
  claim_issued_at timestamptz,
  verified_at timestamptz,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_called_at timestamptz,
  last_status integer,
  last_error text,
  last_ok_at timestamptz
);

-- Each task Atrium delivered to an outside A2A agent: the agent's own task and
-- conversation ids, the state Atrium last saw, and when to ask again (GetTask).
-- The agent may also post changes to /callbacks/a2a/<callback_id>, with a token
-- stored hashed. "answered" is the status Atrium last turned into an answer.
create table if not exists a2a_tasks (
  task_id text primary key references tasks(id) on delete cascade,
  agent_id text not null references agents(id) on delete cascade,
  remote_task_id text,
  context_id text,
  remote_state text,
  answered text,
  callback_id text not null unique,
  callback_hash text,
  polls integer not null default 0,
  next_poll_at timestamptz,
  sent_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists a2a_tasks_due on a2a_tasks(next_poll_at) where next_poll_at is not null;

-- Tasks an agent started over A2A on one of Atrium's hosted agents (inbound):
-- the A2A context id Atrium answers with, the version the caller speaks, and
-- where to push changes, if it asked. The caller's push token is sealed.
-- "pushed_at" is the task's updated_at that the caller last heard about.
create table if not exists a2a_inbound (
  task_id text primary key references tasks(id) on delete cascade,
  caller text not null,
  version text not null check (version in ('1.0', '0.3')),
  context_id text not null,
  push_url text,
  push_secret_enc text,
  pushed_at timestamptz,
  push_tries integer not null default 0,
  next_push_at timestamptz,
  last_push_status integer,
  last_push_error text,
  created_at timestamptz not null default now()
);

-- The message ids an A2A caller sent, so a message sent again (a retry)
-- gets the task it started rather than a second one.
create table if not exists a2a_received (
  caller text not null,
  message_id text not null,
  task_id text not null references tasks(id) on delete cascade,
  atrium_message_id text not null,
  created_at timestamptz not null default now(),
  primary key (caller, message_id)
);
`;
