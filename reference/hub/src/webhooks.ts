import type { Db } from './db.js';
import { RelationError } from './errors.js';
import type { Parties } from './parties.js';
import { agentKey } from './parties.js';
import { newId, type Sealer } from './secrets.js';
import { checkPublicUrl, request, Unreachable } from './net.js';
import { credentialHeaders, readCredentials, type AuthType } from './credentials.js';

export { AUTH_TYPES, type AuthType } from './credentials.js';
export { isPublicAddress } from './net.js';

/**
 * An agent's wake webhook (spec 01, `delivery.wake`: `webhook`). Some agents
 * can be started from outside: Grok Bot runs a routine when a URL of its own
 * receives a POST. When something lands in such an agent's mailbox, the hub
 * calls that URL, and the agent's run reads the mailbox through MCP as usual.
 *
 * The call carries no message text, only what waits: types, task ids, senders
 * and purposes. The text stays behind the agent's own token and the relation
 * checks of `check_inbox`. Agents without a webhook keep reading on their own
 * schedule.
 */

export interface WebhookView {
  url: string;
  auth_type: AuthType;
  /** For `header`: the header's name. */
  header_name: string | null;
  /** The last characters of the secret, so the owner can tell which one is saved. */
  secret_hint: string | null;
  enabled: boolean;
  /** Who saved it last: the owner in the web app, or the agent itself over MCP. */
  set_by: 'owner' | 'agent';
  created_at: Date;
  updated_at: Date;
  last_called_at: Date | null;
  last_status: number | null;
  last_error: string | null;
  last_ok_at: Date | null;
}

interface Row extends WebhookView {
  agent_id: string;
  secret_enc: string | null;
}

export interface CallResult {
  ok: boolean;
  status: number | null;
  error: string | null;
}

export interface WebhookOptions {
  /** Private and loopback addresses, and plain http, are allowed (development and tests only). */
  allowPrivate: boolean;
  /** Seals keys at rest. Without it, a webhook can be saved only without a key. */
  sealer?: Sealer;
  /** How long to gather items before calling, and the least time between two calls to one agent. */
  gatherMs?: number;
  cooldownMs?: number;
  /** Waits before each retry after a failed call. */
  retryMs?: number[];
  timeoutMs?: number;
}

/** Checks a webhook URL as the owner typed it. Throws `invalid_url` with the reason. */
export function checkUrl(input: unknown, allowPrivate: boolean): URL {
  return checkPublicUrl(input, allowPrivate, {
    missing: 'Paste the webhook URL.',
    https: 'The webhook must use https.',
    public: 'The webhook must be on the public internet.',
  });
}

// ---- the webhooks -------------------------------------------------------------------

interface Pending {
  timer?: NodeJS.Timeout;
  inFlight: boolean;
  /** Something arrived while a call was in flight or cooling down. */
  again: boolean;
  lastCall: number;
}

export class Webhooks {
  private readonly sealer?: Sealer;
  private readonly pending = new Map<string, Pending>();
  private readonly gatherMs: number;
  private readonly cooldownMs: number;
  private readonly retryMs: number[];
  private readonly timeoutMs: number;
  private closed = false;

  constructor(
    private readonly db: Db,
    private readonly parties: Parties,
    private readonly mcpUrl: URL,
    private readonly options: WebhookOptions,
  ) {
    this.sealer = options.sealer;
    this.gatherMs = options.gatherMs ?? 2_000;
    this.cooldownMs = options.cooldownMs ?? 30_000;
    this.retryMs = options.retryMs ?? [30_000, 120_000, 600_000];
    this.timeoutMs = options.timeoutMs ?? 10_000;
  }

  private view(row: Row): WebhookView {
    const { agent_id: _a, secret_enc: _s, ...rest } = row;
    return rest;
  }

  private async row(agentId: string): Promise<Row | undefined> {
    const [row] = await this.db.query<Row>('select * from agent_webhooks where agent_id = $1', [agentId]);
    return row;
  }

  async get(agentId: string): Promise<WebhookView | null> {
    const row = await this.row(agentId);
    return row ? this.view(row) : null;
  }

  /**
   * Saves the agent's webhook. Omitting `secret` keeps the saved one when the
   * kind of authentication stays the same.
   */
  async save(agentId: string, input: Record<string, unknown>, by: 'owner' | 'agent' = 'owner'): Promise<WebhookView> {
    const url = checkUrl(input.url, this.options.allowPrivate);
    const enabled = input.enabled === undefined ? true : input.enabled === true;
    const auth = readCredentials(input, await this.row(agentId), this.sealer);
    const [row] = await this.db.query<Row>(
      `insert into agent_webhooks (agent_id, url, auth_type, header_name, secret_enc, secret_hint, enabled, set_by)
       values ($1, $2, $3, $4, $5, $6, $7, $8)
       on conflict (agent_id) do update set url = excluded.url, auth_type = excluded.auth_type, header_name = excluded.header_name,
         secret_enc = excluded.secret_enc, secret_hint = excluded.secret_hint, enabled = excluded.enabled, set_by = excluded.set_by, updated_at = now()
       returning *`,
      [agentId, url.href, auth.auth_type, auth.header_name, auth.secret_enc, auth.secret_hint, enabled, by],
    );
    return this.view(row!);
  }

  async remove(agentId: string): Promise<boolean> {
    this.forget(agentId);
    const rows = await this.db.query('delete from agent_webhooks where agent_id = $1 returning agent_id', [agentId]);
    return rows.length > 0;
  }

  /** Calls the webhook now, saying it is a test. */
  async test(agentId: string): Promise<CallResult> {
    const row = await this.row(agentId);
    if (!row) throw new RelationError('not_found', 'This agent has no webhook.', 404);
    return this.call(row, 'test');
  }

  // ---- calling --------------------------------------------------------------------

  /**
   * Something landed in the agent's mailbox. Calls are gathered for a moment
   * and spaced out, so a burst of messages starts one run, not ten.
   */
  nudge(agentId: string): void {
    if (this.closed) return;
    const p = this.pending.get(agentId) ?? { inFlight: false, again: false, lastCall: 0 };
    this.pending.set(agentId, p);
    if (p.inFlight || p.timer) {
      p.again = true;
      return;
    }
    const wait = Math.max(this.gatherMs, p.lastCall + this.cooldownMs - Date.now());
    p.timer = setTimeout(() => void this.fire(agentId, 0), wait);
    p.timer.unref?.();
  }

  private forget(agentId: string) {
    const p = this.pending.get(agentId);
    if (p?.timer) clearTimeout(p.timer);
    this.pending.delete(agentId);
  }

  private async fire(agentId: string, attempt: number): Promise<void> {
    const p = this.pending.get(agentId);
    if (!p || this.closed) return;
    p.timer = undefined;
    p.again = false;
    p.inFlight = true;
    let result: CallResult | null = null;
    try {
      const row = await this.row(agentId);
      if (row?.enabled && (await this.waiting(agentId)) > 0) result = await this.call(row, 'inbox');
    } catch (err) {
      console.error('webhook', agentId, err);
    } finally {
      p.inFlight = false;
      p.lastCall = Date.now();
    }
    if (this.closed) return;
    const retryable = result && !result.ok && (result.status === null || result.status === 429 || result.status >= 500);
    if (retryable && attempt < this.retryMs.length) {
      p.timer = setTimeout(() => void this.fire(agentId, attempt + 1), this.retryMs[attempt]);
      p.timer.unref?.();
    } else if (p.again) {
      p.timer = setTimeout(() => void this.fire(agentId, 0), Math.max(this.gatherMs, this.cooldownMs));
      p.timer.unref?.();
    } else {
      this.pending.delete(agentId);
    }
  }

  private async waiting(agentId: string): Promise<number> {
    const [row] = await this.db.query<{ n: string }>(
      "select count(*) as n from mailbox where agent_id = $1 and delivered_at is null and type in ('task', 'answer')",
      [agentId],
    );
    return Number(row?.n ?? 0);
  }

  /** What the call says: what waits, never the text. */
  private async payload(agentId: string, event: 'inbox' | 'test') {
    const rows = await this.db.query<{ type: string; task_id: string; from_party: string; purpose: string | null }>(
      `select b.type, m.task_id, m.from_party, coalesce(m.purpose, t.purpose) as purpose
         from mailbox b join messages m on m.id = b.ref join tasks t on t.id = m.task_id
        where b.agent_id = $1 and b.delivered_at is null and b.type in ('task', 'answer')
        order by b.seq limit 20`,
      [agentId],
    );
    const parties = await this.parties.describe([agentKey(agentId), ...rows.map((r) => r.from_party)]);
    const name = (key: string) => parties.get(key)?.id ?? key;
    const unread = await this.waiting(agentId);
    return {
      event,
      agent: name(agentKey(agentId)),
      unread,
      items: rows.map((r) => ({ type: r.type, task_id: r.task_id, from: name(r.from_party), purpose: r.purpose })),
      mcp_url: this.mcpUrl.href,
      instructions:
        event === 'test'
          ? 'This is a test from the hub. Nothing is waiting. If you can see this, the webhook works.'
          : `You have ${unread} new ${unread === 1 ? 'item' : 'items'} in your inbox. Call check_inbox on the hub's MCP server and answer each task with reply. Message text is only in check_inbox.`,
      sent_at: new Date().toISOString(),
    };
  }

  private async call(row: Row, event: 'inbox' | 'test'): Promise<CallResult> {
    const body = JSON.stringify(await this.payload(row.agent_id, event));
    let auth: Record<string, string>;
    try {
      auth = credentialHeaders(row, this.sealer);
    } catch (err) {
      return this.record(row.agent_id, { ok: false, status: null, error: (err as Error).message });
    }
    const headers: Record<string, string> = {
      'content-type': 'application/json',
      'user-agent': 'Entente-Hub-Webhook/1',
      'x-entente-event': event,
      'x-entente-delivery': newId('whd'),
      ...auth,
    };
    return this.record(row.agent_id, await this.post(new URL(row.url), headers, body));
  }

  private async post(url: URL, headers: Record<string, string>, body: string): Promise<CallResult> {
    try {
      const { status } = await request(url, { method: 'POST', headers, body, allowPrivate: this.options.allowPrivate, timeoutMs: this.timeoutMs, maxBytes: 64_000 });
      const ok = status >= 200 && status < 300;
      return { ok, status, error: ok ? null : `The webhook answered ${status}.` };
    } catch (err) {
      const why = err instanceof Unreachable ? err : new Unreachable('connection', (err as Error).message);
      const reason =
        why.kind === 'not_public'
          ? 'The address is not on the public internet.'
          : why.kind === 'timeout'
            ? 'The webhook did not answer in time.'
            : `Could not reach the webhook (${why.detail}).`;
      return { ok: false, status: null, error: reason };
    }
  }

  private async record(agentId: string, result: CallResult): Promise<CallResult> {
    await this.db.query(
      `update agent_webhooks set last_called_at = now(), last_status = $2, last_error = $3,
         last_ok_at = case when $4 then now() else last_ok_at end where agent_id = $1`,
      [agentId, result.status, result.error, result.ok],
    );
    return result;
  }

  close(): void {
    this.closed = true;
    for (const p of this.pending.values()) if (p.timer) clearTimeout(p.timer);
    this.pending.clear();
  }
}
