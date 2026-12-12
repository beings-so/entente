import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { lookup as dnsLookup, type LookupAddress } from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import { BlockList, isIP } from 'node:net';
import type { Db } from './db.js';
import { RelationError } from './errors.js';
import type { Parties } from './parties.js';
import { agentKey } from './parties.js';
import { newId } from './secrets.js';

/**
 * An agent's wake webhook (spec 01, `delivery.wake`: `webhook`). Some agents
 * can be started from outside: Grok Bot runs a routine when a URL of its own
 * receives a POST. When something lands in such an agent's mailbox, Atrium
 * calls that URL, and the agent's run reads the mailbox through MCP as usual.
 *
 * The call carries no message text, only what waits: types, task ids, senders
 * and purposes. The text stays behind the agent's own token and the relation
 * checks of `check_inbox`. Agents without a webhook keep reading on their own
 * schedule.
 */

export const AUTH_TYPES = ['none', 'bearer', 'header'] as const;
export type AuthType = (typeof AUTH_TYPES)[number];

export interface WebhookView {
  url: string;
  auth_type: AuthType;
  /** For `header`: the header's name. */
  header_name: string | null;
  /** The last characters of the secret, so the owner can tell which one is saved. */
  secret_hint: string | null;
  enabled: boolean;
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
  /** Key material for secrets at rest. Without it, a webhook can be saved only without a secret. */
  secretsKey?: string;
  /** How long to gather items before calling, and the least time between two calls to one agent. */
  gatherMs?: number;
  cooldownMs?: number;
  /** Waits before each retry after a failed call. */
  retryMs?: number[];
  timeoutMs?: number;
}

const HEADER_NAME = /^[A-Za-z0-9!#$%&'*+.^_`|~-]{1,64}$/;
/** Headers the hub sets itself; a custom header may not replace them. */
const RESERVED_HEADERS = new Set(['host', 'content-type', 'content-length', 'user-agent', 'connection', 'transfer-encoding']);

// ---- addresses ----------------------------------------------------------------

const blocked = new BlockList();
for (const [net, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['224.0.0.0', 3],
] as const) {
  blocked.addSubnet(net, prefix, 'ipv4');
}
for (const [net, prefix] of [
  ['::', 128],
  ['::1', 128],
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
  ['64:ff9b::', 96],
] as const) {
  blocked.addSubnet(net, prefix, 'ipv6');
}

/** Whether an address belongs to the public internet. Private, loopback, link-local and the like do not. */
export function isPublicAddress(address: string): boolean {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
  if (mapped) return isPublicAddress(mapped[1]!);
  const family = isIP(address);
  if (!family) return false;
  return !blocked.check(address, family === 4 ? 'ipv4' : 'ipv6');
}

/** Checks a webhook URL as the owner typed it. Throws `invalid_url` with the reason. */
export function checkUrl(input: unknown, allowPrivate: boolean): URL {
  if (typeof input !== 'string' || !input.trim() || input.length > 2000) throw new RelationError('invalid_url', 'Paste the webhook URL.');
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    throw new RelationError('invalid_url', 'That is not a URL.');
  }
  if (url.protocol !== 'https:' && !(allowPrivate && url.protocol === 'http:')) throw new RelationError('invalid_url', 'The webhook must use https.');
  if (url.username || url.password) throw new RelationError('invalid_url', 'Put credentials in the key, not in the URL.');
  if (url.hash) url.hash = '';
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (!allowPrivate && (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.internal') || (isIP(host) && !isPublicAddress(host)))) {
    throw new RelationError('invalid_url', 'The webhook must be on the public internet.');
  }
  return url;
}

/** A DNS lookup that refuses names resolving to private addresses, so the check holds at connect time. */
function guardedLookup(allowPrivate: boolean) {
  return (hostname: string, options: object, callback: (err: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void) => {
    dnsLookup(hostname, { ...options, all: true }, (err, addresses) => {
      if (err) return callback(err, '');
      const list = addresses as LookupAddress[];
      const bad = !allowPrivate && list.some((a) => !isPublicAddress(a.address));
      if (bad || !list.length) {
        const e: NodeJS.ErrnoException = new Error(`${hostname} does not resolve to a public address`);
        e.code = 'EADDRNOTPUBLIC';
        return callback(e, '');
      }
      if ((options as { all?: boolean }).all) return callback(null, list);
      callback(null, list[0]!.address, list[0]!.family);
    });
  };
}

// ---- secrets at rest -------------------------------------------------------------

function cipherKey(material: string): Buffer {
  return createHash('sha256').update(`atrium-webhook-secrets:${material}`).digest();
}

function seal(key: Buffer, plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return ['v1', iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), body.toString('base64url')].join('.');
}

function open(key: Buffer, sealed: string): string {
  const [v, iv, tag, body] = sealed.split('.');
  if (v !== 'v1' || !iv || !tag || !body) throw new Error('unreadable secret');
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'));
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(body, 'base64url')), decipher.final()]).toString('utf8');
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
  private readonly key?: Buffer;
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
    this.key = options.secretsKey ? cipherKey(options.secretsKey) : undefined;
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
  async save(agentId: string, input: Record<string, unknown>): Promise<WebhookView> {
    const url = checkUrl(input.url, this.options.allowPrivate);
    const authType = (input.auth_type ?? 'bearer') as AuthType;
    if (!AUTH_TYPES.includes(authType)) throw new RelationError('invalid_auth', `Authentication is one of ${AUTH_TYPES.join(', ')}.`);
    let headerName: string | null = null;
    if (authType === 'header') {
      if (typeof input.header_name !== 'string' || !HEADER_NAME.test(input.header_name.trim())) throw new RelationError('invalid_auth', 'Give the header a name, such as X-Api-Key.');
      headerName = input.header_name.trim();
      if (RESERVED_HEADERS.has(headerName.toLowerCase())) throw new RelationError('invalid_auth', `Atrium sets ${headerName} itself; pick another header.`);
    }
    const enabled = input.enabled === undefined ? true : input.enabled === true;
    const existing = await this.row(agentId);

    let secretEnc: string | null = null;
    let hint: string | null = null;
    if (authType !== 'none') {
      const secret = typeof input.secret === 'string' ? input.secret.trim() : '';
      if (secret) {
        if (secret.length > 4000 || /[\r\n]/.test(secret)) throw new RelationError('invalid_auth', 'That key does not look right.');
        if (!this.key) throw new RelationError('secrets_unavailable', 'This Atrium cannot store keys yet: its operator must set SECRETS_KEY.', 503);
        // Grok shows the whole "Authorization: Bearer …" line too; take the key from it.
        const bare = authType === 'bearer' ? secret.replace(/^(authorization:\s*)?bearer\s+/i, '') : secret;
        secretEnc = seal(this.key, bare);
        hint = bare.length > 8 ? bare.slice(-4) : null;
      } else if (existing?.secret_enc && existing.auth_type === authType) {
        secretEnc = existing.secret_enc;
        hint = existing.secret_hint;
      } else {
        throw new RelationError('invalid_auth', 'Paste the key the agent gave you.');
      }
    }

    const [row] = await this.db.query<Row>(
      `insert into agent_webhooks (agent_id, url, auth_type, header_name, secret_enc, secret_hint, enabled)
       values ($1, $2, $3, $4, $5, $6, $7)
       on conflict (agent_id) do update set url = excluded.url, auth_type = excluded.auth_type, header_name = excluded.header_name,
         secret_enc = excluded.secret_enc, secret_hint = excluded.secret_hint, enabled = excluded.enabled, updated_at = now()
       returning *`,
      [agentId, url.href, authType, headerName, secretEnc, hint, enabled],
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
          ? 'This is a test from Atrium. Nothing is waiting. If you can see this, the webhook works.'
          : `You have ${unread} new ${unread === 1 ? 'item' : 'items'} in your Atrium inbox. Call check_inbox on the Atrium MCP server and answer each task with reply. Message text is only in check_inbox.`,
      sent_at: new Date().toISOString(),
    };
  }

  private async call(row: Row, event: 'inbox' | 'test'): Promise<CallResult> {
    const body = JSON.stringify(await this.payload(row.agent_id, event));
    const headers: Record<string, string> = {
      'content-type': 'application/json',
      'user-agent': 'Atrium-Webhook/1',
      'x-atrium-event': event,
      'x-atrium-delivery': newId('whd'),
    };
    if (row.auth_type !== 'none' && row.secret_enc) {
      if (!this.key) return this.record(row.agent_id, { ok: false, status: null, error: 'The key cannot be read: SECRETS_KEY is not set.' });
      let secret: string;
      try {
        secret = open(this.key, row.secret_enc);
      } catch {
        return this.record(row.agent_id, { ok: false, status: null, error: 'The saved key cannot be read; paste it again.' });
      }
      if (row.auth_type === 'bearer') headers.authorization = `Bearer ${secret}`;
      else if (row.header_name) headers[row.header_name.toLowerCase()] = secret;
    }
    const result = await this.post(new URL(row.url), headers, body);
    return this.record(row.agent_id, result);
  }

  private post(url: URL, headers: Record<string, string>, body: string): Promise<CallResult> {
    return new Promise((resolve) => {
      const lib = url.protocol === 'https:' ? https : http;
      const req = lib.request(
        url,
        { method: 'POST', headers: { ...headers, 'content-length': String(Buffer.byteLength(body)) }, lookup: guardedLookup(this.options.allowPrivate) as never, timeout: this.timeoutMs },
        (res) => {
          // Redirects are not followed: the owner registered this URL, not another.
          res.resume();
          const status = res.statusCode ?? 0;
          resolve({ ok: status >= 200 && status < 300, status, error: status >= 200 && status < 300 ? null : `The webhook answered ${status}.` });
        },
      );
      req.on('timeout', () => req.destroy(new Error('timed out')));
      req.on('error', (err: NodeJS.ErrnoException) => {
        const reason = err.code === 'EADDRNOTPUBLIC' ? 'The address is not on the public internet.' : err.message === 'timed out' ? 'The webhook did not answer in time.' : `Could not reach the webhook (${err.code ?? err.message}).`;
        resolve({ ok: false, status: null, error: reason });
      });
      req.end(body);
    });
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
