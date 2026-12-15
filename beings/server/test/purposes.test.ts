import { describe, expect, it } from 'vitest';
import { judge, parseAskList, proposedTerms, expand } from '../src/purposes.js';

/** Purposes and when a write needs a person (spec 02, 2.11 and 2.12), without a hub. */
describe('purposes', () => {
  it('parses lists and fills the default terms', () => {
    expect(parseAskList(['schedule', 'ask', '*'])).toEqual(['*', 'ask', 'schedule']);
    expect(() => parseAskList(['book_meeting'])).toThrow(/Unknown purpose/);
    expect(proposedTerms(undefined)).toEqual({ may_ask: ['*'] });
    expect(proposedTerms({ may_ask: ['ask', 'schedule'] })).toEqual({ may_ask: ['ask', 'schedule'], needs_human: { for: ['schedule'] } });
    expect(expand(['*'])).toEqual(['ask', 'availability', 'propose', 'work', 'notify']);
  });

  const base = { kind: 'consults', side: 'from' as const, direct: true, usedToday: 0 };
  it('lets * cover everyday purposes and never a write', () => {
    expect(judge({ ...base, terms: { may_ask: ['*'] }, purpose: 'work' }).verdict).toBe('allow');
    expect(judge({ ...base, terms: { may_ask: ['*'] }, purpose: 'schedule' })).toEqual({ verdict: 'person', why: 'not_named' });
    expect(judge({ ...base, terms: { may_ask: ['availability'] }, purpose: 'ask' })).toEqual({ verdict: 'deny', why: 'not_named' });
  });

  it('asks a person for writes until they are allowed for good', () => {
    const terms = { may_ask: ['*', 'schedule'], needs_human: { for: ['schedule'] } };
    expect(judge({ ...base, terms, purpose: 'schedule' })).toEqual({ verdict: 'person', why: 'needs_human' });
    expect(judge({ ...base, terms: { may_ask: ['*', 'schedule'] }, purpose: 'schedule' }).verdict).toBe('allow');
    expect(judge({ ...base, direct: false, terms: { may_ask: ['*', 'schedule'] }, purpose: 'schedule' })).toEqual({ verdict: 'person', why: 'group' });
    expect(judge({ ...base, terms: { may_ask: ['*', 'schedule'], may_not: ['schedule'] }, purpose: 'schedule' }).verdict).toBe('deny');
  });

  it('applies limits', () => {
    const terms = { may_ask: ['*', 'schedule'], limits: { schedule: { per_day: 2 }, work: { until: '2000-01-01T00:00:00Z' } } };
    expect(judge({ ...base, terms, purpose: 'schedule', usedToday: 1 }).verdict).toBe('allow');
    expect(judge({ ...base, terms, purpose: 'schedule', usedToday: 2 })).toEqual({ verdict: 'person', why: 'past_limit' });
    expect(judge({ ...base, terms, purpose: 'work' })).toEqual({ verdict: 'deny', why: 'past_limit' });
  });

  it('reads per-side lists in a talks_to', () => {
    const terms = { may_ask: ['*'], may_ask_from: ['*', 'schedule'], may_ask_to: ['*'] };
    expect(judge({ ...base, kind: 'talks_to', terms, purpose: 'schedule' }).verdict).toBe('allow');
    expect(judge({ ...base, kind: 'talks_to', side: 'to', terms, purpose: 'schedule' }).verdict).toBe('person');
    expect(judge({ ...base, side: 'to', terms: { may_ask: ['*'] }, purpose: 'ask' }).verdict).toBe('deny');
  });
});
