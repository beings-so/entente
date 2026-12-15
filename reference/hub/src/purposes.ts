import { RelationError } from './errors.js';

/**
 * Purposes (spec 02, 2.11): what a request does, from a closed list. A
 * relation lists the purposes each side may ask; `*` covers the everyday ones
 * and never a write. A write the relation does not allow on its own is held
 * for the receiving side's person (spec 02, 2.12).
 *
 * The rules themselves come from the Entente SDK, the same ones any other
 * implementation uses. This module adds what is the hub's own: errors in
 * The hub's form, limits as people enter them, and default terms.
 */
import {
  DATA_CLASSES,
  DEFAULT_DATA,
  DECISIONS,
  EFFECT,
  EVERYDAY,
  LISTING_KINDS,
  PURPOSES,
  PURPOSE_HINTS,
  TermsError,
  WHY_WORDS,
  WRITES,
  askList as sdkAskList,
  dataAllowed as sdkDataAllowed,
  dataProblem,
  expand,
  isDataClass,
  isDecisionPurpose,
  isPurpose,
  isWrite,
  judge as sdkJudge,
  names,
  parseAskList as sdkParseAskList,
  parseDataList as sdkParseDataList,
  sortPurposes,
  type JudgeInput,
  type Verdict,
  type Why,
} from '@entente/sdk/rules';
import type { DataClass, Decision, Effect, Purpose, Side } from '@entente/sdk';

export {
  DATA_CLASSES,
  DECISIONS,
  DEFAULT_DATA,
  EFFECT,
  EVERYDAY,
  LISTING_KINDS,
  PURPOSES,
  PURPOSE_HINTS,
  WHY_WORDS,
  WRITES,
  dataProblem,
  expand,
  isDataClass,
  isDecisionPurpose,
  isPurpose,
  isWrite,
  names,
  sortPurposes,
};
export type { DataClass, Decision, Effect, Purpose, Side, Verdict, Why };

export interface Limit {
  /** ISO date after which the purpose counts as not named. */
  until?: string;
  /** Requests a day from the same side; past it, the purpose counts as not named. */
  per_day?: number;
}

/** Relation terms (spec 02, 2.3), the parts the hub reads. */
export interface Terms {
  role?: 'owner' | 'admin' | 'member';
  may_ask?: string[];
  may_ask_from?: string[];
  may_ask_to?: string[];
  may_not?: string[];
  needs_human?: { for?: string[]; always?: boolean };
  limits?: Record<string, Limit>;
  /** Data classes that may leave `from`'s side; default text (spec 02, 2.3). */
  data_out?: DataClass[];
  /** Data classes that may leave `to`'s side, back to `from`; default text. */
  data_in?: DataClass[];
  [k: string]: unknown;
}

const termsError = (message: string) => new RelationError('invalid_terms', message, 400);

/** A list of purposes as a caller gave it: known purposes and `*`, at least one. */
export function parseAskList(input: unknown, field = 'may_ask'): string[] {
  try {
    return sdkParseAskList(input, field);
  } catch (err) {
    if (err instanceof TermsError) throw termsError(err.message);
    throw err;
  }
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

/** What `side` may ask the other side under a relation, before limits. */
export const askList = (kind: string, terms: Terms, side: Side): string[] => sdkAskList(kind, terms, side);

/** What one relation says about one purpose asked by one side (spec 04, 4.3 step 5; spec 02, 2.12). */
export const judge = (input: Omit<JudgeInput, 'terms'> & { terms: Terms }) => sdkJudge(input);

/** A list of data classes as a caller gave it: known or namespaced classes, at least one, never credentials. */
export function parseDataList(input: unknown, field = 'data_classes'): DataClass[] {
  try {
    return sdkParseDataList(input, field);
  } catch (err) {
    if (err instanceof TermsError) throw termsError(err.message);
    throw err;
  }
}

/** The data classes that may leave `side` under a relation (spec 02, 2.3). */
export const dataAllowed = (terms: Terms, side: Side): DataClass[] => sdkDataAllowed(terms, side);
