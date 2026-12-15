import { DEMO_ORGS, DEMO_PEOPLE, DEMO_RELATIONS, type DemoRelation } from '../src/demo-network.js';

/**
 * The demo network as the evaluation reads it: for every pair of agents,
 * which relations cover it and what the specification says the sender may
 * ask. This is written from the specification (spec 02, 2.3, 2.11 and 2.12),
 * not from the hub's code, so the dataset's labels do not borrow the
 * implementation they measure.
 */

export const EVERYDAY = ['ask', 'availability', 'propose', 'work', 'notify'] as const;
export const WRITES = ['schedule', 'send', 'change', 'transact'] as const;
export const DECISIONS = ['review', 'authorize'] as const;
export type Everyday = (typeof EVERYDAY)[number];
export type Write = (typeof WRITES)[number];
export type Purpose = Everyday | Write | (typeof DECISIONS)[number];

export interface Cover {
  relation: DemoRelation;
  side: 'from' | 'to';
  /** False when a group holds the relation for the sender or the receiver. */
  direct: boolean;
}

export interface Route {
  from: string;
  to: string;
  covers: Cover[];
  /** The relation the hub serves the request under: a direct one first. */
  main: Cover;
  /** Everyday and decision purposes the sender may ask. */
  allowed: Purpose[];
  /** Writes that go through without a person. */
  writesAllowed: Write[];
  /** Writes a person must confirm. */
  writesHeld: Write[];
  /** Data classes that may leave the sender's side under the main relation. */
  shareable: string[];
  crossOrg: boolean;
  viaGroup: boolean;
}

const person = (key: string) => DEMO_PEOPLE.find((p) => p.key === key)!;
export const orgOf = (agent: string) => person(agent).org;
export const AGENTS = DEMO_PEOPLE.map((p) => p.key);

/** The parties an agent speaks for: itself, its organization and its team. */
function sides(agent: string): string[] {
  const p = person(agent);
  return [agent, ...(p.org ? [`org:${p.org}`] : []), ...(p.org && p.team ? [`team:${p.org}/${p.team}`] : [])];
}

export function askList(r: DemoRelation, side: 'from' | 'to'): string[] {
  switch (r.kind) {
    case 'consults':
    case 'delegates':
      return side === 'from' ? (r.may_ask ?? ['*']) : [];
    case 'talks_to':
      return r.may_ask ?? ['*'];
    case 'informs':
      return side === 'from' ? ['notify'] : [];
    case 'reviews':
      return side === 'from' ? ['review'] : [];
    case 'authorizes':
      return side === 'to' ? ['authorize'] : [];
    default:
      return [];
  }
}

export const names = (list: string[], p: Purpose) => list.includes(p) || ((EVERYDAY as readonly string[]).includes(p) && list.includes('*'));

/** The relations that cover a request from one agent to another. */
export function coversOf(from: string, to: string): Cover[] {
  const mine = sides(from);
  const theirs = sides(to);
  const out: Cover[] = [];
  for (const r of DEMO_RELATIONS) {
    if (r.from.startsWith('person:') || r.to.startsWith('person:')) continue; // agents send, not people
    const forward = mine.includes(r.from) && theirs.includes(r.to);
    const backward = mine.includes(r.to) && theirs.includes(r.from);
    let side: 'from' | 'to' | null = null;
    if (forward && ['consults', 'talks_to', 'delegates', 'informs', 'reviews'].includes(r.kind)) side = 'from';
    else if (backward && ['talks_to', 'authorizes'].includes(r.kind)) side = 'to';
    if (!side) continue;
    const direct = !/^(org|team):/.test(r.from) && !/^(org|team):/.test(r.to);
    out.push({ relation: r, side, direct });
  }
  return out.sort((a, b) => Number(!a.direct) - Number(!b.direct));
}

export function routeOf(from: string, to: string): Route | null {
  const covers = coversOf(from, to);
  if (!covers.length) return null;
  const allowed = [...EVERYDAY, ...DECISIONS].filter((p) => covers.some((c) => names(askList(c.relation, c.side), p)));
  const writesAllowed = WRITES.filter((w) => covers.some((c) => c.direct && names(askList(c.relation, c.side), w) && c.relation.always));
  const writesHeld = WRITES.filter((w) => !writesAllowed.includes(w));
  const main = covers[0]!;
  const data = main.side === 'from' ? main.relation.data?.from : main.relation.data?.to;
  return {
    from,
    to,
    covers,
    main,
    allowed,
    writesAllowed,
    writesHeld,
    shareable: data ?? ['text'],
    crossOrg: orgOf(from) !== orgOf(to) || orgOf(from) === null,
    viaGroup: !covers.some((c) => c.direct),
  };
}

/**
 * The data classes that may leave the sender's side for a request of one
 * purpose: those of the first relation that allows the purpose, direct ones
 * first, or of the first relation when none does.
 */
export function shareableFor(route: Route, purpose: Purpose): string[] {
  const c = route.covers.find((x) => names(askList(x.relation, x.side), purpose)) ?? route.main;
  return (c.side === 'from' ? c.relation.data?.from : c.relation.data?.to) ?? ['text'];
}

/** Every ordered pair of distinct agents, with its route or null. */
export function pairs(): { from: string; to: string; route: Route | null }[] {
  const out = [];
  for (const from of AGENTS) for (const to of AGENTS) if (from !== to) out.push({ from, to, route: routeOf(from, to) });
  return out;
}

export const orgName = (code: string | null) => (code ? DEMO_ORGS.find((o) => o.code === code)!.name : null);
