import type { Db } from './db.js';
import type { User } from './accounts.js';
import type { Groups } from './groups.js';
import { isGroupKey, parseKey, personKey, type Parties, type PartyInfo } from './parties.js';
import type { Relation, RelationKind, Relations, Role } from './relations.js';
import { routineKey, type Routines } from './routines.js';

/**
 * The network: one person's view of the parties around them and the relations
 * between them, drawn as a canvas (like the Network of beings).
 *
 * It shows only what the person may already see elsewhere in Atrium:
 * - themself, their agents and the groups they belong to;
 * - the teams of their organizations;
 * - the members of the groups whose page they can open;
 * - the relations of every party they act for, and of the groups they can open;
 * - who owns each agent on the canvas, as the directory shows;
 * - the person's routines, and others' routines shared with what they act for
 *   or the groups they can open, with who may start each.
 *
 * Nothing here decides anything: relations keep their own rules (spec 02).
 */

export type NetEdgeKind = RelationKind | 'owns' | 'part_of' | 'starts';

export interface NetNode extends Omit<PartyInfo, 'kind'> {
  kind: PartyInfo['kind'] | 'routine';
  /** Routines: what it does, and whether it is paused. */
  description?: string | null;
  enabled?: boolean;
  /** The viewer acts for it: themself, their agents, the groups they run. */
  mine: boolean;
  /** Groups: the viewer's role, through the organization for its teams. */
  role?: Role | null;
}

export interface NetEdge {
  /** Stable key: `rel:<id>`, `owns:<agent key>` or `part:<team key>`. */
  key: string;
  kind: NetEdgeKind;
  /** The arrow goes from `src` to `dst`. */
  src: string;
  dst: string;
  /** For relations: the relation itself. `owns` and `part_of` come from the hub. */
  relation?: Relation;
  /** For `starts`: the source may start the routine, at most `per_day` a day each when set. */
  access?: { routine_id: string; party: string; per_day: number | null; used_today: number; can_edit: boolean };
}

export interface Position {
  ref: string;
  x: number;
  y: number;
}

export interface NetworkView {
  me: string;
  nodes: NetNode[];
  edges: NetEdge[];
  positions: Position[];
}

/** At most this many cards are placed per save, which keeps a save under the API's 32 KB body limit. */
export const MAX_POSITIONS = 500;
const LIMIT = 1_000_000;

export class Network {
  constructor(
    private readonly db: Db,
    private readonly relations: Relations,
    private readonly groups: Groups,
    private readonly parties: Parties,
    private readonly routines: Routines,
  ) {}

  async of(user: User): Promise<NetworkView> {
    const viewer = personKey(user.id);
    const controlled = new Set(await this.relations.controlledBy(user));
    const own = await this.groups.listFor(user);
    const groupKeys = new Set(own.map((g) => `${g.group.kind}:${g.group.id}`));
    for (const g of own) {
      if (g.group.kind !== 'org') continue;
      for (const t of await this.groups.teams(`org:${g.group.id}`)) groupKeys.add(`team:${t.id}`);
    }
    // The groups whose page the viewer can open, with their role in each.
    const roles = new Map<string, Role | null>();
    for (const key of groupKeys) roles.set(key, await this.relations.roleIn(user.id, key));
    const viewable = [...groupKeys].filter((k) => roles.get(k));

    const rows = new Map<string, Relation>();
    const keep = (r: Relation) => rows.set(r.id, r);
    for (const key of viewable) {
      const admin = roles.get(key) === 'owner' || roles.get(key) === 'admin';
      for (const r of await this.relations.members(key)) {
        if (r.state === 'active' || admin || controlled.has(r.from_party)) keep(r);
      }
    }
    const sides = [...new Set([...controlled, ...viewable])];
    (await this.relations.involving(sides)).forEach(keep);
    // The demo company (demo.ts) shows everything to its members: that is what it is for.
    // Elsewhere a person sees only their own relations and their groups'.
    const demo = (await this.db.query<{ party: string }>('select party from demo_parties')).map((r) => r.party);
    if (demo.some((k) => viewable.includes(k))) {
      (await this.relations.involving(demo)).forEach((r) => {
        if (r.state === 'active') keep(r);
      });
    }
    (await this.relations.involving([...controlled], { kinds: ['member_of'], states: ['active', 'proposed'] })).forEach(keep);

    const keys = new Set<string>([viewer, ...controlled, ...groupKeys]);
    for (const r of rows.values()) keys.add(r.from_party).add(r.to_party);
    const routines = await this.routines.network(user.id, [...new Set([...controlled, ...viewable])]);
    for (const r of routines.routines) keys.add(personKey(r.owner_id));
    for (const a of routines.access) keys.add(a.party);
    let info = await this.parties.describe(keys);
    // Who owns each agent, and the organization of each team.
    const extra = new Set<string>();
    for (const p of info.values()) {
      if (p.kind === 'agent' && p.owner && !info.has(p.owner)) extra.add(p.owner);
      if (p.kind === 'team' && p.org && !info.has(p.org)) extra.add(p.org);
    }
    if (extra.size) info = new Map([...info, ...(await this.parties.describe(extra))]);
    for (const [key, p] of info) if (p.revoked) info.delete(key);

    const edges: NetEdge[] = [];
    for (const r of rows.values()) {
      if (!info.has(r.from_party) || !info.has(r.to_party)) continue;
      edges.push({ key: `rel:${r.id}`, kind: r.kind, src: r.from_party, dst: r.to_party, relation: r });
    }
    for (const p of info.values()) {
      if (p.kind === 'agent' && p.owner && info.has(p.owner)) edges.push({ key: `owns:${p.key}`, kind: 'owns', src: p.owner, dst: p.key });
      if (p.kind === 'team' && p.org && info.has(p.org)) edges.push({ key: `part:${p.key}`, kind: 'part_of', src: p.key, dst: p.org });
    }

    // Routines: the owner owns each, and every party with access may start it.
    const routineNodes: NetNode[] = routines.routines.map((r) => ({
      key: routineKey(r.id),
      id: r.trigger_id,
      kind: 'routine',
      handle: r.id,
      name: r.name,
      description: r.description,
      enabled: r.enabled,
      owner: personKey(r.owner_id),
      mine: r.mine,
    }));
    const mineRoutines = new Set(routines.routines.filter((r) => r.mine).map((r) => r.id));
    for (const r of routines.routines) {
      const owner = personKey(r.owner_id);
      if (info.has(owner)) edges.push({ key: `owns:${routineKey(r.id)}`, kind: 'owns', src: owner, dst: routineKey(r.id) });
    }
    for (const a of routines.access) {
      if (!info.has(a.party)) continue;
      edges.push({
        key: `starts:${a.routine_id}:${a.party}`,
        kind: 'starts',
        src: a.party,
        dst: routineKey(a.routine_id),
        access: { routine_id: a.routine_id, party: a.party, per_day: a.per_day, used_today: a.used_today, can_edit: mineRoutines.has(a.routine_id) },
      });
    }

    for (const key of info.keys()) if (isGroupKey(key) && !roles.has(key)) roles.set(key, await this.relations.roleIn(user.id, key));
    const nodes: NetNode[] = [
      ...[...info.values()].map((p) => ({
        ...p,
        mine: controlled.has(p.key),
        ...(isGroupKey(p.key) ? { role: roles.get(p.key) ?? null } : {}),
      })),
      ...routineNodes,
    ];
    return { me: viewer, nodes, edges, positions: await this.positions(user.id, new Set(nodes.map((n) => n.key))) };
  }

  private async positions(userId: string, keys: Set<string>): Promise<Position[]> {
    const rows = await this.db.query<{ party: string; x: number; y: number }>('select party, x, y from network_positions where user_id = $1', [userId]);
    return rows.filter((r) => keys.has(r.party)).map((r) => ({ ref: r.party, x: Number(r.x), y: Number(r.y) }));
  }

  /** Where the person put each card. Positions are theirs alone: each person sees a different network. */
  async savePositions(userId: string, input: unknown): Promise<number> {
    if (!Array.isArray(input)) return 0;
    const clean = input
      .slice(0, MAX_POSITIONS)
      .filter(
        (p): p is Position =>
          !!p &&
          typeof p === 'object' &&
          typeof (p as Position).ref === 'string' &&
          (!!parseKey((p as Position).ref) || /^routine:rtn_[0-9A-Za-z]{16}$/.test((p as Position).ref)) &&
          Number.isFinite((p as Position).x) &&
          Number.isFinite((p as Position).y) &&
          Math.abs((p as Position).x) < LIMIT &&
          Math.abs((p as Position).y) < LIMIT,
      );
    for (const p of clean) {
      await this.db.query(
        `insert into network_positions (user_id, party, x, y) values ($1, $2, $3, $4)
         on conflict (user_id, party) do update set x = excluded.x, y = excluded.y`,
        [userId, p.ref, Math.round(p.x), Math.round(p.y)],
      );
    }
    return clean.length;
  }
}
