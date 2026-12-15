import type { Db } from './db.js';
import type { User } from './accounts.js';
import { newId } from './secrets.js';
import { RelationError } from './errors.js';
import {
  LISTING_KINDS,
  askList,
  dataAllowed,
  expand,
  parseAskList,
  parseDataList,
  proposedTerms,
  sortPurposes,
  type DataClass,
  type Limit,
  type Purpose,
  type Side,
  type Terms,
} from './purposes.js';
import { agentKey, isGroupKey, parseKey, personKey, type Parties } from './parties.js';
import { PROPOSABLE_KINDS } from '@entente/sdk/rules';
import type { Module } from '@entente/sdk';

/**
 * Entente relations (spec 02), as the hub keeps them.
 *
 * - `consults`: `from` may ask `to`. `talks_to`: both may ask each other.
 * - `member_of`: a person or an agent belongs to an organization or a team,
 *   with a role for persons (spec 01, 1.8).
 * - Either side of `consults` and `talks_to` may be a group. Each active member
 *   then holds the relation in its own name (spec 02, 2.10).
 *
 * Relations are not signed yet (`signatures: []`): key custody is an open
 * decision. Everything else follows the lifecycle of spec 02, 2.6.
 */
export { PROPOSABLE_KINDS };
export type ProposableKind = (typeof PROPOSABLE_KINDS)[number];
/**
 * The modules of Entente the hub supports as a whole (spec 12, 12.4). Not
 * representation, rooms, commerce, handoff, audit, custom or profiles yet.
 */
export const MODULES = ['core', 'decisions', 'delegation', 'groups'] as const satisfies readonly Module[];
export type RelationKind = ProposableKind | 'member_of';
export type RelationState = 'proposed' | 'active' | 'suspended' | 'rejected' | 'withdrawn' | 'revoked' | 'expired';
export const ROLES = ['owner', 'admin', 'member'] as const;
export type Role = (typeof ROLES)[number];
export type Action = 'accept' | 'reject' | 'withdraw' | 'suspend' | 'resume' | 'revoke';
export const ACTIONS: Action[] = ['accept', 'reject', 'withdraw', 'suspend', 'resume', 'revoke'];
const PAST: Record<Action, string> = {
  accept: 'accepted',
  reject: 'rejected',
  withdraw: 'withdrawn',
  suspend: 'suspended',
  resume: 'resumed',
  revoke: 'revoked',
};

/** A relation that lets `sender` ask `target`, and how (spec 02, 2.10). */
export interface Candidate {
  relation: Relation;
  /** The sender's side of the relation. */
  side: Side;
  /** Neither side is a group. */
  direct: boolean;
  /** The group that carries the relation, when one does. */
  via: string | null;
}

export interface AgentRef {
  id: string;
  owner_id: string | null;
  revoked_at: Date | null;
}
export type Actor = { type: 'user'; user: User } | { type: 'agent'; agent: AgentRef };
export const actorRef = (a: Actor) => (a.type === 'user' ? `user:${a.user.id}` : `agent:${a.agent.id}`);

export interface Relation {
  id: string;
  kind: RelationKind;
  from_party: string;
  to_party: string;
  state: RelationState;
  terms: Terms;
  note: string | null;
  version: number;
  proposed_by: string;
  created_at: Date;
  decided_at: Date | null;
  decided_by: string | null;
  suspended_by: string | null;
  valid_until: Date;
  /** When each side's person ended the review of its agent's first messages. */
  from_trusted_at: Date | null;
  to_trusted_at: Date | null;
}

/** One transition of a relation (spec 04, 4.5), as the hub records it. */
export interface RelationEvent {
  seq: string;
  relation_id: string;
  type: string;
  /** The side that acted, a party key. */
  side: string | null;
  /** Who did it: user:usr_… or agent:agt_…. Never shown to the other side. */
  actor: string;
  note: string | null;
  at: Date;
  /** The relation's version once it happened; null for events from before the hub kept it. */
  version: number | null;
}

export { RelationError };

const DAY = 24 * 60 * 60 * 1000;
const DEFAULT_DAYS: Record<RelationKind, number> = { consults: 90, talks_to: 90, delegates: 30, informs: 180, reviews: 90, authorizes: 90, member_of: 3650 };
/** Kinds a group may be a party to (spec 02, 2.10); the others need one accountable party on each side. */
const GROUP_KINDS: readonly RelationKind[] = ['consults', 'talks_to', 'informs'];
export const MAX_DAYS = 365;
const PROPOSAL_TTL_DAYS = 14;
const LIVE: RelationState[] = ['proposed', 'active', 'suspended'];

export class Relations {
  constructor(
    private readonly db: Db,
    private readonly parties: Parties,
  ) {}

  /** Expiry is lazy: anything past its date is marked before it is read. */
  async sweep(): Promise<void> {
    await this.db.query("update relations set state = 'expired' where state in ('active', 'suspended') and valid_until < now()");
    await this.db.query(
      `update relations set state = 'expired' where state = 'proposed' and created_at < now() - interval '${PROPOSAL_TTL_DAYS} days'`,
    );
  }

  async get(id: string): Promise<Relation | undefined> {
    await this.sweep();
    const [row] = await this.db.query<Relation>('select * from relations where id = $1', [id]);
    return row;
  }

  // ---- membership --------------------------------------------------------

  /** Active `member_of` relations of a party. */
  async memberships(key: string): Promise<Relation[]> {
    await this.sweep();
    return this.db.query<Relation>("select * from relations where kind = 'member_of' and state = 'active' and from_party = $1", [key]);
  }

  /** The groups a party belongs to, organizations and teams. */
  async groupsOf(key: string): Promise<string[]> {
    return (await this.memberships(key)).map((r) => r.to_party);
  }

  async members(groupKey: string, states: RelationState[] = ['active', 'proposed']): Promise<Relation[]> {
    await this.sweep();
    return this.db.query<Relation>(
      "select * from relations where kind = 'member_of' and to_party = $1 and state = any($2) order by created_at",
      [groupKey, states],
    );
  }

  /** A person's own role in a group, without what the organization adds. */
  async directRole(userId: string, groupKey: string): Promise<Role | null> {
    const [row] = await this.db.query<{ terms: Relation['terms'] }>(
      "select terms from relations where kind = 'member_of' and state = 'active' and from_party = $1 and to_party = $2",
      [personKey(userId), groupKey],
    );
    return row ? (row.terms.role ?? 'member') : null;
  }

  /**
   * A person's role in a group. Owners and admins of an organization act as
   * admins of all its teams (spec 01, 1.8).
   */
  async roleIn(userId: string, groupKey: string): Promise<Role | null> {
    const direct = await this.directRole(userId, groupKey);
    if (groupKey.startsWith('team:')) {
      const team = await this.parties.describeOne(groupKey);
      const orgRole = team?.org ? await this.directRole(userId, team.org) : null;
      if (orgRole === 'owner' || orgRole === 'admin') return direct === 'owner' ? 'owner' : 'admin';
    }
    return direct;
  }

  async isAdmin(userId: string, groupKey: string): Promise<boolean> {
    const role = await this.roleIn(userId, groupKey);
    return role === 'owner' || role === 'admin';
  }

  // ---- who acts for a party ---------------------------------------------

  private async agentRow(key: string): Promise<AgentRef | undefined> {
    const parsed = parseKey(key);
    if (parsed?.kind !== 'agent') return undefined;
    const [row] = await this.db.query<AgentRef>('select id, owner_id, revoked_at from agents where id = $1', [parsed.id]);
    return row;
  }

  /**
   * Whether an actor may act for a party: a person for themself and their
   * agents, owners and admins for their groups, an agent only for itself.
   */
  async controls(actor: Actor, key: string): Promise<boolean> {
    const parsed = parseKey(key);
    if (!parsed) return false;
    if (actor.type === 'agent') return key === agentKey(actor.agent.id);
    if (parsed.kind === 'person') return parsed.id === actor.user.id;
    if (parsed.kind === 'agent') {
      const agent = await this.agentRow(key);
      return !!agent && agent.owner_id === actor.user.id;
    }
    return this.isAdmin(actor.user.id, key);
  }

  /** Every party a person acts for: themself, their agents, the groups they run. */
  async controlledBy(user: User): Promise<string[]> {
    const keys = [personKey(user.id)];
    const agents = await this.db.query<{ id: string }>('select id from agents where owner_id = $1 and revoked_at is null', [user.id]);
    keys.push(...agents.map((a) => agentKey(a.id)));
    for (const m of await this.memberships(personKey(user.id))) {
      const role = m.terms.role ?? 'member';
      if (role !== 'owner' && role !== 'admin') continue;
      keys.push(m.to_party);
      if (m.to_party.startsWith('org:')) {
        const teams = await this.db.query<{ id: string }>("select id from groups where kind = 'team' and org_id = $1", [parseKey(m.to_party)!.id]);
        keys.push(...teams.map((t) => `team:${t.id}`));
      }
    }
    return [...new Set(keys)];
  }

  // ---- proposing and the lifecycle ---------------------------------------

  async propose(input: {
    kind: RelationKind;
    from: string;
    to: string;
    /** Which side is proposing. */
    side: 'from' | 'to';
    actor: Actor;
    terms?: Relation['terms'];
    note?: string | null;
    validDays?: number;
  }): Promise<{ relation: Relation; created: boolean }> {
    const { kind, from, to, actor } = input;
    if (from === to) throw new RelationError('invalid_parties', 'A party cannot hold a relation with itself.');
    const info = await this.parties.describe([from, to]);
    const a = info.get(from);
    const b = info.get(to);
    if (!a || !b) throw new RelationError('unknown_party', 'That party does not exist on this hub.', 404);
    if (a.revoked || b.revoked) throw new RelationError('revoked_party', 'That agent was revoked.');
    if (a.kind === 'agent' && !a.owner) throw new RelationError('unowned_agent', 'An agent without an owner cannot hold relations yet.');
    if (b.kind === 'agent' && !b.owner) throw new RelationError('unowned_agent', 'An agent without an owner cannot hold relations yet.');

    if (kind === 'member_of') {
      if (a.kind !== 'person' && a.kind !== 'agent') throw new RelationError('invalid_parties', 'Only persons and agents join groups.');
      if (b.kind !== 'org' && b.kind !== 'team') throw new RelationError('invalid_parties', 'member_of points to an organization or a team.');
    } else if (PROPOSABLE_KINDS.includes(kind)) {
      if (isGroupKey(from) && isGroupKey(to)) {
        throw new RelationError('invalid_parties', 'A relation between two groups is not defined in Entente 0.1.');
      }
      // Decisions and delegated work come from agents: a person decides in Needs you, and only agents get tasks.
      // Checked before groups: the spec lets an organization authorize (2.10), the hub does not yet.
      if ((kind === 'authorizes' || kind === 'reviews') && (a.kind !== 'agent' || b.kind !== 'agent')) {
        throw new RelationError('invalid_parties', `${kind} is between two agents. A person already decides on their agents' requests in Needs you.`);
      }
      if (!GROUP_KINDS.includes(kind) && (isGroupKey(from) || isGroupKey(to))) {
        throw new RelationError('invalid_parties', `${kind} needs one accountable party on each side, never a group.`);
      }
      if (kind === 'delegates' && b.kind !== 'agent') throw new RelationError('invalid_parties', 'delegates hands tasks to an agent.');
    } else {
      throw new RelationError('invalid_kind', `The hub supports ${PROPOSABLE_KINDS.join(', ')} for now.`);
    }

    const proposer = input.side === 'from' ? from : to;
    const other = input.side === 'from' ? to : from;
    if (!(await this.controls(actor, proposer))) throw new RelationError('not_yours', 'You cannot propose for that party.', 403);

    await this.sweep();
    const [existing] = await this.db.query<Relation>(
      `select * from relations where kind = $1 and state = any($4)
         and ((from_party = $2 and to_party = $3) or ($1 = 'talks_to' and from_party = $3 and to_party = $2))
       order by created_at desc limit 1`,
      [kind, from, to, LIVE],
    );
    if (existing) {
      // Both sides proposed the same thing: the second proposal is an acceptance.
      if (existing.state === 'proposed' && existing.proposed_by === other && actor.type === 'user') {
        return { relation: await this.act(existing.id, 'accept', actor), created: false };
      }
      return { relation: existing, created: false };
    }

    const days = Math.min(Math.max(Math.round(input.validDays ?? DEFAULT_DAYS[kind]), 1), kind === 'member_of' ? DEFAULT_DAYS.member_of : MAX_DAYS);
    const autoAccept = actor.type === 'user' && (await this.controls(actor, other));
    const id = newId('rel');
    const [relation] = await this.db.query<Relation>(
      `insert into relations (id, kind, from_party, to_party, state, terms, note, proposed_by, valid_until, decided_at, decided_by)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) returning *`,
      [
        id,
        kind,
        from,
        to,
        autoAccept ? 'active' : 'proposed',
        JSON.stringify(kind === 'member_of' ? (input.terms ?? {}) : LISTING_KINDS.includes(kind as never) ? proposedTerms(input.terms) : {}),
        input.note?.slice(0, 500) || null,
        proposer,
        new Date(Date.now() + days * DAY),
        autoAccept ? new Date() : null,
        autoAccept ? actorRef(actor) : null,
      ],
    );
    await this.event(id, 'proposed', proposer, actor, input.note ?? null);
    if (autoAccept) {
      const seq = await this.event(id, 'accepted', other, actor, null);
      await this.notify([from, to], 'relation_event', seq);
    } else {
      await this.notify([other], 'proposal', id);
    }
    return { relation: relation!, created: true };
  }

  /**
   * A membership both sides already agreed to: the creator of a group, or a
   * person who opened an invitation link an admin made (spec 02, 2.10). Not
   * for anything a caller asks for directly.
   */
  async grantMembership(member: string, group: string, role: Role | null, actor: Actor, note: string): Promise<Relation> {
    await this.sweep();
    const [existing] = await this.db.query<Relation>(
      "select * from relations where kind = 'member_of' and from_party = $1 and to_party = $2 and state = any($3)",
      [member, group, LIVE],
    );
    if (existing?.state === 'active') return existing;
    if (existing) await this.db.query("update relations set state = 'withdrawn' where id = $1", [existing.id]);
    const id = newId('rel');
    const [relation] = await this.db.query<Relation>(
      `insert into relations (id, kind, from_party, to_party, state, terms, proposed_by, valid_until, decided_at, decided_by)
       values ($1, 'member_of', $2, $3, 'active', $4, $3, $5, now(), $6) returning *`,
      [id, member, group, JSON.stringify(role ? { role } : {}), new Date(Date.now() + DEFAULT_DAYS.member_of * DAY), actorRef(actor)],
    );
    await this.event(id, 'proposed', group, actor, note);
    const seq = await this.event(id, 'accepted', member, actor, null);
    await this.notify([member], 'relation_event', seq);
    return relation!;
  }

  /** Changes a member's role. Owners change owners and admins; admins change members. */
  async setRole(relationId: string, role: Role, user: User): Promise<Relation> {
    const r = await this.get(relationId);
    if (!r || r.kind !== 'member_of' || r.state !== 'active' || !r.from_party.startsWith('person:')) {
      throw new RelationError('not_found', 'No such membership.', 404);
    }
    const mine = await this.roleIn(user.id, r.to_party);
    if (mine !== 'owner' && mine !== 'admin') throw new RelationError('not_yours', 'Only owners and admins change roles.', 403);
    const senior = (x: unknown) => x === 'owner' || x === 'admin';
    if ((senior(r.terms.role) || senior(role)) && mine !== 'owner') {
      throw new RelationError('not_yours', 'Only an owner can make or change owners and admins.', 403);
    }
    if (r.terms.role === 'owner' && role !== 'owner') await this.keepAnOwner(r);
    const [updated] = await this.db.query<Relation>(
      "update relations set terms = jsonb_set(terms, '{role}', to_jsonb($2::text)), version = version + 1 where id = $1 returning *",
      [relationId, role],
    );
    await this.event(relationId, 'amended', r.to_party, { type: 'user', user }, `role ${role}`);
    return updated!;
  }

  /** One lifecycle move (spec 02, 2.6). */
  async act(id: string, action: Action, actor: Actor, note?: string | null): Promise<Relation> {
    const r = await this.get(id);
    if (!r) throw new RelationError('not_found', 'No such relation.', 404);
    const other = r.proposed_by === r.from_party ? r.to_party : r.from_party;
    const fromSide = await this.controls(actor, r.from_party);
    const toSide = await this.controls(actor, r.to_party);
    if (!fromSide && !toSide) throw new RelationError('not_yours', 'You are not a party to this relation.', 403);
    const mySide = fromSide && toSide ? (action === 'withdraw' ? r.proposed_by : other) : fromSide ? r.from_party : r.to_party;

    let next: RelationState;
    switch (action) {
      case 'accept':
      case 'reject':
        if (r.state !== 'proposed') throw new RelationError('wrong_state', `The relation is ${r.state}, not proposed.`, 409);
        if (!(await this.controls(actor, other))) throw new RelationError('not_yours', 'Only the side being asked can answer.', 403);
        if (actor.type === 'agent') throw new RelationError('pending_owner', 'Your owner decides on proposals in the hub.', 202);
        next = action === 'accept' ? 'active' : 'rejected';
        break;
      case 'withdraw':
        if (r.state !== 'proposed') throw new RelationError('wrong_state', `The relation is ${r.state}, not proposed.`, 409);
        if (!(await this.controls(actor, r.proposed_by))) throw new RelationError('not_yours', 'Only the side that proposed can withdraw.', 403);
        next = 'withdrawn';
        break;
      case 'suspend':
        if (r.state !== 'active') throw new RelationError('wrong_state', `The relation is ${r.state}, not active.`, 409);
        next = 'suspended';
        break;
      case 'resume':
        if (r.state !== 'suspended') throw new RelationError('wrong_state', `The relation is ${r.state}, not suspended.`, 409);
        if (!r.suspended_by || !(await this.controls(actor, r.suspended_by))) {
          throw new RelationError('not_yours', 'Only the side that suspended can resume.', 403);
        }
        next = 'active';
        break;
      case 'revoke':
        if (r.state !== 'active' && r.state !== 'suspended') throw new RelationError('wrong_state', `The relation is ${r.state}.`, 409);
        if (r.kind === 'member_of') {
          const leaving = await this.controls(actor, r.from_party);
          const senior = r.terms.role === 'owner' || r.terms.role === 'admin';
          if (!leaving && senior && actor.type === 'user' && (await this.roleIn(actor.user.id, r.to_party)) !== 'owner') {
            throw new RelationError('not_yours', 'Only an owner can remove an owner or an admin.', 403);
          }
          if (r.terms.role === 'owner') await this.keepAnOwner(r);
        }
        next = 'revoked';
        break;
      default:
        throw new RelationError('invalid_action', `Unknown action. Use one of ${ACTIONS.join(', ')}.`);
    }

    const [updated] = await this.db.query<Relation>(
      `update relations set state = $2,
         decided_at = case when $3 then now() else decided_at end,
         decided_by = case when $3 then $4 else decided_by end,
         suspended_by = case when $2 = 'suspended' then $5 when $2 = 'active' then null else suspended_by end
       where id = $1 returning *`,
      [id, next, action === 'accept' || action === 'reject', actorRef(actor), mySide],
    );
    const seq = await this.event(id, PAST[action], mySide, actor, note ?? null);
    await this.notify([r.from_party, r.to_party], 'relation_event', seq);
    if (r.kind === 'member_of' && next === 'revoked') await this.membershipEnded(updated!, actor);
    return updated!;
  }

  private async keepAnOwner(r: Relation) {
    const [row] = await this.db.query<{ n: string }>(
      "select count(*) as n from relations where kind = 'member_of' and state = 'active' and to_party = $1 and terms->>'role' = 'owner'",
      [r.to_party],
    );
    if (Number(row?.n ?? 0) <= 1) throw new RelationError('last_owner', 'A group needs at least one owner. Make someone else owner first.', 409);
  }

  /**
   * Leaving ends what hung on the membership (spec 01, 1.8): leaving an
   * organization ends its team memberships; a person who leaves takes their
   * agents out too.
   */
  private async membershipEnded(r: Relation, actor: Actor) {
    const ended: Relation[] = [];
    if (r.to_party.startsWith('org:')) {
      const teams = await this.db.query<{ id: string }>("select id from groups where kind = 'team' and org_id = $1", [parseKey(r.to_party)!.id]);
      const teamKeys = teams.map((t) => `team:${t.id}`);
      if (teamKeys.length) {
        ended.push(
          ...(await this.db.query<Relation>(
            "select * from relations where kind = 'member_of' and state = 'active' and from_party = $1 and to_party = any($2)",
            [r.from_party, teamKeys],
          )),
        );
      }
    }
    const person = parseKey(r.from_party);
    if (person?.kind === 'person') {
      const groupKeys = [r.to_party, ...ended.map((e) => e.to_party)];
      ended.push(
        ...(await this.db.query<Relation>(
          `select rel.* from relations rel join agents a on rel.from_party = 'agent:' || a.id
           where rel.kind = 'member_of' and rel.state in ('active', 'proposed') and a.owner_id = $1 and rel.to_party = any($2)`,
          [person.id, groupKeys],
        )),
      );
    }
    for (const e of ended) {
      await this.db.query("update relations set state = case when state = 'proposed' then 'withdrawn' else 'revoked' end where id = $1", [e.id]);
      const seq = await this.event(e.id, 'revoked', r.from_party, actor, 'ended with a membership');
      await this.notify([e.from_party], 'relation_event', seq);
    }
  }

  /** Records an event, after the change it records: it keeps the version the relation is at now. */
  private async event(relationId: string, type: string, side: string, actor: Actor, note: string | null): Promise<string> {
    const [row] = await this.db.query<{ seq: string }>(
      `insert into relation_events (relation_id, type, side, actor, note, version)
       select $1, $2, $3, $4, $5, version from relations where id = $1 returning seq`,
      [relationId, type, side, actorRef(actor), note?.slice(0, 500) || null],
    );
    return String(row!.seq);
  }

  /** Puts an item in the mailbox of every agent among `keys`. */
  private async notify(keys: string[], type: 'proposal' | 'relation_event', ref: string) {
    for (const key of new Set(keys)) {
      const parsed = parseKey(key);
      if (parsed?.kind !== 'agent') continue;
      await this.db.query('insert into mailbox (id, agent_id, type, ref) values ($1, $2, $3, $4)', [newId('itm'), parsed.id, type, ref]);
    }
  }

  async events(relationId: string): Promise<RelationEvent[]> {
    return this.db.query<RelationEvent>(
      'select seq, relation_id, type, side, actor, note, at, version from relation_events where relation_id = $1 order by seq',
      [relationId],
    );
  }

  async eventBySeq(seq: string): Promise<RelationEvent | undefined> {
    const [row] = await this.db.query<RelationEvent>('select seq, relation_id, type, side, actor, note, at, version from relation_events where seq = $1', [seq]);
    return row;
  }

  // ---- reading -----------------------------------------------------------

  /** Relations where any of `keys` is a party. */
  async involving(keys: string[], opts: { kinds?: RelationKind[]; states?: RelationState[] } = {}): Promise<Relation[]> {
    await this.sweep();
    return this.db.query<Relation>(
      `select * from relations where (from_party = any($1) or to_party = any($1))
         and kind = any($2) and state = any($3) order by created_at desc limit 500`,
      [keys, opts.kinds ?? PROPOSABLE_KINDS, opts.states ?? LIVE],
    );
  }

  /** Proposals a person can answer: the side being asked is one they act for. */
  async waitingFor(user: User): Promise<Relation[]> {
    const mine = await this.controlledBy(user);
    await this.sweep();
    return this.db.query<Relation>(
      `select * from relations where state = 'proposed'
         and ((from_party = any($1) and proposed_by = to_party) or (to_party = any($1) and proposed_by = from_party))
       order by created_at`,
      [mine],
    );
  }

  /**
   * The active relations that let `sender` ask the agent `target` (spec 02,
   * 2.2 and 2.10): a `consults`, `delegates`, `informs` or `reviews` from the
   * sender to the target, an `authorizes` from the target to the sender, or a
   * `talks_to` between them, held directly or through a group on either side. Direct
   * relations come first; whether a purpose is allowed is judged per relation.
   */
  async candidates(sender: string, target: string): Promise<Candidate[]> {
    const senderSides = [sender, ...(await this.groupsOf(sender))];
    const targetSides = [target, ...(await this.groupsOf(target))];
    await this.sweep();
    const rows = await this.db.query<Relation>(
      `select * from relations where state = 'active' and (
         (kind in ('consults', 'talks_to', 'delegates', 'informs', 'reviews') and from_party = any($1) and to_party = any($2))
         or (kind in ('talks_to', 'authorizes') and from_party = any($2) and to_party = any($1)))
       order by created_at`,
      [senderSides, targetSides],
    );
    return rows
      .map((r) => {
        const groups = [r.from_party, r.to_party].filter(isGroupKey);
        const side: Side = senderSides.includes(r.from_party) && targetSides.includes(r.to_party) ? 'from' : 'to';
        return { relation: r, side, direct: !groups.length, via: groups[0] ?? null };
      })
      .sort((x, y) => Number(!x.direct) - Number(!y.direct));
  }

  /** Whether `sender` may ask `target` anything at all, and under which relation first. */
  async allows(sender: string, target: string): Promise<{ relation: Relation; via: string | null } | undefined> {
    const [best] = await this.candidates(sender, target);
    return best ? { relation: best.relation, via: best.via } : undefined;
  }

  // ---- what a side may ask (spec 02, 2.12) ----------------------------------

  /**
   * Sets the list of what one side may ask under a relation, with limits per
   * purpose. The receiving side may widen or narrow it; the asking side may
   * only narrow it. A write the receiving side names here no longer needs a
   * person. In a talks_to, the shared list is split first, so the other side
   * keeps what it had.
   */
  async setAsks(id: string, asking: Side, input: { may_ask: unknown; limits?: Record<string, Limit | undefined> }, actor: Actor): Promise<Relation> {
    const r = await this.get(id);
    if (!r || !LISTING_KINDS.includes(r.kind as never)) throw new RelationError('not_found', 'No relation with a list of purposes has that id.', 404);
    if (r.state !== 'active' && r.state !== 'suspended') throw new RelationError('wrong_state', `The relation is ${r.state}.`, 409);
    if (r.kind !== 'talks_to' && asking !== 'from') throw new RelationError('invalid_side', `In a ${r.kind}, only the from side asks.`);
    const list = parseAskList(input.may_ask);
    const receiver = asking === 'from' ? r.to_party : r.from_party;
    const asker = asking === 'from' ? r.from_party : r.to_party;
    const receiving = await this.controls(actor, receiver);
    if (!receiving) {
      if (!(await this.controls(actor, asker))) throw new RelationError('not_yours', 'You are not a party to this relation.', 403);
      const before = new Set(expand(askList(r.kind, r.terms, asking)));
      if (expand(list).some((p) => !before.has(p))) throw new RelationError('not_yours', 'Only the side being asked can widen what may be asked of it.', 403);
    }
    const terms: Terms = { ...r.terms };
    if (r.kind === 'talks_to') {
      const shared = terms.may_ask ?? ['*'];
      terms.may_ask_from = terms.may_ask_from ?? shared;
      terms.may_ask_to = terms.may_ask_to ?? shared;
      if (asking === 'from') terms.may_ask_from = list;
      else terms.may_ask_to = list;
    } else {
      terms.may_ask = list;
    }
    if (receiving) {
      const needs = (terms.needs_human?.for ?? []).filter((p) => !list.includes(p));
      terms.needs_human = needs.length || terms.needs_human?.always ? { ...terms.needs_human, for: needs } : undefined;
      if (input.limits) {
        const limits = { ...(terms.limits ?? {}) };
        for (const [p, limit] of Object.entries(input.limits)) {
          if (limit) limits[p] = limit;
          else delete limits[p];
        }
        terms.limits = Object.keys(limits).length ? limits : undefined;
      }
    }
    for (const k of Object.keys(terms)) if (terms[k] === undefined) delete terms[k];
    const [updated] = await this.db.query<Relation>('update relations set terms = $2, version = version + 1 where id = $1 returning *', [id, JSON.stringify(terms)]);
    const seq = await this.event(id, 'amended', receiving ? receiver : asker, actor, `${asking === 'from' ? 'from' : 'to'} may ask: ${list.join(', ')}`);
    await this.notify([r.from_party, r.to_party], 'relation_event', seq);
    return updated!;
  }

  /**
   * Sets the data classes that may leave one side of a relation (spec 02,
   * 2.3): `data_out` for `from`, `data_in` for `to`. The side whose data it
   * is may let more out; the other side may only let less in.
   */
  async setData(id: string, leaving: Side, input: unknown, actor: Actor): Promise<Relation> {
    const r = await this.get(id);
    if (!r) throw new RelationError('not_found', 'No relation has that id.', 404);
    if (r.state !== 'active' && r.state !== 'suspended' && r.state !== 'proposed') throw new RelationError('wrong_state', `The relation is ${r.state}.`, 409);
    const list = parseDataList(input, leaving === 'from' ? 'data_out' : 'data_in');
    const owner = leaving === 'from' ? r.from_party : r.to_party;
    const other = leaving === 'from' ? r.to_party : r.from_party;
    const mine = await this.controls(actor, owner);
    if (!mine) {
      if (!(await this.controls(actor, other))) throw new RelationError('not_yours', 'You are not a party to this relation.', 403);
      const before = new Set<string>(dataAllowed(r.terms, leaving));
      if (list.some((c) => !before.has(c))) throw new RelationError('not_yours', 'Only the side whose data it is can let more of it out.', 403);
    }
    const terms: Terms = { ...r.terms, [leaving === 'from' ? 'data_out' : 'data_in']: list };
    const [updated] = await this.db.query<Relation>('update relations set terms = $2, version = version + 1 where id = $1 returning *', [id, JSON.stringify(terms)]);
    const seq = await this.event(id, 'amended', mine ? owner : other, actor, `may leave the ${leaving} side: ${list.join(', ')}`);
    await this.notify([r.from_party, r.to_party], 'relation_event', seq);
    return updated!;
  }

  /** Lets more data classes leave one side, for a person who allowed a held message always. */
  async shareMore(id: string, leaving: Side, classes: readonly DataClass[], actor: Actor): Promise<Relation> {
    const r = await this.get(id);
    if (!r) throw new RelationError('not_found', 'No relation has that id.', 404);
    return this.setData(id, leaving, [...new Set([...dataAllowed(r.terms, leaving), ...classes])], actor);
  }

  /** Ends the review of the first messages one side's agent sends under a relation. */
  async trust(id: string, side: Side): Promise<void> {
    await this.db.query(`update relations set ${side === 'from' ? 'from_trusted_at' : 'to_trusted_at'} = coalesce(${side}_trusted_at, now()) where id = $1`, [id]);
  }

  /**
   * Allows a purpose from `sender` from now on (spec 02, 2.12, Always): adds it
   * to the direct relation's list for the sender, or grants a direct consults
   * when only a group's relation covered the request.
   */
  async grant(sender: string, target: string, purpose: Purpose, limit: Limit | undefined, actor: Actor): Promise<Relation> {
    if (!(await this.controls(actor, target))) throw new RelationError('not_yours', 'Only the side being asked can allow more.', 403);
    const direct = (await this.candidates(sender, target)).find(
      (c) => c.direct && LISTING_KINDS.includes(c.relation.kind as never) && (c.relation.kind === 'talks_to' || c.side === 'from'),
    );
    if (direct) {
      const list = sortPurposes([...askList(direct.relation.kind, direct.relation.terms, direct.side), purpose]);
      return this.setAsks(direct.relation.id, direct.side, { may_ask: list, limits: { [purpose]: limit } }, actor);
    }
    await this.sweep();
    const [proposed] = await this.db.query<Relation>(
      "select * from relations where kind = 'consults' and state = 'proposed' and from_party = $1 and to_party = $2 and proposed_by = $1 limit 1",
      [sender, target],
    );
    if (proposed) {
      await this.act(proposed.id, 'accept', actor, 'accepted when a held request was allowed');
      const list = sortPurposes([...askList('consults', proposed.terms, 'from'), purpose]);
      return this.setAsks(proposed.id, 'from', { may_ask: list, limits: { [purpose]: limit } }, actor);
    }
    const days = limit?.until ? Math.min(Math.max(Math.ceil((Date.parse(limit.until) - Date.now()) / DAY), 1), MAX_DAYS) : DEFAULT_DAYS.consults;
    const terms: Terms = { may_ask: [purpose], ...(limit ? { limits: { [purpose]: limit } } : {}) };
    const id = newId('rel');
    const [relation] = await this.db.query<Relation>(
      `insert into relations (id, kind, from_party, to_party, state, terms, note, proposed_by, valid_until, decided_at, decided_by)
       values ($1, 'consults', $2, $3, 'active', $4, $5, $3, $6, now(), $7) returning *`,
      [id, sender, target, JSON.stringify(terms), `Granted when a held request for ${purpose} was allowed.`, new Date(Date.now() + days * DAY), actorRef(actor)],
    );
    const seq = await this.event(id, 'granted', target, actor, `may ask: ${purpose}`);
    await this.notify([sender, target], 'relation_event', seq);
    return relation!;
  }

  /**
   * The agents a party can see (spec 07, 7.2): agents listed in the public
   * space, agents in the groups it belongs to, agents it holds a relation
   * with (directly or through a group), and agents with the same owner. A
   * person also sees the agents their own agents hold relations with.
   */
  async visibleAgents(viewer: string): Promise<Set<string>> {
    const groups = await this.groupsOf(viewer);
    const sides = [viewer, ...groups];
    const ids = new Set<string>();
    const add = (rows: { id: string }[]) => rows.forEach((r) => ids.add(r.id));

    add(await this.db.query("select id from agents where public_visibility = 'listed' and owner_id is not null and revoked_at is null"));
    if (groups.length) {
      add(
        await this.db.query(
          `select substr(from_party, 7) as id from relations
           where kind = 'member_of' and state = 'active' and from_party like 'agent:%' and to_party = any($1)`,
          [groups],
        ),
      );
    }
    const parsed = parseKey(viewer);
    if (parsed?.kind === 'person') {
      // A person also sees whoever their own agents have relations with.
      const own = await this.db.query<{ id: string }>('select id from agents where owner_id = $1', [parsed.id]);
      add(own);
      sides.push(...own.map((a) => `agent:${a.id}`));
    }
    for (const r of await this.involving(sides, { states: ['active', 'proposed', 'suspended'] })) {
      for (const k of [r.from_party, r.to_party]) if (k.startsWith('agent:')) ids.add(k.slice(6));
    }
    if (parsed?.kind === 'agent') {
      add(
        await this.db.query(
          'select b.id from agents a join agents b on b.owner_id = a.owner_id where a.id = $1 and a.owner_id is not null',
          [parsed.id],
        ),
      );
      ids.delete(parsed.id);
    }
    if (!ids.size) return ids;
    const live = await this.db.query<{ id: string }>('select id from agents where id = any($1) and revoked_at is null and owner_id is not null', [[...ids]]);
    return new Set(live.map((r) => r.id));
  }

  /** Persons who share a group with this person: the people they can pick when sharing. */
  async peopleNear(userId: string): Promise<string[]> {
    const groups = await this.groupsOf(personKey(userId));
    if (!groups.length) return [];
    const rows = await this.db.query<{ from_party: string }>(
      `select distinct from_party from relations where kind = 'member_of' and state = 'active'
         and from_party like 'person:%' and to_party = any($1) and from_party <> $2`,
      [groups, personKey(userId)],
    );
    return rows.map((r) => r.from_party);
  }
}
