/**
 * Entente's rules as pure functions: which purposes exist and what they do,
 * what each side of a relation may ask, whether a request is allowed, held
 * for a person or refused, which decisions close a task, and which data may
 * leave each side.
 *
 * They follow the specification (02, 2.2, 2.3, 2.11 and 2.12; 04, 4.3 and
 * 4.11), and the
 * cases in `protocol/sdk/cases/rules.json` test them, the same cases the
 * Python SDK runs. A hub uses them to enforce relations; an agent uses them
 * to know, before it asks, what will happen.
 */
import type { DataClass, Decision, DecisionPurpose, Effect, ListablePurpose, Module, ProposableKind, Purpose, RelationKind, ReplyState, Side, Terms, Vocabulary, WritePurpose } from './schema.js';

/** Every purpose, in the specification's order. */
export const PURPOSES = ['ask', 'availability', 'propose', 'work', 'notify', 'authorize', 'review', 'schedule', 'send', 'change', 'transact'] as const satisfies readonly Purpose[];

/** What each purpose does to the receiving side. */
export const EFFECT: Readonly<Record<Purpose, Effect>> = {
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

/** One line per purpose, for people and for an agent choosing one. */
export const PURPOSE_HINTS: Readonly<Record<Purpose, string>> = {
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

/** The purposes `*` covers. */
export const EVERYDAY: readonly Purpose[] = PURPOSES.filter((p) => EFFECT[p] !== 'commit' && EFFECT[p] !== 'decide');
/** The purposes that commit the receiving side. Always named one by one. */
export const WRITES: readonly WritePurpose[] = PURPOSES.filter((p): p is WritePurpose => EFFECT[p] === 'commit');
/** The decisions each decision purpose takes. */
export const DECISIONS: Readonly<Record<DecisionPurpose, readonly Decision[]>> = {
  authorize: ['approved', 'denied'],
  review: ['approved', 'changes_requested'],
};

/** Every relation kind (spec 02, 2.2). */
export const RELATION_KINDS = [
  'consults',
  'talks_to',
  'delegates',
  'represents',
  'authorizes',
  'informs',
  'audits',
  'reviews',
  'hands_off',
  'transacts',
  'member_of',
  'custom',
] as const satisfies readonly RelationKind[];

/** The modules of Entente and the kinds each brings (spec 12, 12.4). `member_of` comes with groups and with rooms. */
export const MODULES: Readonly<Record<Module, readonly RelationKind[]>> = {
  core: ['consults', 'talks_to', 'informs'],
  decisions: ['authorizes', 'reviews'],
  delegation: ['delegates'],
  representation: ['represents'],
  groups: ['member_of'],
  rooms: ['member_of'],
  commerce: ['transacts'],
  handoff: ['hands_off'],
  audit: ['audits'],
  custom: ['custom'],
  profiles: [],
};

/**
 * Whether a party that declares `modules` supports `kind` (spec 12, 12.4).
 * A party that declares none is known to support `core` only. Unknown module
 * names are ignored.
 */
export function kindSupported(kind: string, modules: readonly string[] | null | undefined): boolean {
  const declared = modules?.length ? modules : ['core'];
  return declared.some((m) => (MODULES[m as Module] as readonly string[] | undefined)?.includes(kind) ?? false);
}

/** The kinds an agent proposes through the MCP binding. */
export const PROPOSABLE_KINDS = ['consults', 'talks_to', 'delegates', 'informs', 'reviews', 'authorizes'] as const satisfies readonly ProposableKind[];

/** The kinds whose terms list purposes in `may_ask`; the others carry one fixed purpose or none. */
export const LISTING_KINDS = ['consults', 'talks_to', 'delegates'] as const satisfies readonly RelationKind[];

/** The fixed purpose of a kind that carries one, and the side that may ask it. */
export const FIXED_PURPOSE: Readonly<Partial<Record<RelationKind, { purpose: Purpose; side: Side }>>> = {
  informs: { purpose: 'notify', side: 'from' },
  reviews: { purpose: 'review', side: 'from' },
  authorizes: { purpose: 'authorize', side: 'to' },
};

export const isPurpose = (x: unknown): x is Purpose => typeof x === 'string' && (PURPOSES as readonly string[]).includes(x);
export const isWrite = (p: Purpose): p is WritePurpose => EFFECT[p] === 'commit';
export const isDecisionPurpose = (p: unknown): p is DecisionPurpose => p === 'authorize' || p === 'review';
export const isEveryday = (p: Purpose) => EVERYDAY.includes(p);

/** A list of purposes that breaks the rules of `may_ask`. */
export class TermsError extends Error {
  override name = 'TermsError';
}

/**
 * Reads a `may_ask` list as a caller gave it (an array, or a comma-separated
 * string): known purposes and `*`, at least one, no decision purpose. Returns
 * it without repeats, `*` first, then in the specification's order.
 */
export function parseAskList(input: unknown, field = 'may_ask'): ('*' | ListablePurpose)[] {
  const list = typeof input === 'string' ? input.split(',').map((s) => s.trim()) : input;
  if (!Array.isArray(list) || !list.length) throw new TermsError(`${field} names at least one purpose.`);
  const out = [...new Set(list.map((x) => String(x).trim()))].filter(Boolean);
  for (const p of out) {
    if (p !== '*' && !isPurpose(p)) throw new TermsError(`Unknown purpose "${p.slice(0, 40)}" in ${field}. Use * or ${PURPOSES.join(', ')}.`);
    if (isDecisionPurpose(p)) throw new TermsError(`${p} is not listed in ${field}: it comes with ${p === 'authorize' ? 'an authorizes' : 'a reviews'} relation.`);
  }
  if (!out.length) throw new TermsError(`${field} names at least one purpose.`);
  return sortPurposes(out) as ('*' | ListablePurpose)[];
}

/** `*` first, then the specification's order; unknown entries last. */
export function sortPurposes(list: readonly string[]): string[] {
  const rank = (p: string) => (p === '*' ? -1 : isPurpose(p) ? PURPOSES.indexOf(p) : PURPOSES.length);
  return [...new Set(list)].sort((a, b) => rank(a) - rank(b));
}

/** What `side` may ask the other side under a relation of `kind`, as listed (with `*`), before limits. */
export function askList(kind: string, terms: Terms, side: Side): string[] {
  if (kind === 'consults' || kind === 'delegates') return side === 'from' ? [...(terms.may_ask ?? [])] : [];
  if (kind === 'talks_to') return [...((side === 'from' ? terms.may_ask_from : terms.may_ask_to) ?? terms.may_ask ?? [])];
  const fixed = FIXED_PURPOSE[kind as RelationKind];
  if (fixed) return side === fixed.side ? [fixed.purpose] : [];
  return [];
}

/** Whether a list names a purpose. `*` covers the everyday purposes, never a write or a decision. */
export function names(list: readonly string[], p: Purpose): boolean {
  return list.includes(p) || (isEveryday(p) && list.includes('*'));
}

/** The purposes a list allows, spelled out in the specification's order. */
export function expand(list: readonly string[]): Purpose[] {
  return PURPOSES.filter((p) => names(list, p));
}

/** What a relation says about one request: allow it, hold it for a person, or refuse it. */
export type Verdict = 'allow' | 'person' | 'deny';
/** Why. */
export type Why = 'named' | 'not_named' | 'may_not' | 'past_limit' | 'needs_human' | 'group';

export interface JudgeInput {
  kind: string;
  terms: Terms;
  /** The side that asks. */
  side: Side;
  /** False when the relation belongs to a group the asking or the asked party is a member of. */
  direct: boolean;
  purpose: Purpose;
  /** Requests for this purpose already allowed under the relation from this side in the last 24 hours. */
  usedToday: number;
  /** Now, in milliseconds since the epoch. */
  now?: number;
}

/**
 * What one relation says about one purpose asked by one side (spec 04, 4.3
 * step 5; spec 02, 2.12). Everyday and decision purposes are allowed or
 * refused; a write is allowed or held for the receiving side's person, and
 * refused only when `may_not` names it.
 */
export function judge(input: JudgeInput): { verdict: Verdict; why: Why } {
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

/** Why a request was held or refused, in words for people and agents. */
export const WHY_WORDS: Readonly<Record<Why, string>> = {
  named: 'the relation allows it',
  not_named: 'the relation does not allow this purpose yet',
  may_not: 'the relation never allows this purpose',
  past_limit: 'the limit set for this purpose was reached',
  needs_human: 'the relation asks a person for this purpose',
  group: "a group's relation never allows a write on its own",
};

/**
 * Checks the decision an answer carries (spec 04, 4.11). Returns null when
 * the answer is fine, or the reason it is not:
 * - only `authorize` and `review` tasks take a decision;
 * - a decision comes with `state: completed`;
 * - `completed` on such a task needs one of its decisions.
 */
export function decisionProblem(purpose: string | null | undefined, state: ReplyState, decision: string | null | undefined): string | null {
  if (!isDecisionPurpose(purpose)) return decision ? 'Only authorize and review tasks take a decision.' : null;
  if (state !== 'completed') return decision ? 'A decision closes the task: send it with state completed.' : null;
  const allowed = DECISIONS[purpose];
  if (!decision || !(allowed as readonly string[]).includes(decision)) return `Answer this ${purpose} with a decision, ${allowed.join(' or ')}, and state completed.`;
  return null;
}

/** The standard data classes (spec 02, 2.3). `credentials` is never allowed. */
export const DATA_CLASSES = [
  'text',
  'contact',
  'calendar.free_busy',
  'calendar.details',
  'documents',
  'financial',
  'location',
  'health',
  'pii.sensitive',
  'credentials',
] as const satisfies readonly DataClass[];

/** What a message carries when it declares nothing: its plain text. */
export const DEFAULT_DATA: readonly DataClass[] = ['text'];

/** `<domain>/<name>`: a name outside the standard vocabularies (spec 12, 12.1). */
export const EXTENSION_NAME = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+\/[a-z0-9][a-z0-9_.-]{0,63}$/;
/** The deprecated `x-<namespace>.<name>` form, still accepted (spec 12, 12.1). */
const LEGACY_NAMESPACED = /^x-[a-z0-9-]+\.[a-z0-9_.-]+$/;

/** Whether a string is an extension name, `acme.com/sku`. */
export const isExtensionName = (x: unknown): x is string => typeof x === 'string' && EXTENSION_NAME.test(x);

/**
 * Checks a skill an agent declares against the vocabulary of its domain
 * (spec 12, 12.2): a shared skill takes the purpose its vocabulary gives it,
 * and may be marked stricter, never looser. Returns null when it is fine, or
 * the reason it is not. A skill without a domain is the agent's own, and
 * without the vocabulary there is nothing to check.
 */
export function sharedSkillProblem(skill: { id: string; purpose: string; writes?: boolean }, vocabulary: Vocabulary | null | undefined): string | null {
  if (!isExtensionName(skill.id) || !vocabulary) return null;
  const domain = skill.id.slice(0, skill.id.indexOf('/'));
  if (vocabulary.namespace !== domain) return `${skill.id} is defined by ${domain}, not by ${vocabulary.namespace}.`;
  const shared = vocabulary.skills?.find((s) => s.id === skill.id);
  if (!shared) return `${domain} does not define ${skill.id}.`;
  if (shared.purpose !== skill.purpose) return `${skill.id} falls under ${shared.purpose} in its vocabulary, not ${skill.purpose}.`;
  if (shared.writes && !skill.writes) return `${skill.id} writes in its vocabulary, so it cannot be marked read-only.`;
  return null;
}

/**
 * Checks a relation's profile against its vocabulary (spec 12, 12.3): a
 * relation's kind is the kind its profile has there. Returns null when it is
 * fine, or the reason it is not. A relation without a profile, or a profile
 * whose vocabulary is not at hand, has nothing to check beyond its name.
 */
export function profileProblem(kind: string, profile: string | null | undefined, vocabulary: Vocabulary | null | undefined): string | null {
  if (profile == null) return null;
  if (!isExtensionName(profile)) return `The profile ${String(profile).slice(0, 70)} is not an extension name (domain/name).`;
  if (!vocabulary) return null;
  const domain = profile.slice(0, profile.indexOf('/'));
  if (vocabulary.namespace !== domain) return `${profile} is defined by ${domain}, not by ${vocabulary.namespace}.`;
  const defined = vocabulary.profiles?.find((x) => x.name === profile);
  if (!defined) return `${domain} does not define ${profile}.`;
  if (defined.kind !== kind) return `${profile} is a ${defined.kind} relation, not ${kind}.`;
  return null;
}

/**
 * A standard data class, one under an extension name such as `acme.com/sku`,
 * or one under a deprecated `x-` namespace. Not a type guard: a class outside
 * the standard list is any string to the type system.
 */
export const isDataClass = (x: unknown): boolean =>
  typeof x === 'string' && ((DATA_CLASSES as readonly string[]).includes(x) || EXTENSION_NAME.test(x) || LEGACY_NAMESPACED.test(x));

/**
 * Reads a list of data classes as a caller gave it (an array, or a
 * comma-separated string): standard classes or extension names, at least
 * one, never `credentials`. Returns it without repeats, in the
 * specification's order, extension names last.
 */
export function parseDataList(input: unknown, field = 'data_classes'): DataClass[] {
  const list = typeof input === 'string' ? input.split(',').map((s) => s.trim()) : input;
  if (!Array.isArray(list)) throw new TermsError(`${field} is a list of data classes.`);
  const out = [...new Set(list.map((x) => String(x).trim()))].filter(Boolean);
  if (!out.length) throw new TermsError(`${field} names at least one data class.`);
  for (const c of out) {
    if (!isDataClass(c)) throw new TermsError(`Unknown data class "${c.slice(0, 40)}" in ${field}. Use ${DATA_CLASSES.slice(0, -1).join(', ')}, or domain/name.`);
    if (c === 'credentials') throw new TermsError(`credentials never travel between parties, so ${field} cannot name it.`);
  }
  const rank = (c: string) => ((DATA_CLASSES as readonly string[]).includes(c) ? DATA_CLASSES.indexOf(c as (typeof DATA_CLASSES)[number]) : DATA_CLASSES.length);
  return out.sort((a, b) => rank(a) - rank(b)) as DataClass[];
}

/**
 * The data classes that may leave `side` under a relation's terms (spec 02,
 * 2.3): `data_out` leaves `from`, `data_in` leaves `to` and comes back to
 * `from`. A missing list means `["text"]`. `credentials` never counts.
 */
export function dataAllowed(terms: Terms, side: Side): DataClass[] {
  const list = (side === 'from' ? terms.data_out : terms.data_in) ?? DEFAULT_DATA;
  return list.filter((c) => c !== 'credentials');
}

/**
 * Checks the classes a message declares against those that may leave its
 * sender's side (spec 04, 4.3 step 8). Returns null when they may leave, or
 * the reason they may not: an unknown class, `credentials`, or a class the
 * relation does not let out.
 */
export function dataProblem(declared: readonly string[], allowed: readonly string[]): string | null {
  const unknown = declared.find((c) => !isDataClass(c));
  if (unknown !== undefined) return `Unknown data class "${unknown.slice(0, 40)}".`;
  if (declared.includes('credentials')) return 'Credentials never travel between parties.';
  const out = declared.filter((c) => !allowed.includes(c));
  if (out.length) return `This relation does not let ${out.join(', ')} leave your side. It allows ${allowed.join(', ') || 'nothing'}.`;
  return null;
}
