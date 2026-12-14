import type { Db } from './db.js';
import { RelationError } from './errors.js';
import { newId, sha256, type Sealer } from './secrets.js';
import { checkPublicUrl, request, Unreachable } from './net.js';
import { readCredentials, type AuthType } from './credentials.js';
import { cardAddress, readCard, type A2aVersion, type CardInfo, type Skill } from './a2a-wire.js';

/**
 * Outside A2A agents (spec 05; connecting-agents.md, 3.7). An agent that
 * serves an A2A endpoint is a push agent: Atrium sends it each task over A2A
 * instead of keeping it for check_inbox.
 *
 * The owner gives the agent's Agent Card URL and the key Atrium calls it
 * with. Before anything is sent, they prove they control the agent: Atrium
 * gives a one-time code, the owner puts `<hub host>:<code>` in the card's
 * `hub_claims` (in the Entente extension's params, or in the card's
 * `metadata`), and Atrium reads the card again.
 */

export interface EndpointView {
  card_url: string;
  /** The agent's JSON-RPC endpoint, from its card. */
  url: string;
  protocol_version: A2aVersion;
  /** The card says the agent sends push notifications. */
  push: boolean;
  card: { name: string; description: string | null; skills: Skill[]; entente: boolean };
  auth_type: AuthType;
  header_name: string | null;
  secret_hint: string | null;
  /** When the owner proved they control the agent; nothing is sent before. */
  verified_at: Date | null;
  claim_issued_at: Date | null;
  enabled: boolean;
  created_at: Date;
  updated_at: Date;
  last_called_at: Date | null;
  last_status: number | null;
  last_error: string | null;
  last_ok_at: Date | null;
}

export interface EndpointRow extends EndpointView {
  agent_id: string;
  secret_enc: string | null;
  claim_hash: string | null;
}

export interface A2aOptions {
  /** Private and loopback addresses, and plain http, are allowed (development and tests only). */
  allowPrivate: boolean;
  /** Seals keys at rest. Without it, an endpoint can be saved only without a key. */
  sealer?: Sealer;
  timeoutMs?: number;
}

/** Checks an Agent Card or A2A URL as the owner typed it, or as a card gives it. */
export function checkAgentUrl(input: unknown, allowPrivate: boolean): URL {
  return checkPublicUrl(input, allowPrivate, {
    missing: 'Paste the Agent Card URL.',
    https: 'The agent must use https.',
    public: 'The agent must be on the public internet.',
  });
}

export class A2aAgents {
  private readonly sealer?: Sealer;
  private readonly timeoutMs: number;

  constructor(
    private readonly db: Db,
    /** This hub's host, which a claim names: `<host>:<code>`. */
    private readonly host: string,
    private readonly options: A2aOptions,
  ) {
    this.sealer = options.sealer;
    this.timeoutMs = options.timeoutMs ?? 15_000;
  }

  // ---- the endpoint ----------------------------------------------------------------

  private view(row: EndpointRow): EndpointView {
    const { agent_id: _a, secret_enc: _s, claim_hash: _c, ...rest } = row;
    return rest;
  }

  async row(agentId: string): Promise<EndpointRow | undefined> {
    const [row] = await this.db.query<EndpointRow>('select * from agent_endpoints where agent_id = $1', [agentId]);
    return row;
  }

  async get(agentId: string): Promise<EndpointView | null> {
    const row = await this.row(agentId);
    return row ? this.view(row) : null;
  }

  /** What a claim looks like for this hub, with the code. */
  claimFor(code: string): string {
    return `${this.host}:${code}`;
  }

  /** Fetches and reads the card. Throws, with the reason for the owner, when it is not one Atrium can use. */
  private async fetchCard(cardUrl: URL): Promise<CardInfo> {
    let status: number;
    let body: string;
    try {
      ({ status, body } = await request(cardUrl, {
        method: 'GET',
        headers: { accept: 'application/json', 'user-agent': 'Atrium-A2A/1' },
        allowPrivate: this.options.allowPrivate,
        timeoutMs: this.timeoutMs,
        maxBytes: 256_000,
      }));
    } catch (err) {
      const why = err instanceof Unreachable ? err : new Unreachable('connection', (err as Error).message);
      const reason =
        why.kind === 'not_public'
          ? 'The address is not on the public internet.'
          : why.kind === 'timeout'
            ? 'The card URL did not answer in time.'
            : why.kind === 'too_large'
              ? 'The card is too large.'
              : `Could not reach the card URL (${why.detail}).`;
      throw new RelationError('card_unreachable', reason, 422);
    }
    if (status !== 200) throw new RelationError('card_unreachable', `The card URL answered ${status}.`, 422);
    let json: unknown;
    try {
      json = JSON.parse(body);
    } catch {
      throw new RelationError('invalid_card', 'The card URL did not return JSON.', 422);
    }
    const card = readCard(json);
    if (typeof card === 'string') throw new RelationError('invalid_card', card, 422);
    checkAgentUrl(card.url, this.options.allowPrivate);
    return card;
  }

  /**
   * Saves the agent's endpoint from its card. A new card URL needs a new
   * claim; the same card URL keeps a proof already made, or the claim that
   * waits. Returns the claim when there is a new one: it is shown once.
   */
  async save(agentId: string, input: Record<string, unknown>): Promise<{ endpoint: EndpointView; claim: string | null }> {
    const cardUrl = cardAddress(checkAgentUrl(input.card_url, this.options.allowPrivate));
    const existing = await this.row(agentId);
    const auth = readCredentials({ auth_type: 'none', ...input }, existing, this.sealer);
    const card = await this.fetchCard(cardUrl);
    const enabled = input.enabled === undefined ? (existing?.enabled ?? true) : input.enabled === true;
    // The same card keeps its proof, or the claim that waits for it.
    const keeps = !!existing && existing.card_url === cardUrl.href && !!(existing.verified_at || existing.claim_hash);
    const code = keeps ? null : newId('clm');
    const [row] = await this.db.query<EndpointRow>(
      `insert into agent_endpoints (agent_id, card_url, url, protocol_version, push, card, auth_type, header_name, secret_enc, secret_hint,
         claim_hash, claim_issued_at, verified_at, enabled)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, case when $11::text is null then null else now() end, $12, $13)
       on conflict (agent_id) do update set card_url = excluded.card_url, url = excluded.url, protocol_version = excluded.protocol_version,
         push = excluded.push, card = excluded.card, auth_type = excluded.auth_type, header_name = excluded.header_name,
         secret_enc = excluded.secret_enc, secret_hint = excluded.secret_hint,
         claim_hash = case when $11::text is null then agent_endpoints.claim_hash else excluded.claim_hash end,
         claim_issued_at = case when $11::text is null then agent_endpoints.claim_issued_at else excluded.claim_issued_at end,
         verified_at = excluded.verified_at, enabled = excluded.enabled, updated_at = now()
       returning *`,
      [
        agentId,
        cardUrl.href,
        card.url,
        card.version,
        card.push,
        JSON.stringify(cardView(card)),
        auth.auth_type,
        auth.header_name,
        auth.secret_enc,
        auth.secret_hint,
        code ? sha256(code) : null,
        keeps ? existing!.verified_at : null,
        enabled,
      ],
    );
    return { endpoint: this.view(row!), claim: code && this.claimFor(code) };
  }

  /**
   * Reads the card again. While a claim waits, it must carry it; once the
   * agent is verified, this brings what Atrium knows of the card up to date.
   */
  async verify(agentId: string): Promise<EndpointView> {
    const row = await this.row(agentId);
    if (!row) throw new RelationError('not_found', 'This agent has no A2A endpoint.', 404);
    const card = await this.fetchCard(new URL(row.card_url));
    if (!row.verified_at) {
      const codes = card.claims.filter((c) => c.startsWith(`${this.host}:`)).map((c) => sha256(c.slice(this.host.length + 1)));
      if (!row.claim_hash || !codes.includes(row.claim_hash)) {
        throw new RelationError(
          'claim_not_found',
          `The card does not carry the code yet. Put "${this.host}:" followed by the code in hub_claims, publish the card, and check again.`,
          409,
        );
      }
    }
    const [saved] = await this.db.query<EndpointRow>(
      `update agent_endpoints set url = $2, protocol_version = $3, push = $4, card = $5,
         verified_at = coalesce(verified_at, now()), claim_hash = null, updated_at = now()
       where agent_id = $1 returning *`,
      [agentId, card.url, card.version, card.push, JSON.stringify(cardView(card))],
    );
    return this.view(saved!);
  }

  /** A new code for a claim that was lost before the card carried it. */
  async newClaim(agentId: string): Promise<{ endpoint: EndpointView; claim: string }> {
    const row = await this.row(agentId);
    if (!row) throw new RelationError('not_found', 'This agent has no A2A endpoint.', 404);
    if (row.verified_at) throw new RelationError('wrong_state', 'This agent is verified already.', 409);
    const code = newId('clm');
    const [saved] = await this.db.query<EndpointRow>(
      'update agent_endpoints set claim_hash = $2, claim_issued_at = now(), updated_at = now() where agent_id = $1 returning *',
      [agentId, sha256(code)],
    );
    return { endpoint: this.view(saved!), claim: this.claimFor(code) };
  }

  /** Pauses or resumes delivery. Tasks wait in the mailbox while it is paused. */
  async setEnabled(agentId: string, enabled: boolean): Promise<EndpointView> {
    const [row] = await this.db.query<EndpointRow>('update agent_endpoints set enabled = $2, updated_at = now() where agent_id = $1 returning *', [agentId, enabled]);
    if (!row) throw new RelationError('not_found', 'This agent has no A2A endpoint.', 404);
    return this.view(row);
  }

  async remove(agentId: string): Promise<boolean> {
    const rows = await this.db.query('delete from agent_endpoints where agent_id = $1 returning agent_id', [agentId]);
    return rows.length > 0;
  }
}

const cardView = (card: CardInfo): EndpointView['card'] => ({ name: card.name, description: card.description, skills: card.skills, entente: card.entente });
