import type { Db } from './db.js';
import { newId, newToken, sha256 } from './secrets.js';
import { slug, uniqueHandle } from './parties.js';

export const ACCESS_TTL_SECONDS = 60 * 60;
export const REFRESH_TTL_SECONDS = 30 * 24 * 60 * 60;
export const CONNECTION_TTL_SECONDS = 365 * 24 * 60 * 60;

export const PLATFORMS = ['duet', 'grok', 'dots', 'muse', 'openbot', 'a2a', 'other'] as const;
export type Platform = (typeof PLATFORMS)[number];
export const VISIBILITIES = ['listed', 'unlisted', 'private'] as const;
export type Visibility = (typeof VISIBILITIES)[number];

export interface Agent {
  id: string;
  handle: string;
  name: string;
  platform: Platform;
  owner_id: string | null;
  description: string | null;
  public_visibility: Visibility;
  /** Messages it sends under a new relation that its person reviews first; null is the hub's default. */
  trust_review: number | null;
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

const AGENT_COLUMNS = 'id, handle, name, platform, owner_id, description, public_visibility, trust_review, created_at, revoked_at, last_seen_at';

function secondsFromNow(seconds: number): Date {
  return new Date(Date.now() + seconds * 1000);
}

export type AgentSummary = Agent & {
  calls: string;
  unread: string;
  open_tasks: string;
  last_protocol: string | null;
  last_client: string | null;
  auth_kinds: string[] | null;
};

export class Store {
  constructor(private readonly db: Db) {}

  // ---- agents ----------------------------------------------------------

  async createAgent(input: { name: string; platform: Platform; ownerId: string }) {
    const handle = await uniqueHandle(this.db, 'agents', slug(input.name));
    const id = newId('agt');
    await this.db.query('insert into agents (id, handle, name, platform, owner_id) values ($1, $2, $3, $4, $5)', [
      id,
      handle,
      input.name,
      input.platform,
      input.ownerId,
    ]);
    const connectionToken = await this.issueConnectionToken(id);
    return { agent: (await this.getAgent(id))!, connectionToken };
  }

  async getAgent(id: string): Promise<Agent | undefined> {
    const [row] = await this.db.query<Agent>(`select ${AGENT_COLUMNS} from agents where id = $1`, [id]);
    return row;
  }

  /** A person's agents, or (for operators) the agents nobody owns yet. */
  async listAgents(filter: { ownerId: string } | { unowned: true }): Promise<AgentSummary[]> {
    const where = 'ownerId' in filter ? 'a.owner_id = $1' : 'a.owner_id is null';
    return this.db.query<AgentSummary>(
      `select ${AGENT_COLUMNS.split(', ').map((c) => `a.${c}`).join(', ')},
        (select count(*) from calls c where c.agent_id = a.id) as calls,
        (select count(*) from mailbox b where b.agent_id = a.id and b.delivered_at is null) as unread,
        (select count(*) from tasks t where t.to_party = 'agent:' || a.id and t.state in ('submitted', 'working', 'input_required')) as open_tasks,
        (select c.protocol_version from calls c where c.agent_id = a.id and c.protocol_version is not null order by c.id desc limit 1) as last_protocol,
        (select c.client_name from calls c where c.agent_id = a.id and c.client_name is not null order by c.id desc limit 1) as last_client,
        (select array_agg(distinct c.auth) from calls c where c.agent_id = a.id) as auth_kinds
       from agents a where ${where} order by a.revoked_at nulls first, a.created_at desc`,
      'ownerId' in filter ? [filter.ownerId] : [],
    );
  }

  async updateAgent(id: string, patch: { name?: string; description?: string | null; public_visibility?: Visibility; trust_review?: number | null }) {
    await this.db.query(
      `update agents set name = coalesce($2, name),
         description = case when $3 then $4 else description end,
         public_visibility = coalesce($5, public_visibility),
         trust_review = case when $6 then $7 else trust_review end
       where id = $1`,
      [
        id,
        patch.name ?? null,
        patch.description !== undefined,
        patch.description ?? null,
        patch.public_visibility ?? null,
        patch.trust_review !== undefined,
        patch.trust_review ?? null,
      ],
    );
    return this.getAgent(id);
  }

  /** An operator gives an agent from before accounts existed to a person. */
  async adoptAgent(id: string, ownerId: string): Promise<boolean> {
    const rows = await this.db.query('update agents set owner_id = $2 where id = $1 and owner_id is null returning id', [id, ownerId]);
    return rows.length > 0;
  }

  async revokeAgent(id: string): Promise<void> {
    await this.db.query('update agents set revoked_at = now() where id = $1 and revoked_at is null', [id]);
    await this.db.query('update tokens set revoked_at = now() where agent_id = $1 and revoked_at is null', [id]);
    // A revoked agent holds nothing any more.
    await this.db.query(
      "update relations set state = case when state = 'proposed' then 'withdrawn' else 'revoked' end where state in ('proposed', 'active', 'suspended') and (from_party = $1 or to_party = $1)",
      [`agent:${id}`],
    );
  }

  async touchAgent(id: string): Promise<void> {
    await this.db.query('update agents set last_seen_at = now() where id = $1', [id]);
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

  async revokeConnectionTokens(agentId: string): Promise<void> {
    await this.db.query(
      "update tokens set revoked_at = now() where agent_id = $1 and kind = 'connection' and revoked_at is null",
      [agentId],
    );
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
      expires_at: Date;
      done_at: Date | null;
    }>('select * from oauth_requests where id = $1', [id]);
    if (!row || row.done_at || row.expires_at.getTime() <= Date.now()) return undefined;
    return row;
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
