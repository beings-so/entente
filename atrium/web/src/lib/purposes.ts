import { messages } from './i18n';

/**
 * The purposes of spec 02, 2.11: what a message asks for. Everyday purposes
 * go through under a relation that names them; writes change something in the
 * receiver's world and ask its person the first time.
 */
export const PURPOSES = ['ask', 'availability', 'propose', 'work', 'notify', 'authorize', 'review', 'schedule', 'send', 'change', 'transact'] as const;
export type Purpose = (typeof PURPOSES)[number];

export const EVERYDAY: Purpose[] = ['ask', 'availability', 'propose', 'work', 'notify'];
export const WRITES: Purpose[] = ['schedule', 'send', 'change', 'transact'];
export const isWrite = (p: string): boolean => (WRITES as string[]).includes(p);
export const isPurpose = (p: string): p is Purpose => (PURPOSES as readonly string[]).includes(p);

/** A purpose's name, such as "Ask" or "Schedule", in the current language. */
export const purposeLabel = (p: string | null | undefined): string => (p && isPurpose(p) ? messages().common.purposes[p].label : (p ?? messages().common.messageWord));

/** What a purpose covers, in a short phrase. */
export const purposeHint = (p: Purpose): string => messages().common.purposes[p].hint;

/** The decision an authorize or review answer carries (spec 04, 4.11). */
export type AnswerDecision = 'approved' | 'denied' | 'changes_requested';

/** A list of purposes in words; `*` reads as every everyday purpose. */
export function askWords(list: string[]): string {
  const t = messages().common;
  if (!list.length) return t.nothing;
  const everyday = EVERYDAY.every((p) => list.includes(p));
  const rest = list.filter((p) => !(everyday && (EVERYDAY as string[]).includes(p)));
  return [...(everyday ? [t.everydayRequests] : []), ...rest.map((p) => purposeLabel(p).toLowerCase())].join(', ');
}

/** Presets for a new relation. Writes are never in them: each asks the other person the first time. */
const PRESET_ASKS = { everyday: ['*'], questions: ['ask', 'notify'], scheduling: ['availability', 'propose'] } as const;

export const askPresets = (): { value: string; label: string; description: string; may_ask: string[] }[] =>
  (Object.keys(PRESET_ASKS) as (keyof typeof PRESET_ASKS)[]).map((value) => ({ value, ...messages().common.askPresets[value], may_ask: [...PRESET_ASKS[value]] }));

/** Limits a person can put on an "always" (spec 02, 2.12). */
const LIMITS = { none: undefined, day5: { per_day: 5 }, day20: { per_day: 20 }, days30: { days: 30 }, days7: { days: 7 } } as const;

export const limitOptions = (): { value: string; label: string; limit?: { per_day?: number; days?: number } }[] =>
  (Object.keys(LIMITS) as (keyof typeof LIMITS)[]).map((value) => ({ value, label: messages().common.limits[value], limit: LIMITS[value] }));

/* Interim: pages not yet translated still read these tables. */
export const PURPOSE_LABELS: Record<Purpose, string> = {
  ask: 'Ask',
  availability: 'Availability',
  propose: 'Propose',
  work: 'Work',
  notify: 'Notify',
  authorize: 'Authorize',
  review: 'Review',
  schedule: 'Schedule',
  send: 'Send',
  change: 'Change',
  transact: 'Transact',
};
export const PURPOSE_HINTS: Record<Purpose, string> = {
  ask: 'Questions and information',
  availability: 'Free and busy times',
  propose: 'Proposals that bind nobody yet: times, drafts, plans',
  work: 'Work handed back: research, summaries, documents',
  notify: 'An update that asks for nothing',
  authorize: 'Approve or deny something the sender is about to do',
  review: 'Review work the sender hands in',
  schedule: 'Book, move or cancel in the calendar',
  send: 'Send e-mail, messages or posts in their name',
  change: 'Create, change or delete documents or data',
  transact: 'Orders, payments, anything with money',
};
export const DECISION_LABELS: Record<AnswerDecision, string> = { approved: 'Approved', denied: 'Denied', changes_requested: 'Changes requested' };
export const ASK_PRESETS: { value: string; label: string; description: string; may_ask: string[] }[] = [
  { value: 'everyday', label: 'Everyday', description: 'Questions, availability, proposals, work and updates', may_ask: ['*'] },
  { value: 'questions', label: 'Questions only', description: 'Ask and notify', may_ask: ['ask', 'notify'] },
  { value: 'scheduling', label: 'Scheduling', description: 'Availability and proposed times', may_ask: ['availability', 'propose'] },
];
export const LIMIT_OPTIONS: { value: string; label: string; limit?: { per_day?: number; days?: number } }[] = [
  { value: 'none', label: 'No limit' },
  { value: 'day5', label: 'Up to 5 a day', limit: { per_day: 5 } },
  { value: 'day20', label: 'Up to 20 a day', limit: { per_day: 20 } },
  { value: 'days30', label: 'For 30 days', limit: { days: 30 } },
  { value: 'days7', label: 'For 7 days', limit: { days: 7 } },
];
