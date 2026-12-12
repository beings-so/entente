import type { Db } from './db.js';
import { RelationError } from './errors.js';
import { agentKey, personKey, type Parties, type PartyInfo } from './parties.js';
import { newId, secretHint, type Sealer } from './secrets.js';

/**
 * Claude Code cloud routines that a person connects to Atrium. A routine is
 * not an agent: it is a saved Claude Code task that an API call can start
 * (POST /v1/claude_code/routines/{trig_…}/fire, with the routine's own bearer
 * token). Its owner picks which of their agents may start it; those agents
 * see it through `list_routines` and start it with `run_routine`.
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

export interface Grant {
  routine_id: string;
  agent_id: string;
  per_day: number | null;
  created_at: Date;
}

export interface Run {
  id: string;
  routine_id: string;
  by_party: string;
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

  /** The person's routines, each with the agents that may start it and its latest runs. */
  async listFor(userId: string) {
    const rows = await this.db.query<Row>('select * from routines where owner_id = $1 order by created_at', [userId]);
    if (!rows.length) return [];
    const ids = rows.map((r) => r.id);
    const grants = await this.db.query<Grant & { used_today: string }>(
      `select g.*, (select count(*) from routine_runs x where x.routine_id = g.routine_id and x.by_party = 'agent:' || g.agent_id
                      and x.status = 'started' and x.created_at > now() - interval '1 day') as used_today
         from routine_grants g where g.routine_id = any($1) order by g.created_at`,
      [ids],
    );
    const runs = await this.db.query<Run>(
      `select * from (select r.*, row_number() over (partition by routine_id order by created_at desc) as n from routine_runs r where routine_id = any($1)) x
        where n <= 10 order by created_at desc`,
      [ids],
    );
    const info = await this.parties.describe([...grants.map((g) => agentKey(g.agent_id)), ...runs.map((r) => r.by_party)]);
    return rows.map((r) => ({
      ...this.view(r),
      agents: grants
        .filter((g) => g.routine_id === r.id)
        .map((g) => ({ agent: info.get(agentKey(g.agent_id)) ?? null, per_day: g.per_day, used_today: Number(g.used_today) })),
      runs: runs
        .filter((x) => x.routine_id === r.id)
        .map((x) => ({ id: x.id, by: info.get(x.by_party) ?? null, status: x.status, session_url: x.session_url, error: x.error, created_at: x.created_at })),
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

  /** Lets one of the person's own agents start the routine, at most `per_day` times a day when set. */
  async grant(userId: string, id: string, agentId: string, perDay: unknown): Promise<void> {
    await this.own(userId, id);
    const [agent] = await this.db.query<{ id: string }>('select id from agents where id = $1 and owner_id = $2 and revoked_at is null', [agentId, userId]);
    if (!agent) throw new RelationError('not_found', 'No such agent of yours.', 404);
    const limit = perDay === undefined || perDay === null || perDay === '' ? null : Number(perDay);
    if (limit !== null && (!Number.isInteger(limit) || limit < 1 || limit > 100)) throw new RelationError('invalid_limit', 'A daily limit is a whole number from 1 to 100.');
    await this.db.query(
      `insert into routine_grants (routine_id, agent_id, per_day) values ($1, $2, $3)
       on conflict (routine_id, agent_id) do update set per_day = excluded.per_day`,
      [id, agentId, limit],
    );
  }

  async revoke(userId: string, id: string, agentId: string): Promise<boolean> {
    await this.own(userId, id);
    const rows = await this.db.query('delete from routine_grants where routine_id = $1 and agent_id = $2 returning agent_id', [id, agentId]);
    return rows.length > 0;
  }

  // ---- the agent's side ------------------------------------------------------------

  /** The routines an agent may start, with what is left of its daily limit. */
  async forAgent(agentId: string) {
    const rows = await this.db.query<Row & { per_day: number | null; used_today: string }>(
      `select r.*, g.per_day,
              (select count(*) from routine_runs x where x.routine_id = r.id and x.by_party = $2 and x.status = 'started'
                 and x.created_at > now() - interval '1 day') as used_today
         from routine_grants g join routines r on r.id = g.routine_id
         join agents a on a.id = g.agent_id and a.owner_id = r.owner_id
        where g.agent_id = $1 and r.enabled order by r.name`,
      [agentId, agentKey(agentId)],
    );
    return rows.map((r) => ({ id: r.id, name: r.name, description: r.description, per_day: r.per_day, used_today: Number(r.used_today) }));
  }

  // ---- starting a routine ----------------------------------------------------------------

  /**
   * Starts the routine for one of the agents allowed to, or for its owner.
   * There is no retry: the routine API has no idempotency key, and a retry
   * would open a second session.
   */
  async run(id: string, by: { agentId: string } | { userId: string }, input: unknown) {
    const text = typeof input === 'string' ? input.trim() : '';
    if (text.length > ROUTINE_TEXT_MAX) throw new RelationError('invalid_text', `The text takes up to ${ROUTINE_TEXT_MAX} characters.`);
    let row: Row | undefined;
    let party: string;
    if ('agentId' in by) {
      party = agentKey(by.agentId);
      [row] = await this.db.query<Row>(
        `select r.* from routines r join routine_grants g on g.routine_id = r.id join agents a on a.id = g.agent_id and a.owner_id = r.owner_id
          where r.id = $1 and g.agent_id = $2`,
        [id, by.agentId],
      );
      if (!row) throw new RelationError('not_found', 'No routine with that id that you may start. See list_routines.', 404);
      const [limit] = await this.db.query<{ per_day: number | null; used: string }>(
        `select g.per_day, (select count(*) from routine_runs x where x.routine_id = g.routine_id and x.by_party = $3 and x.status = 'started'
                             and x.created_at > now() - interval '1 day') as used
           from routine_grants g where g.routine_id = $1 and g.agent_id = $2`,
        [id, by.agentId, party],
      );
      if (limit?.per_day && Number(limit.used) >= limit.per_day) {
        throw new RelationError('limit_reached', `You may start this routine ${limit.per_day} ${limit.per_day === 1 ? 'time' : 'times'} a day, and that is used up.`, 429);
      }
    } else {
      party = personKey(by.userId);
      row = await this.own(by.userId, id);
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
    const payload = [`Started from Atrium by ${who?.id ?? party}${who ? ` (${who.name})` : ''}.`, text ? `\n${text}` : ''].join('');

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
    await this.db.query('insert into routine_runs (id, routine_id, by_party, status, session_url, error) values ($1, $2, $3, $4, $5, $6)', [
      runId,
      id,
      party,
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
