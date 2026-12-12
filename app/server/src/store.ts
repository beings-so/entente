import type { Db } from './db.js';
import { newClaimCode, newId, newToken, normalizeClaimCode, sha256 } from './secrets.js';

export const ACCESS_TTL_SECONDS = 60 * 60;
export const REFRESH_TTL_SECONDS = 30 * 24 * 60 * 60;
export const CONNECTION_TTL_SECONDS = 365 * 24 * 60 * 60;

export const PLATFORMS = ['duet', 'grok', 'dots', 'muse', 'openbot', 'other'] as const;
export type Platform = (typeof PLATFORMS)[number];

export interface Agent {
  id: string;
  handle: string;
  name: string;
  platform: Platform;
  created_at: Date;
  revoked_at: Date | null;
  last_seen_at: Date | null;
}

export interface TokenRow {
  id: string;
  agent_id: string;
  kind: 'connection' | 'access' | 'refresh';
  prefix: string;
  client_id: string | null;
  resource: string | null;
  scope: string | null;
  family_id: string | null;
  expires_at: Date;
  revoked_at: Date | null;
}

export interface InboxItem {
  seq: string;
  id: string;
  agent_id: string;
  text: string;
  expect: string | null;
  created_at: Date;
  delivered_at: Date | null;
}

export interface CallRow {
  agent_id: string | null;
  http_method: string;
  path: string;
  status: number;
  duration_ms: number;
  auth: string;
  protocol_version: string | null;
  rpc_method: string | null;
  tool: string | null;
  client_name: string | null;
  client_version: string | null;
  user_agent: string | null;
  origin: string | null;
  detail: unknown;
}

const AGENT_COLUMNS = 'id, handle, name, platform, created_at, revoked_at, last_seen_at';

function slug(name: string): string {
  return (
    name
      .normalize('NFKD')
      .replace(/\p{Diacritic}/gu, '')
      .replace(/['’]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'agent'
  );
}

function secondsFromNow(seconds: number): Date {
  return new Date(Date.now() + seconds * 1000);
}

export class Store {
  constructor(private readonly db: Db) {}

  // ---- agents ----------------------------------------------------------

  async createAgent(input: { name: string; platform: Platform }) {
    const base = slug(input.name);
    let handle = base;
    for (let n = 2; (await this.db.query('select 1 from agents where handle = $1', [handle])).length; n++) {
      handle = `${base}-${n}`;
    }
    const id = newId('agt');
    const claimCode = newClaimCode();
    await this.db.query(
      'insert into agents (id, handle, name, platform, claim_code_hash) values ($1, $2, $3, $4, $5)',
      [id, handle, input.name, input.platform, sha256(normalizeClaimCode(claimCode))],
    );
    const connectionToken = await this.issueConnectionToken(id);
    return { agent: (await this.getAgent(id))!, connectionToken, claimCode };
  }

  async getAgent(id: string): Promise<Agent | undefined> {
    const [row] = await this.db.query<Agent>(`select ${AGENT_COLUMNS} from agents where id = $1`, [id]);
    return row;
  }

  async listAgents() {
    return this.db.query<
      Agent & { calls: string; unread: string; replies: string; last_protocol: string | null; last_client: string | null; auth_kinds: string[] | null }
    >(
      `select ${AGENT_COLUMNS.split(', ').map((c) => `a.${c}`).join(', ')},
        (select count(*) from calls c where c.agent_id = a.id) as calls,
        (select count(*) from inbox_items i where i.agent_id = a.id and i.delivered_at is null) as unread,
        (select count(*) from replies r where r.agent_id = a.id) as replies,
        (select c.protocol_version from calls c where c.agent_id = a.id and c.protocol_version is not null order by c.id desc limit 1) as last_protocol,
        (select c.client_name from calls c where c.agent_id = a.id and c.client_name is not null order by c.id desc limit 1) as last_client,
        (select array_agg(distinct c.auth) from calls c where c.agent_id = a.id) as auth_kinds
       from agents a order by a.created_at desc`,
    );
  }

  async revokeAgent(id: string): Promise<void> {
    await this.db.query('update agents set revoked_at = now() where id = $1 and revoked_at is null', [id]);
    await this.db.query('update tokens set revoked_at = now() where agent_id = $1 and revoked_at is null', [id]);
  }

  async touchAgent(id: string): Promise<void> {
    await this.db.query('update agents set last_seen_at = now() where id = $1', [id]);
  }

  /** A new claim code for the OAuth consent page. The old one stops working. */
  async resetClaimCode(agentId: string): Promise<string> {
    const code = newClaimCode();
    await this.db.query('update agents set claim_code_hash = $2 where id = $1', [agentId, sha256(normalizeClaimCode(code))]);
    return code;
  }

  async findAgentByClaimCode(code: string): Promise<Agent | undefined> {
    const [row] = await this.db.query<Agent>(
      `select ${AGENT_COLUMNS} from agents where claim_code_hash = $1 and revoked_at is null`,
      [sha256(normalizeClaimCode(code))],
    );
    return row;
  }

  // ---- tokens ----------------------------------------------------------

  private async insertToken(
    agentId: string,
    kind: TokenRow['kind'],
    ttlSeconds: number,
    extra: { clientId?: string; resource?: string; scope?: string; familyId?: string } = {},
  ): Promise<string> {
    const raw = newToken();
    await this.db.query(
      `insert into tokens (id, agent_id, kind, token_hash, prefix, client_id, resource, scope, family_id, expires_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        newId('tok'),
        agentId,
        kind,
        sha256(raw),
        raw.slice(0, 8),
        extra.clientId ?? null,
        extra.resource ?? null,
        extra.scope ?? null,
        extra.familyId ?? null,
        secondsFromNow(ttlSeconds),
      ],
    );
    return raw;
  }

  /** A long-lived token a person pastes into a connector. Replaces earlier connection tokens. */
  async issueConnectionToken(agentId: string): Promise<string> {
    await this.db.query(
      "update tokens set revoked_at = now() where agent_id = $1 and kind = 'connection' and revoked_at is null",
      [agentId],
    );
    return this.insertToken(agentId, 'connection', CONNECTION_TTL_SECONDS);
  }

  async issueOAuthTokens(agentId: string, clientId: string, resource: string, scope: string, familyId = newId('fam')) {
    const extra = { clientId, resource, scope, familyId };
    const accessToken = await this.insertToken(agentId, 'access', ACCESS_TTL_SECONDS, extra);
    const refreshToken = await this.insertToken(agentId, 'refresh', REFRESH_TTL_SECONDS, extra);
    return { accessToken, refreshToken, expiresIn: ACCESS_TTL_SECONDS };
  }

  /** Looks a raw token up. Returns nothing for unknown, revoked or expired tokens, or revoked agents. */
  async findToken(raw: string, kinds: TokenRow['kind'][]): Promise<(TokenRow & { agent: Agent }) | undefined> {
    const [row] = await this.db.query<TokenRow & { a_revoked_at: Date | null }>(
      `select t.id, t.agent_id, t.kind, t.prefix, t.client_id, t.resource, t.scope, t.family_id, t.expires_at, t.revoked_at,
              a.revoked_at as a_revoked_at
       from tokens t join agents a on a.id = t.agent_id
       where t.token_hash = $1`,
      [sha256(raw)],
    );
    if (!row || !kinds.includes(row.kind)) return undefined;
    if (row.kind === 'refresh' && row.revoked_at && row.family_id) {
      // A rotated refresh token was used again: assume it leaked and end the whole family.
      await this.db.query('update tokens set revoked_at = now() where family_id = $1 and revoked_at is null', [row.family_id]);
      return undefined;
    }
    if (row.revoked_at || row.a_revoked_at || row.expires_at.getTime() <= Date.now()) return undefined;
    const agent = await this.getAgent(row.agent_id);
    await this.db.query('update tokens set last_used_at = now() where id = $1', [row.id]);
    return { ...row, agent: agent! };
  }

  async revokeToken(id: string): Promise<void> {
    await this.db.query('update tokens set revoked_at = now() where id = $1 and revoked_at is null', [id]);
  }

  async listTokens(agentId: string) {
    return this.db.query<TokenRow & { created_at: Date; last_used_at: Date | null }>(
      `select id, agent_id, kind, prefix, client_id, resource, scope, family_id, expires_at, revoked_at, created_at, last_used_at
       from tokens where agent_id = $1 and kind <> 'refresh' order by created_at desc limit 50`,
      [agentId],
    );
  }

  // ---- inbox -----------------------------------------------------------

  async addInboxItem(agentId: string, text: string, expect: string | null): Promise<InboxItem> {
    const [row] = await this.db.query<InboxItem>(
      'insert into inbox_items (id, agent_id, text, expect) values ($1, $2, $3, $4) returning *',
      [newId('msg'), agentId, text, expect],
    );
    return row!;
  }

  /** Items after `cursor` (a sequence number), oldest first. Marks them delivered. */
  async takeInbox(agentId: string, cursor: string | undefined, limit: number) {
    const after = cursor && /^\d+$/.test(cursor) ? cursor : '0';
    const items = await this.db.query<InboxItem>(
      'select * from inbox_items where agent_id = $1 and seq > $2 order by seq limit $3',
      [agentId, after, limit],
    );
    if (items.length) {
      await this.db.query('update inbox_items set delivered_at = now() where id = any($1) and delivered_at is null', [
        items.map((i) => i.id),
      ]);
    }
    return items;
  }

  async inboxSummary(agentId: string) {
    const [row] = await this.db.query<{ unread: string; oldest: Date | null }>(
      'select count(*) as unread, min(created_at) as oldest from inbox_items where agent_id = $1 and delivered_at is null',
      [agentId],
    );
    return { unread: Number(row?.unread ?? 0), oldest: row?.oldest ?? null };
  }

  async listInbox(agentId: string) {
    return this.db.query<InboxItem & { replies: { id: string; text: string; created_at: string }[] }>(
      `select i.*, coalesce(
         (select json_agg(json_build_object('id', r.id, 'text', r.text, 'created_at', r.created_at) order by r.created_at)
          from replies r where r.item_id = i.id), '[]'::json) as replies
       from inbox_items i where i.agent_id = $1 order by i.seq desc limit 100`,
      [agentId],
    );
  }

  async addReply(agentId: string, itemId: string, text: string) {
    const [item] = await this.db.query<InboxItem>('select * from inbox_items where id = $1 and agent_id = $2', [itemId, agentId]);
    if (!item) return undefined;
    const [reply] = await this.db.query<{ id: string; created_at: Date }>(
      'insert into replies (id, agent_id, item_id, text) values ($1, $2, $3, $4) returning id, created_at',
      [newId('rpl'), agentId, itemId, text],
    );
    return { reply: reply!, item };
  }

  // ---- call log --------------------------------------------------------

  async logCall(call: CallRow): Promise<void> {
    await this.db.query(
      `insert into calls (agent_id, http_method, path, status, duration_ms, auth, protocol_version, rpc_method, tool,
                          client_name, client_version, user_agent, origin, detail)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
      [
        call.agent_id,
        call.http_method,
        call.path,
        call.status,
        call.duration_ms,
        call.auth,
        call.protocol_version,
        call.rpc_method,
        call.tool,
        call.client_name,
        call.client_version,
        call.user_agent,
        call.origin,
        call.detail === undefined ? null : JSON.stringify(call.detail),
      ],
    );
  }

  async listCalls(filter: { agentId?: string; unattributed?: boolean; before?: string; limit: number }) {
    const where: string[] = [];
    const params: unknown[] = [];
    if (filter.agentId) where.push(`agent_id = $${params.push(filter.agentId)}`);
    if (filter.unattributed) where.push('agent_id is null');
    if (filter.before && /^\d+$/.test(filter.before)) where.push(`id < $${params.push(filter.before)}`);
    params.push(filter.limit);
    return this.db.query<CallRow & { id: string; at: Date }>(
      `select * from calls ${where.length ? `where ${where.join(' and ')}` : ''} order by id desc limit $${params.length}`,
      params,
    );
  }

  // ---- OAuth -----------------------------------------------------------

  async saveClient(clientId: string, kind: 'dcr' | 'cimd', metadata: object, secretHash: string | null) {
    await this.db.query(
      `insert into oauth_clients (client_id, kind, metadata, secret_hash, fetched_at)
       values ($1, $2, $3, $4, case when $2 = 'cimd' then now() end)
       on conflict (client_id) do update set metadata = excluded.metadata, fetched_at = excluded.fetched_at`,
      [clientId, kind, JSON.stringify(metadata), secretHash],
    );
  }

  async getClient(clientId: string) {
    const [row] = await this.db.query<{
      client_id: string;
      kind: 'dcr' | 'cimd';
      metadata: ClientMetadata;
      secret_hash: string | null;
      fetched_at: Date | null;
    }>('select client_id, kind, metadata, secret_hash, fetched_at from oauth_clients where client_id = $1', [clientId]);
    return row;
  }

  async createAuthRequest(r: {
    id: string;
    clientId: string;
    redirectUri: string;
    state: string | null;
    codeChallenge: string;
    scope: string | null;
    resource: string | null;
  }) {
    await this.db.query(
      `insert into oauth_requests (id, client_id, redirect_uri, state, code_challenge, scope, resource, expires_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [r.id, r.clientId, r.redirectUri, r.state, r.codeChallenge, r.scope, r.resource, secondsFromNow(600)],
    );
  }

  async getAuthRequest(id: string) {
    const [row] = await this.db.query<{
      id: string;
      client_id: string;
      redirect_uri: string;
      state: string | null;
      code_challenge: string;
      scope: string | null;
      resource: string | null;
      attempts: number;
      expires_at: Date;
      done_at: Date | null;
    }>('select * from oauth_requests where id = $1', [id]);
    if (!row || row.done_at || row.expires_at.getTime() <= Date.now()) return undefined;
    return row;
  }

  async countAttempt(id: string): Promise<number> {
    const [row] = await this.db.query<{ attempts: number }>(
      'update oauth_requests set attempts = attempts + 1 where id = $1 returning attempts',
      [id],
    );
    return row?.attempts ?? Infinity;
  }

  async finishAuthRequest(id: string): Promise<void> {
    await this.db.query('update oauth_requests set done_at = now() where id = $1', [id]);
  }

  async createCode(code: string, c: { clientId: string; agentId: string; redirectUri: string; codeChallenge: string; scope: string | null; resource: string | null }) {
    await this.db.query(
      `insert into oauth_codes (code_hash, client_id, agent_id, redirect_uri, code_challenge, scope, resource, expires_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [sha256(code), c.clientId, c.agentId, c.redirectUri, c.codeChallenge, c.scope, c.resource, secondsFromNow(300)],
    );
  }

  /** Returns the code's data once. A second use returns nothing. */
  async consumeCode(code: string) {
    const [row] = await this.db.query<{
      client_id: string;
      agent_id: string;
      redirect_uri: string;
      code_challenge: string;
      scope: string | null;
      resource: string | null;
      expires_at: Date;
    }>(
      `update oauth_codes set used_at = now() where code_hash = $1 and used_at is null
       returning client_id, agent_id, redirect_uri, code_challenge, scope, resource, expires_at`,
      [sha256(code)],
    );
    if (!row || row.expires_at.getTime() <= Date.now()) return undefined;
    return row;
  }
}

export interface ClientMetadata {
  client_id?: string;
  client_name?: string;
  client_uri?: string;
  logo_uri?: string;
  redirect_uris: string[];
  token_endpoint_auth_method?: string;
  grant_types?: string[];
  response_types?: string[];
  scope?: string;
}

export function partyId(agent: Pick<Agent, 'handle'>, publicUrl: URL): string {
  return `agent:${agent.handle}@${publicUrl.host}`;
}
