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
