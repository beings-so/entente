import { ERROR_CODES, RELATION_KINDS, kindSupported } from '@entente/sdk';
import { RelationError } from './errors.js';
import type { Parties } from './parties.js';
import { MODULES, PROPOSABLE_KINDS, type Actor, type Relation, type RelationEvent, type RelationKind, type RelationState, type Relations } from './relations.js';
import type { Agent } from './store.js';
import { A2A_ERRORS, RpcError } from './a2a-wire.js';

/**
 * The relation methods of spec 04, 4.4, for the agents the hub hosts. They
 * are served at each agent's relations endpoint, `/a/{handle}/relations`,
 * and at its A2A endpoint too (spec 05, 5.1).
 *
 * The caller is an agent on this hub, and every method is about relations
 * between it and the agent whose endpoint it calls. An agent proposes,
 * withdraws, suspends, resumes and revokes; accepting and rejecting are
 * its owner's, in the hub, as over MCP. The hub does not sign relations yet,
 * so it neither needs nor checks signatures.
 */

export const RELATION_METHODS = new Set([
  'ProposeRelation',
  'CounterRelation',
  'AcceptRelation',
  'RejectRelation',
  'WithdrawRelation',
  'AmendRelation',
  'SuspendRelation',
  'ResumeRelation',
  'RevokeRelation',
  'GetRelation',
  'ListRelations',
  'ProveRelation',
  'Introduce',
  'Escalate',
  'NotifyRelationEvent',
]);

/** Methods of 4.4 that the hub does not offer yet, and what to do instead. */
const NOT_OFFERED: Record<string, string> = {
  CounterRelation: 'Counter-proposals are not offered yet. Reject or withdraw, and propose again.',
  AmendRelation: 'Amendments are not offered yet. The side being asked changes what may be asked in the hub.',
  ProveRelation: 'Proofs for third parties need signatures, which the hub does not make yet.',
  Introduce: 'Introductions are not offered yet.',
  Escalate: 'Escalations are not offered yet.',
  NotifyRelationEvent: 'Both sides are on this hub, which records every event itself.',
};

const STATES: readonly RelationState[] = ['proposed', 'active', 'suspended', 'rejected', 'withdrawn', 'revoked', 'expired'];
const DAY = 24 * 60 * 60 * 1000;

const record = (x: unknown): Record<string, unknown> | undefined => (x && typeof x === 'object' && !Array.isArray(x) ? (x as Record<string, unknown>) : undefined);
const invalid = (message: string, data?: Record<string, unknown>) => new RpcError(-32602, message, data);

export class A2aRelations {
  constructor(
    private readonly parties: Parties,
    private readonly relations: Relations,
  ) {}

  /** One relation method, from `caller` to the agent at the endpoint. */
  async call(method: string, caller: Agent, callee: Agent, params: Record<string, unknown>): Promise<Record<string, unknown>> {
    if (Object.hasOwn(NOT_OFFERED, method)) throw new RpcError(A2A_ERRORS.unsupported, NOT_OFFERED[method]!);
    const me = `agent:${caller.id}`;
    const them = `agent:${callee.id}`;
    const actor: Actor = { type: 'agent', agent: { id: caller.id, owner_id: caller.owner_id, revoked_at: caller.revoked_at } };
    try {
      switch (method) {
        case 'ProposeRelation':
          return await this.propose(me, them, actor, params);
        case 'AcceptRelation':
        case 'RejectRelation':
        case 'WithdrawRelation': {
          const r = await this.between(me, them, params.id, params.version);
          const action = method === 'AcceptRelation' ? 'accept' : method === 'RejectRelation' ? 'reject' : 'withdraw';
          return this.moved(await this.relations.act(r.id, action, actor, typeof params.reason === 'string' ? params.reason : null));
        }
        case 'SuspendRelation':
        case 'ResumeRelation':
        case 'RevokeRelation': {
          // The change comes as an event (spec 04, 4.5); a bare id and version are taken too.
          const event = record(params.event) ?? params;
          const r = await this.between(me, them, event.relation ?? event.id, event.version);
          const action = method === 'SuspendRelation' ? 'suspend' : method === 'ResumeRelation' ? 'resume' : 'revoke';
          return this.moved(await this.relations.act(r.id, action, actor, typeof event.reason === 'string' ? event.reason : null));
        }
        case 'GetRelation': {
          const r = await this.between(me, them, params.id);
          return { ...(await this.document(r)), events: await this.events(r) };
        }
        case 'ListRelations':
          return await this.list(me, them, params);
        default:
          throw new RpcError(-32601, `Method not found: ${method.slice(0, 80)}.`);
      }
    } catch (err) {
      if (err instanceof RelationError) throw rpcErrorOf(err);
      throw err;
    }
  }

  /**
   * ProposeRelation: version 1 of a relation between the caller and this
   * agent. The hub keeps the kind, the two parties, what may be asked and how
   * long it lasts; it says which other terms it did not take.
   */
  private async propose(me: string, them: string, actor: Actor, params: Record<string, unknown>) {
    const doc = record(params.relation);
    if (!doc) throw invalid('Give the relation: kind, from, to and terms.');
    if (doc.version !== undefined && doc.version !== 1) throw invalid('A proposal is version 1 of a relation.');
    const kind = typeof doc.kind === 'string' ? doc.kind : '';
    if ((RELATION_KINDS as readonly string[]).includes(kind) && !kindSupported(kind, MODULES)) {
      // A kind Entente defines but no module the hub supports brings (spec 12, 12.4).
      throw new RpcError(ERROR_CODES.KindUnsupported, `The hub does not implement ${kind}. It supports ${MODULES.join(', ')}.`, { name: 'KindUnsupported', modules: MODULES, kinds: PROPOSABLE_KINDS });
    }
    if (!(PROPOSABLE_KINDS as readonly string[]).includes(kind)) throw invalid(`The hub supports ${PROPOSABLE_KINDS.join(', ')} for now.`, { kinds: PROPOSABLE_KINDS });
    const from = typeof doc.from === 'string' ? await this.parties.resolve(doc.from) : undefined;
    const to = typeof doc.to === 'string' ? await this.parties.resolve(doc.to) : undefined;
    if (!((from === me && to === them) || (from === them && to === me))) {
      throw invalid('A relation proposed here is between you and this agent: from and to must be the two of you.');
    }
    let validDays: number | undefined;
    if (doc.valid_until !== undefined) {
      const until = typeof doc.valid_until === 'string' ? Date.parse(doc.valid_until) : NaN;
      if (Number.isNaN(until)) throw invalid('valid_until must be a date and time, such as 2027-06-30T23:59:59Z.');
      if (until <= Date.now()) throw invalid('valid_until is already past.');
      validDays = Math.ceil((until - Date.now()) / DAY);
    }
    const terms = record(doc.terms) ?? {};
    const ignored = Object.keys(terms).filter((k) => k !== 'may_ask');
    const { relation, created } = await this.relations.propose({
      kind: kind as RelationKind,
      from: from!,
      to: to!,
      side: from === me ? 'from' : 'to',
      actor,
      note: typeof params.note === 'string' ? params.note : null,
      validDays,
      terms: terms.may_ask !== undefined ? { may_ask: terms.may_ask as string[] } : undefined,
    });
    return {
      id: relation.id,
      version: relation.version,
      state: relation.state,
      created,
      relation: await this.document(relation),
      ...(ignored.length ? { ignored_terms: ignored } : {}),
    };
  }

  /** ListRelations: only the relations between the caller and this agent, never anyone else's (spec 04, 4.4). */
  private async list(me: string, them: string, params: Record<string, unknown>) {
    if (params.with !== undefined) {
      const other = typeof params.with === 'string' ? await this.parties.resolve(params.with) : undefined;
      if (other !== me) return { relations: [], next_cursor: null };
    }
    const state = typeof params.state === 'string' ? params.state : undefined;
    if (state !== undefined && !STATES.includes(state as RelationState)) throw invalid(`state is one of ${STATES.join(', ')}.`);
    const rows = await this.relations.involving([me], { states: state ? [state as RelationState] : undefined });
    const ours = rows.filter((r) => (r.from_party === me && r.to_party === them) || (r.from_party === them && r.to_party === me));
    return { relations: await Promise.all(ours.map((r) => this.document(r))), next_cursor: null };
  }

  /** A relation between the caller and this agent, at the version the caller names; otherwise nothing is said about it. */
  private async between(me: string, them: string, id: unknown, version?: unknown): Promise<Relation> {
    const r = typeof id === 'string' && id.length <= 60 ? await this.relations.get(id) : undefined;
    if (!r || !((r.from_party === me && r.to_party === them) || (r.from_party === them && r.to_party === me))) {
      const reason = 'You hold no relation with this agent that has that id.';
      throw new RpcError(ERROR_CODES.RelationNotFound, reason, { name: 'RelationNotFound', reason });
    }
    if (version !== undefined && version !== r.version) {
      const reason = `The relation is at version ${r.version}.`;
      throw new RpcError(ERROR_CODES.VersionConflict, reason, { name: 'VersionConflict', relation: r.id, current: r.version, reason });
    }
    return r;
  }

  private moved(r: Relation) {
    return { id: r.id, version: r.version, state: r.state };
  }

  /**
   * The relation in Entente's words (spec 02, 2.1), with the parties' public
   * ids. GetRelation gives it, and so does a NotifyRelationEvent to an
   * outside agent about a proposal (a2a.ts).
   */
  async document(r: Relation): Promise<Record<string, unknown>> {
    const info = await this.parties.describe([r.from_party, r.to_party, r.proposed_by]);
    return {
      id: r.id,
      version: r.version,
      kind: r.kind,
      from: info.get(r.from_party)?.id ?? null,
      to: info.get(r.to_party)?.id ?? null,
      terms: r.terms,
      valid_until: new Date(r.valid_until).toISOString(),
      state: r.state,
      proposed_by: info.get(r.proposed_by)?.id ?? null,
      note: r.note,
      signatures: [],
    };
  }

  /**
   * Its history (spec 04, 4.5), or the events given: which side moved it,
   * when, at which version and why. Never who pressed the button.
   */
  async events(r: Relation, rows?: RelationEvent[]): Promise<Record<string, unknown>[]> {
    rows ??= await this.relations.events(r.id);
    const info = await this.parties.describe(rows.map((e) => e.side).filter((s): s is string => !!s));
    return rows.map((e) => ({
      relation: r.id,
      version: e.version ?? r.version,
      event: e.type,
      by: e.side ? (info.get(e.side)?.id ?? null) : null,
      at: new Date(e.at).toISOString(),
      reason: e.note,
    }));
  }
}

/** A refusal as a JSON-RPC error. Accepting and rejecting are for the agent's owner. */
function rpcErrorOf(err: RelationError): RpcError {
  const data = { reason: err.message, ...(err.data ?? {}) };
  if (err.code === 'not_found') return new RpcError(ERROR_CODES.RelationNotFound, err.message, { name: 'RelationNotFound', ...data });
  if (err.code === 'pending_owner') return new RpcError(A2A_ERRORS.unsupported, 'Your owner accepts or rejects proposals in the hub.', { ...data, awaiting: 'owner' });
  return new RpcError(-32602, err.message, { code: err.code, ...data });
}
