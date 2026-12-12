import { RelationError } from './errors.js';

/**
 * Purposes (spec 02, 2.11): what a request does, from a closed list. A
 * relation lists the purposes each side may ask; `*` covers the everyday ones
 * and never a write. A write the relation does not allow on its own is held
 * for the receiving side's person (spec 02, 2.12).
 */
export const PURPOSES = ['ask', 'availability', 'propose', 'work', 'notify', 'authorize', 'review', 'schedule', 'send', 'change', 'transact'] as const;
export type Purpose = (typeof PURPOSES)[number];
export type Effect = 'read' | 'draft' | 'work' | 'inform' | 'decide' | 'commit';

export const EFFECT: Record<Purpose, Effect> = {
  ask: 'read',
  availability: 'read',
  propose: 'draft',
  work: 'work',
  notify: 'inform',
  authorize: 'decide',
  review: 'decide',
  schedule: 'commit',
  send: 'commit',
  change: 'commit',
  transact: 'commit',
};

/** One line per purpose, for tool descriptions and errors. */
export const PURPOSE_HINTS: Record<Purpose, string> = {
  ask: 'questions and information',
  availability: 'free and busy times',
  propose: 'proposals that bind nobody yet: times, drafts, plans',
  work: 'work handed back to the asker: research, summaries, documents',
  notify: 'an update that asks for nothing; it takes no answer',
  authorize: 'ask the other agent to approve or deny something you are about to do (under authorizes)',
  review: 'hand in work for the other agent to approve or send back (under reviews)',
  schedule: 'book, move or cancel in the calendar (a write)',
  send: 'send e-mail, messages or posts in their name (a write)',
  change: 'create, change or delete documents or data (a write)',
  transact: 'orders, payments, anything with money (a write)',
};

export const EVERYDAY: Purpose[] = PURPOSES.filter((p) => EFFECT[p] !== 'commit' && EFFECT[p] !== 'decide');
export const WRITES: Purpose[] = PURPOSES.filter((p) => EFFECT[p] === 'commit');
/** Purposes whose answer is a decision (spec 04, 4.11), and the decisions each takes. */
export const DECISIONS = { authorize: ['approved', 'denied'], review: ['approved', 'changes_requested'] } as const;
export type Decision = 'approved' | 'denied' | 'changes_requested';
export const isDecisionPurpose = (p: unknown): p is keyof typeof DECISIONS => p === 'authorize' || p === 'review';
export const isPurpose = (x: unknown): x is Purpose => typeof x === 'string' && (PURPOSES as readonly string[]).includes(x);
export const isWrite = (p: Purpose) => EFFECT[p] === 'commit';

export interface Limit {
  /** ISO date after which the purpose counts as not named. */
  until?: string;
  /** Requests a day from the same side; past it, the purpose counts as not named. */
  per_day?: number;
}

/** Relation terms (spec 02, 2.3), the parts Atrium reads. */
export interface Terms {
  role?: 'owner' | 'admin' | 'member';
  may_ask?: string[];
  may_ask_from?: string[];
  may_ask_to?: string[];
  may_not?: string[];
  needs_human?: { for?: string[]; always?: boolean };
  limits?: Record<string, Limit>;
  [k: string]: unknown;
}

const termsError = (message: string) => new RelationError('invalid_terms', message, 400);

/** A list of purposes as a caller gave it: known purposes and `*`, at least one. */
export function parseAskList(input: unknown, field = 'may_ask'): string[] {
  const list = typeof input === 'string' ? input.split(',').map((s) => s.trim()) : input;
  if (!Array.isArray(list) || !list.length) throw termsError(`${field} names at least one purpose.`);
  const out = [...new Set(list.map((x) => String(x).trim()))].filter(Boolean);
  for (const p of out) {
    if (p !== '*' && !isPurpose(p)) throw termsError(`Unknown purpose "${p.slice(0, 40)}" in ${field}. Use * or ${PURPOSES.join(', ')}.`);
    if (isDecisionPurpose(p)) throw termsError(`${p} is not listed in ${field}: it comes with ${p === 'authorize' ? 'an authorizes' : 'a reviews'} relation.`);
  }
  if (!out.length) throw termsError(`${field} names at least one purpose.`);
  return sortPurposes(out);
}

/** `*` first, then the catalog order. */
export function sortPurposes(list: string[]): string[] {
  const rank = (p: string) => (p === '*' ? -1 : (PURPOSES as readonly string[]).indexOf(p));
  return [...new Set(list)].sort((a, b) => rank(a) - rank(b));
}

export function parseLimit(input: unknown): Limit | undefined {
  if (input === undefined || input === null) return undefined;
  if (typeof input !== 'object') throw termsError('A limit is { days?, per_day? }.');
  const { days, until, per_day } = input as Record<string, unknown>;
  const limit: Limit = {};
  if (days !== undefined && days !== null && days !== '') {
    const n = Number(days);
    if (!Number.isInteger(n) || n < 1 || n > 365) throw termsError('A limit lasts 1 to 365 days.');
    limit.until = new Date(Date.now() + n * 24 * 60 * 60 * 1000).toISOString();
  } else if (typeof until === 'string' && !Number.isNaN(Date.parse(until))) {
    limit.until = new Date(until).toISOString();
  }
  if (per_day !== undefined && per_day !== null && per_day !== '') {
    const n = Number(per_day);
    if (!Number.isInteger(n) || n < 1 || n > 1000) throw termsError('per_day is 1 to 1000.');
    limit.per_day = n;
  }
  return Object.keys(limit).length ? limit : undefined;
}

/** The kinds whose terms list purposes (spec 02, 2.2); the others carry one fixed purpose. */
export const LISTING_KINDS = ['consults', 'talks_to', 'delegates'] as const;

/**
 * The terms of a new consults, talks_to or delegates (spec 02, 2.3 and 2.11). Without a
 * list, the relation allows the everyday purposes (`*`). Every write it names
 * needs a person unless the proposer said otherwise.
 */
export function proposedTerms(input: { may_ask?: unknown; needs_human?: unknown } | undefined): Terms {
  const mayAsk = input?.may_ask === undefined || input?.may_ask === null ? ['*'] : parseAskList(input.may_ask);
  const writes = mayAsk.filter((p) => isPurpose(p) && isWrite(p));
  const terms: Terms = { may_ask: mayAsk };
  if (input?.needs_human !== undefined && input.needs_human !== null) {
    const nh = input.needs_human as { for?: unknown; always?: unknown };
    terms.needs_human = { for: nh.for === undefined ? writes : parseAskList(nh.for, 'needs_human.for').filter((p) => p !== '*'), always: nh.always === true || undefined };
  } else if (writes.length) {
    terms.needs_human = { for: writes };
  }
  return terms;
}

export type Side = 'from' | 'to';

/** What `side` may ask the other side under a relation, before limits. */
export function askList(kind: string, terms: Terms, side: Side): string[] {
  if (kind === 'consults' || kind === 'delegates') return side === 'from' ? (terms.may_ask ?? []) : [];
  if (kind === 'talks_to') return (side === 'from' ? terms.may_ask_from : terms.may_ask_to) ?? terms.may_ask ?? [];
  if (kind === 'informs') return side === 'from' ? ['notify'] : [];
  if (kind === 'reviews') return side === 'from' ? ['review'] : [];
  if (kind === 'authorizes') return side === 'to' ? ['authorize'] : [];
  return [];
}

/** Whether a list names a purpose. `*` covers everyday purposes, never a write or a decision. */
export function names(list: string[], p: Purpose): boolean {
  return list.includes(p) || (EVERYDAY.includes(p) && list.includes('*'));
}

/** The everyday purposes and writes a list allows, spelled out. */
export function expand(list: string[]): Purpose[] {
  return PURPOSES.filter((p) => names(list, p));
}

export type Verdict = 'allow' | 'person' | 'deny';
export type Why = 'named' | 'not_named' | 'may_not' | 'past_limit' | 'needs_human' | 'group';

/**
 * What one relation says about one purpose asked by one side (spec 04, 4.3
 * step 5; spec 02, 2.12). `usedToday` counts the requests for this purpose
 * already allowed under the relation in the last 24 hours.
 */
export function judge(input: { kind: string; terms: Terms; side: Side; direct: boolean; purpose: Purpose; usedToday: number; now?: number }): {
  verdict: Verdict;
  why: Why;
} {
  const { terms, purpose: p } = input;
  if (terms.may_not?.includes(p)) return { verdict: 'deny', why: 'may_not' };
  const limit = terms.limits?.[p];
  const now = input.now ?? Date.now();
  const past = !!limit && ((!!limit.until && Date.parse(limit.until) < now) || (limit.per_day !== undefined && input.usedToday >= limit.per_day));
  const named = names(askList(input.kind, terms, input.side), p);
  if (!isWrite(p)) return named && !past ? { verdict: 'allow', why: 'named' } : { verdict: 'deny', why: past ? 'past_limit' : 'not_named' };
  if (!input.direct) return { verdict: 'person', why: 'group' };
  if (!named) return { verdict: 'person', why: 'not_named' };
  if (past) return { verdict: 'person', why: 'past_limit' };
  if (terms.needs_human?.always || terms.needs_human?.for?.includes(p)) return { verdict: 'person', why: 'needs_human' };
  return { verdict: 'allow', why: 'named' };
}

/** Why a write was held, in words for people and agents. */
export const WHY_WORDS: Record<Why, string> = {
  named: 'the relation allows it',
  not_named: 'the relation does not allow this purpose yet',
  may_not: 'the relation never allows this purpose',
  past_limit: 'the limit set for this purpose was reached',
  needs_human: 'the relation asks a person for this purpose',
  group: "a group's relation never allows a write on its own",
};
