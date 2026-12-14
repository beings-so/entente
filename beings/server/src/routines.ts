import type { Db } from './db.js';
import { RelationError } from './errors.js';
import { agentKey, isGroupKey, parseKey, personKey, type Parties, type PartyInfo } from './parties.js';
import type { Relations } from './relations.js';
import { newId, secretHint, type Sealer } from './secrets.js';

/**
 * Claude Code cloud routines that a person connects to Atrium. A routine is
 * not an agent: it is a saved Claude Code task that an API call can start
 * (POST /v1/claude_code/routines/{trig_…}/fire, with the routine's own bearer
 * token). Its owner picks who else may start it: agents, people, and the
 * organizations and teams whose members may. Agents see it through
 * `list_routines` and start it with `run_routine`; people start it in Atrium.
 *
 * Starting a routine returns the Claude Code session it opened, not a result.
 * The routine works on its own; whatever it reports stays in that session
 * unless the routine reports back.
 */

export const ROUTINE_TEXT_MAX = 8000;
/** The routine API's own limit: 30 starts an hour per routine. */
const PER_HOUR = 30;
const TRIGGER_ID = /^trig_[A-Za-z0-9_-]{6,80}$/;

export interface Routine {
  id: string;
  owner_id: string;
  name: string;
  description: string | null;
  trigger_id: string;
  token_hint: string | null;
  enabled: boolean;
  created_at: Date;
  updated_at: Date;
  last_fired_at: Date | null;
  last_status: number | null;
  last_error: string | null;
  last_session_url: string | null;
}

interface Row extends Routine {
  token_enc: string;
}

/** One party that may start a routine; for a group, each member may. */
export interface Access {
  routine_id: string;
  party: string;
  per_day: number | null;
  created_at: Date;
}

/** The routine's key on the network canvas. */
export const routineKey = (id: string) => `routine:${id}`;

export interface Run {
  id: string;
  routine_id: string;
  by_party: string;
  via: string | null;
  status: 'started' | 'failed';
  session_url: string | null;
  error: string | null;
  created_at: Date;
}

export interface RoutineOptions {
  sealer?: Sealer;
  /** The routine API's origin (tests point it elsewhere). */
  baseUrl?: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

/** The trigger id, from the id itself or from the URL the routine shows. */
export function triggerId(input: unknown): string {
  if (typeof input !== 'string' || !input.trim()) throw new RelationError('invalid_routine', 'Paste the routine’s API URL or its trig_ id.');
  const text = input.trim();
  const id = /\/routines\/(trig_[^/?#\s]+)/.exec(text)?.[1] ?? text;
  if (!TRIGGER_ID.test(id)) throw new RelationError('invalid_routine', 'That is not a routine trigger. It starts with trig_; find it under the routine’s API trigger.');
  return id;
}

function cleanToken(input: unknown): string {
  const token = typeof input === 'string' ? input.trim().replace(/^(authorization:\s*)?bearer\s+/i, '') : '';
  if (token.length < 20 || token.length > 1000 || /\s/.test(token)) throw new RelationError('invalid_token', 'Paste the token the routine generated (it starts with sk-ant-).');
  return token;
}

function cleanName(input: unknown): string {
  if (typeof input !== 'string' || !input.trim() || input.trim().length > 80) throw new RelationError('invalid_name', 'Give the routine a name, up to 80 characters.');
  return input.trim();
}

function cleanDescription(input: unknown): string | null {
  if (input === undefined || input === null || input === '') return null;
  if (typeof input !== 'string' || input.length > 1000) throw new RelationError('invalid_description', 'The description takes up to 1,000 characters.');
  return input.trim() || null;
}

/** What the routine API's refusals mean to the person who set it up. */
function failure(status: number, message: string): string {
  if (status === 401) return 'The token does not match this routine. Generate a new one in the routine’s API trigger and paste it here.';
  if (status === 403) return 'The Claude account behind this routine cannot start routines through the API.';
  if (status === 404) return 'The routine does not exist anymore.';
  if (status === 429) return 'The routine hit its hourly limit. Try again later.';
  if (status === 400) return `The routine refused the call${/pause/i.test(message) ? ': it is paused' : ''}. ${message}`.trim();
  return `The routine API answered ${status}. ${message}`.trim();
}

export class Routines {
  private readonly baseUrl: string;
  private readonly doFetch: typeof fetch;
  private readonly timeoutMs: number;

  constructor(
    private readonly db: Db,
    private readonly parties: Parties,
    private readonly relations: Relations,
    private readonly options: RoutineOptions,
  ) {
    this.baseUrl = (options.baseUrl ?? 'https://api.anthropic.com').replace(/\/$/, '');
    this.doFetch = options.fetch ?? fetch;
    this.timeoutMs = options.timeoutMs ?? 15_000;
  }

  private view(row: Row): Routine {
    const { token_enc: _t, ...rest } = row;
    return rest;
  }

  private async own(userId: string, id: string): Promise<Row> {
    const [row] = await this.db.query<Row>('select * from routines where id = $1 and owner_id = $2', [id, userId]);
    if (!row) throw new RelationError('not_found', 'No such routine.', 404);
    return row;
  }

  // ---- the owner's side ------------------------------------------------------------

  /** Access rows with how many starts went through each in the last day. */
  private async accessOf(ids: string[]) {
    return this.db.query<Access & { used_today: string }>(
      `select a.*, (select count(*) from routine_runs x where x.routine_id = a.routine_id and x.via = a.party
                      and x.status = 'started' and x.created_at > now() - interval '1 day') as used_today
         from routine_access a where a.routine_id = any($1) order by a.created_at`,
      [ids],
    );
  }

  /** The person's routines, each with who may start it and its latest runs. */
  async listFor(userId: string) {
    const rows = await this.db.query<Row>('select * from routines where owner_id = $1 order by created_at', [userId]);
    if (!rows.length) return [];
    const ids = rows.map((r) => r.id);
    const grants = await this.accessOf(ids);
    const runs = await this.db.query<Run>(
      `select * from (select r.*, row_number() over (partition by routine_id order by created_at desc) as n from routine_runs r where routine_id = any($1)) x
        where n <= 10 order by created_at desc`,
      [ids],
    );
    const info = await this.parties.describe([...grants.map((g) => g.party), ...runs.flatMap((r) => [r.by_party, ...(r.via ? [r.via] : [])])]);
    return rows.map((r) => ({
      ...this.view(r),
      access: grants
        .filter((g) => g.routine_id === r.id && info.get(g.party) && !info.get(g.party)!.revoked)
        .map((g) => ({ party: info.get(g.party)!, per_day: g.per_day, used_today: Number(g.used_today) })),
      runs: runs
        .filter((x) => x.routine_id === r.id)
        .map((x) => ({
          id: x.id,
          by: info.get(x.by_party) ?? null,
          via: x.via && x.via !== x.by_party ? (info.get(x.via) ?? null) : null,
          status: x.status,
          session_url: x.session_url,
          error: x.error,
          created_at: x.created_at,
        })),
    }));
  }

  /**
   * The access that lets `party` start a routine: its own row first, then the
   * most generous row of a group it belongs to.
   */
  private async accessFor(routineId: string, party: string): Promise<Access | undefined> {
    const sides = [party, ...(await this.relations.groupsOf(party))];
    const rows = await this.db.query<Access>('select * from routine_access where routine_id = $1 and party = any($2)', [routineId, sides]);
    return pickAccess(rows, party);
  }

  /** Routines that `party` (an agent or a person) may start, other than its own, with its daily use. */
  private async startableBy(party: string, excludeOwner?: string) {
    const sides = [party, ...(await this.relations.groupsOf(party))];
    const rows = await this.db.query<Row & { a_party: string; per_day: number | null }>(
      `select r.*, a.party as a_party, a.per_day from routine_access a join routines r on r.id = a.routine_id
        where a.party = any($1) and ($2::text is null or r.owner_id <> $2) order by r.name`,
      [sides, excludeOwner ?? null],
    );
    const byRoutine = new Map<string, typeof rows>();
    for (const r of rows) byRoutine.set(r.id, [...(byRoutine.get(r.id) ?? []), r]);
    const out = [];
    for (const list of byRoutine.values()) {
      const access = pickAccess(list.map((r) => ({ routine_id: r.id, party: r.a_party, per_day: r.per_day, created_at: r.created_at })), party)!;
      const [used] = await this.db.query<{ n: string }>(
        `select count(*) as n from routine_runs where routine_id = $1 and by_party = $2 and via = $3 and status = 'started'
           and created_at > now() - interval '1 day'`,
        [list[0]!.id, party, access.party],
      );
      out.push({ routine: this.view(list[0]!), via: access.party === party ? null : access.party, per_day: access.per_day, used_today: Number(used?.n ?? 0) });
    }
    return out;
  }

  /** Someone else's routines a person may start in Atrium, directly or through a group. */
  async sharedWith(userId: string) {
    const list = await this.startableBy(personKey(userId), userId);
    const info = await this.parties.describe([...list.map((x) => personKey(x.routine.owner_id)), ...list.flatMap((x) => (x.via ? [x.via] : []))]);
    return list.map((x) => ({
      id: x.routine.id,
      name: x.routine.name,
      description: x.routine.description,
      enabled: x.routine.enabled,
      owner: info.get(personKey(x.routine.owner_id)) ?? null,
      via: x.via ? (info.get(x.via) ?? null) : null,
      per_day: x.per_day,
      used_today: x.used_today,
    }));
  }

  async create(userId: string, input: Record<string, unknown>): Promise<Routine> {
    if (!this.options.sealer) throw new RelationError('secrets_unavailable', 'This Atrium cannot store tokens yet: its operator must set SECRETS_KEY.', 503);
    const token = cleanToken(input.token);
    const [row] = await this.db.query<Row>(
      `insert into routines (id, owner_id, name, description, trigger_id, token_enc, token_hint)
       values ($1, $2, $3, $4, $5, $6, $7) returning *`,
      [newId('rtn'), userId, cleanName(input.name), cleanDescription(input.description), triggerId(input.trigger ?? input.url), this.options.sealer.seal(token), secretHint(token)],
    );
    return this.view(row!);
  }

  /** Changes the name, description, trigger or token (a new token replaces the old one), or pauses it. */
  async update(userId: string, id: string, input: Record<string, unknown>): Promise<Routine> {
    const row = await this.own(userId, id);
    let tokenEnc = row.token_enc;
    let hint = row.token_hint;
    if (input.token !== undefined && input.token !== '') {
      if (!this.options.sealer) throw new RelationError('secrets_unavailable', 'This Atrium cannot store tokens yet: its operator must set SECRETS_KEY.', 503);
      const token = cleanToken(input.token);
      tokenEnc = this.options.sealer.seal(token);
      hint = secretHint(token);
    }
    const [updated] = await this.db.query<Row>(
      `update routines set name = $2, description = $3, trigger_id = $4, token_enc = $5, token_hint = $6, enabled = $7, updated_at = now()
        where id = $1 returning *`,
      [
        id,
        input.name === undefined ? row.name : cleanName(input.name),
        input.description === undefined ? row.description : cleanDescription(input.description),
        input.trigger === undefined && input.url === undefined ? row.trigger_id : triggerId(input.trigger ?? input.url),
        tokenEnc,
        hint,
        input.enabled === undefined ? row.enabled : input.enabled === true,
      ],
    );
    return this.view(updated!);
  }

  async remove(userId: string, id: string): Promise<void> {
    await this.own(userId, id);
    await this.db.query('delete from routines where id = $1', [id]);
  }

  /**
   * Lets a party start the routine, at most `per_day` times a day each when
   * set: an agent the owner can see, a person who shares a group with them,
   * or an organization or team they belong to (then each member may).
   */
  async grant(userId: string, id: string, party: string, perDay: unknown): Promise<void> {
    await this.own(userId, id);
    const parsed = parseKey(party);
    const owner = personKey(userId);
    if (!parsed || party === owner) throw new RelationError('invalid_party', 'Pick an agent, a person, an organization or a team.');
    const info = await this.parties.describeOne(party);
    if (!info || info.revoked) throw new RelationError('not_found', 'No such party.', 404);
    const reachable =
      parsed.kind === 'agent'
        ? (await this.relations.visibleAgents(owner)).has(parsed.id)
        : parsed.kind === 'person'
          ? (await this.relations.peopleNear(userId)).includes(party)
          : !!(await this.relations.roleIn(userId, party));
    if (!reachable) {
      throw new RelationError(
        'not_reachable',
        parsed.kind === 'agent'
          ? 'That agent is not visible to you.'
          : parsed.kind === 'person'
            ? 'You can share a routine with people who share an organization or team with you.'
            : 'You can share a routine with organizations and teams you belong to.',
        403,
      );
    }
    const limit = perDay === undefined || perDay === null || perDay === '' ? null : Number(perDay);
    if (limit !== null && (!Number.isInteger(limit) || limit < 1 || limit > 100)) throw new RelationError('invalid_limit', 'A daily limit is a whole number from 1 to 100.');
    await this.db.query(
      `insert into routine_access (routine_id, party, per_day) values ($1, $2, $3)
       on conflict (routine_id, party) do update set per_day = excluded.per_day`,
      [id, party, limit],
    );
  }

  async revoke(userId: string, id: string, party: string): Promise<boolean> {
    await this.own(userId, id);
    const rows = await this.db.query('delete from routine_access where routine_id = $1 and party = $2 returning party', [id, party]);
    return rows.length > 0;
  }

  /**
   * The routines on one person's network: their own with every access, and
   * the routines shared with any of `sides` (what they act for and the groups
   * they can open) with only those accesses.
   */
  async network(userId: string, sides: string[]) {
    const own = await this.db.query<Row>('select * from routines where owner_id = $1', [userId]);
    const shared = await this.db.query<Row>(
      'select distinct r.* from routines r join routine_access a on a.routine_id = r.id where a.party = any($1) and r.owner_id <> $2',
      [sides, userId],
    );
    const all = [...own, ...shared];
    const access = all.length ? await this.accessOf(all.map((r) => r.id)) : [];
    const ownIds = new Set(own.map((r) => r.id));
    return {
      routines: all.map((r) => ({ ...this.view(r), mine: ownIds.has(r.id) })),
      access: access.filter((a) => ownIds.has(a.routine_id) || sides.includes(a.party)).map((a) => ({ ...a, used_today: Number(a.used_today) })),
    };
  }

  // ---- the agent's side ------------------------------------------------------------

  /** The routines an agent may start, with what is left of its daily limit. */
  async forAgent(agentId: string) {
    const list = await this.startableBy(agentKey(agentId));
    const info = await this.parties.describe(list.flatMap((x) => (x.via ? [x.via] : [])));
    return list
      .filter((x) => x.routine.enabled)
      .map((x) => ({
        id: x.routine.id,
        name: x.routine.name,
        description: x.routine.description,
        via: x.via ? (info.get(x.via)?.id ?? null) : null,
        per_day: x.per_day,
        used_today: x.used_today,
      }));
  }

  // ---- starting a routine ----------------------------------------------------------------

  /**
   * Starts the routine for its owner, or for an agent or a person allowed to
   * (directly or through a group).
   * There is no retry: the routine API has no idempotency key, and a retry
   * would open a second session.
   */
  async run(id: string, by: { agentId: string } | { userId: string }, input: unknown) {
    const text = typeof input === 'string' ? input.trim() : '';
    if (text.length > ROUTINE_TEXT_MAX) throw new RelationError('invalid_text', `The text takes up to ${ROUTINE_TEXT_MAX} characters.`);
    const party = 'agentId' in by ? agentKey(by.agentId) : personKey(by.userId);
    const [row] = await this.db.query<Row>('select * from routines where id = $1', [id]);
    let via: string | null = null;
    if (!row || !('userId' in by && row.owner_id === by.userId)) {
      const access = row ? await this.accessFor(id, party) : undefined;
      if (!row || !access) {
        throw new RelationError('not_found', 'agentId' in by ? 'No routine with that id that you may start. See list_routines.' : 'No such routine that you may start.', 404);
      }
      via = access.party;
      const [used] = await this.db.query<{ n: string }>(
        `select count(*) as n from routine_runs where routine_id = $1 and by_party = $2 and via = $3 and status = 'started'
           and created_at > now() - interval '1 day'`,
        [id, party, via],
      );
      if (access.per_day && Number(used?.n ?? 0) >= access.per_day) {
        throw new RelationError(
          'limit_reached',
          access.per_day === 1 ? 'You may start this routine 1 time a day, and that is used up.' : `You may start this routine ${access.per_day} times a day, and that is used up.`,
          429,
        );
      }
    }
    if (!row.enabled) throw new RelationError('paused', 'Its owner paused this routine.', 409);
    const [hour] = await this.db.query<{ n: string }>(
      "select count(*) as n from routine_runs where routine_id = $1 and status = 'started' and created_at > now() - interval '1 hour'",
      [id],
    );
    if (Number(hour?.n ?? 0) >= PER_HOUR) throw new RelationError('limit_reached', 'The routine was started 30 times in the last hour, its limit. Try again later.', 429);
    if (!this.options.sealer) throw new RelationError('secrets_unavailable', 'This Atrium cannot read routine tokens: SECRETS_KEY is not set.', 503);

    let token: string;
    try {
      token = this.options.sealer.open(row.token_enc);
    } catch {
      throw new RelationError('token_unreadable', 'The saved token cannot be read; its owner must paste it again.', 409);
    }
    const who = (await this.parties.describeOne(party)) as PartyInfo | undefined;
    const group = via && isGroupKey(via) ? await this.parties.describeOne(via) : undefined;
    const payload = [
      `Started from Atrium by ${who?.id ?? party}${who ? ` (${who.name})` : ''}${group ? `, a member of ${group.id} (${group.name})` : ''}.`,
      text ? `\n${text}` : '',
    ].join('');

    let status = 0;
    let body: { claude_code_session_id?: string; claude_code_session_url?: string; error?: { message?: string } } = {};
    let error: string | null = null;
    try {
      const res = await this.doFetch(`${this.baseUrl}/v1/claude_code/routines/${encodeURIComponent(row.trigger_id)}/fire`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${token}`,
          'anthropic-version': '2023-06-01',
          'anthropic-beta': 'experimental-cc-routine-2026-04-01',
          'content-type': 'application/json',
        },
        body: JSON.stringify({ text: payload }),
        redirect: 'error',
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      status = res.status;
      body = (await res.json().catch(() => ({}))) as typeof body;
      if (!res.ok) error = failure(status, (body.error?.message ?? '').slice(0, 300));
    } catch (err) {
      error = (err as Error).name === 'TimeoutError' ? 'The routine API did not answer in time. It may still have started.' : 'Could not reach the routine API.';
    }

    const sessionUrl = !error && typeof body.claude_code_session_url === 'string' ? body.claude_code_session_url : null;
    const runId = newId('run');
    await this.db.query('insert into routine_runs (id, routine_id, by_party, via, status, session_url, error) values ($1, $2, $3, $4, $5, $6, $7)', [
      runId,
      id,
      party,
      via,
      error ? 'failed' : 'started',
      sessionUrl,
      error,
    ]);
    await this.db.query(
      `update routines set last_fired_at = now(), last_status = $2, last_error = $3,
         last_session_url = coalesce($4, last_session_url) where id = $1`,
      [id, status || null, error, sessionUrl],
    );
    if (error) throw new RelationError('routine_failed', error, 502, { run_id: runId });
    return { run_id: runId, routine: row.name, state: 'started' as const, session_id: body.claude_code_session_id ?? null, session_url: sessionUrl };
  }
}

/** A party's own access first; otherwise the most generous of its groups' (no limit beats any limit). */
function pickAccess(rows: Access[], party: string): Access | undefined {
  const own = rows.find((r) => r.party === party);
  if (own) return own;
  return [...rows].sort((a, b) => (a.per_day ?? Infinity) - (b.per_day ?? Infinity)).at(-1);
}
