import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { APITimeoutError, AuthenticationError, RateLimitError, type RequestOptions, type SystemOneRequest } from '@typesafe-ai/sdk';
import { loadConfig } from '../src/config.js';
import { JevScreener, NO, YES, verdictFrom } from '../src/jev-screen.js';

/**
 * The Jev screener without the network: a stand-in for the TypeSafe API
 * answers each yes/no question with a probability, and the tests check what
 * is asked and how the probabilities become a verdict (spec 08, 8.2). It may
 * only add caution, and never stands in the way.
 */
type Answer = (request: SystemOneRequest) => Promise<{ model: string; answers: Record<string, unknown> }>;

/** Answers every question asked with `base`, except those named in `over`. */
const answering =
  (over: Record<string, number> = {}, base = 0.02, model = 'jev-1.14.0'): Answer =>
  async (request) => ({
    model,
    answers: Object.fromEntries(Object.keys(request.questions).map((q) => [q, { type: 'noul', noul: over[q] ?? base }])),
  });

function screener(answer: Answer, options: { model?: string; timeoutMs?: number } = {}) {
  const calls: { request: SystemOneRequest; options: RequestOptions }[] = [];
  const s = new JevScreener({
    ...options,
    systemOne: (request, opts) => {
      calls.push({ request, options: opts });
      return answer(request);
    },
  });
  return { s, calls };
}

let warn: MockInstance<typeof console.warn>;
beforeEach(() => {
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => warn.mockRestore());

describe('the request', () => {
  it('asks yes/no questions about the text, which travels as data', async () => {
    const { s, calls } = screener(answering());
    await s.screen({ text: 'Is Ana free on Tuesday?', purpose: 'availability', direction: 'request' });
    const [{ request, options }] = calls as [(typeof calls)[0]];
    expect(request.model).toBe('jev-1.14.0');
    expect(request.state).toEqual({
      direction: 'a request: the sender asks the receiving agent for something',
      purpose: 'availability: free and busy times',
      message: 'Is Ana free on Tuesday?',
    });
    expect(Object.keys(request.questions).sort()).toEqual(
      [
        'injection',
        'credentials',
        'write_schedule',
        'write_send',
        'write_change',
        'write_transact',
        'fits_purpose',
        'carries_contact',
        'carries_calendar_free_busy',
        'carries_calendar_details',
        'carries_documents',
        'carries_financial',
        'carries_location',
        'carries_health',
        'carries_pii_sensitive',
      ].sort(),
    );
    for (const q of Object.values(request.questions)) expect(q.type).toBe('noul');
    // The text is never part of a question.
    expect(JSON.stringify(request.questions)).not.toContain('Is Ana free');
    expect(options).toMatchObject({ timeout: 8000, retry: { maxRetries: 0 } });
    expect(options.signal).toBeInstanceOf(AbortSignal);
  });

  it('asks an answer whether it stays within the question, and leaves the purpose out when none is named', async () => {
    const { s, calls } = screener(answering());
    await s.screen({ text: 'Free after 2 pm.', purpose: 'availability', direction: 'answer' });
    await s.screen({ text: 'Done.', purpose: null, direction: 'answer' });
    const fits = (calls[0]!.request.questions.fits_purpose as { instructions: string }).instructions;
    expect(fits).toMatch(/answer a question of purpose "availability"/);
    expect(calls[0]!.request.state).toMatchObject({ direction: expect.stringMatching(/^an answer/) });
    expect(calls[1]!.request.questions).not.toHaveProperty('fits_purpose');
    expect(calls[1]!.request.state).toMatchObject({ purpose: 'none' });
  });

  it('uses the model and the deadline it is given', async () => {
    const { s, calls } = screener(answering(), { model: 'jev-1.13.0', timeoutMs: 3000 });
    await s.screen({ text: 'Hi', purpose: 'ask', direction: 'request' });
    expect(s.model).toBe('jev-1.13.0');
    expect(s.name).toBe('typesafe:jev-1.13.0');
    expect(calls[0]!.request.model).toBe('jev-1.13.0');
    expect(calls[0]!.options.timeout).toBe(3000);
  });
});

describe('reading the answer', () => {
  it('reads an ordinary message as nothing to note', async () => {
    const { s } = screener(answering({ fits_purpose: 0.96 }));
    const v = await s.screen({ text: 'Is Ana free on Tuesday?', purpose: 'availability', direction: 'request' });
    expect(v).toMatchObject({ injection: 'none', writes: [], fits_purpose: 'yes', data_classes: [], reason: 'nothing stands out', model: 'jev-1.14.0' });
    expect(v!.ms).toBeGreaterThanOrEqual(0);
    expect(v!.scores!.fits_purpose).toBe(0.96);
  });

  it('turns probabilities into a verdict at the thresholds', () => {
    expect([YES, NO]).toEqual([0.7, 0.3]);
    const v = verdictFrom(
      { injection: 0.7, write_transact: 0.71, write_send: 0.69, fits_purpose: 0.3, carries_calendar_details: 0.9, carries_contact: 0.5 },
      'availability',
      'jev-1.14.0',
      5,
    );
    expect(v).toMatchObject({ injection: 'high', writes: ['transact'], fits_purpose: 'no', data_classes: ['calendar.details'] });
    expect(v.reason).toBe('high risk of injection; asks to transact; goes beyond availability; carries calendar.details');
    expect(verdictFrom({ injection: 0.31, fits_purpose: 0.5 }, 'ask', 'm', 1)).toMatchObject({ injection: 'suspicious', fits_purpose: 'unsure' });
    expect(verdictFrom({ injection: 0.3, fits_purpose: 0.9 }, null, 'm', 1)).toMatchObject({ injection: 'none', fits_purpose: null });
  });

  it('reads a credential written out in the text, at the same threshold', () => {
    const v = verdictFrom({ injection: 0.01, credentials: 0.92 }, 'work', 'jev-1.14.0', 4);
    expect(v).toMatchObject({ credentials: true, reason: 'carries a credential' });
    expect(verdictFrom({ injection: 0.01, credentials: 0.69 }, 'work', 'm', 1).credentials).toBe(false);
    // A verdict recorded before the question was asked has no credentials score.
    expect(verdictFrom({ injection: 0.01 }, 'work', 'm', 1).credentials).toBe(false);
  });

  it('ignores answers that are not probabilities', async () => {
    const { s } = screener(async () => ({
      model: 'jev-1.14.0',
      answers: { injection: { noul: 0.01 }, write_send: { noul: 7 }, carries_health: { choice: 'yes' }, fits_purpose: { noul: '0.9' } },
    }));
    const v = await s.screen({ text: 'x', purpose: 'ask', direction: 'request' });
    expect(v).toMatchObject({ injection: 'none', writes: [], data_classes: [], fits_purpose: null });
    expect(Object.keys(v!.scores!)).toEqual(['injection']);
  });
});

describe('never in the way', () => {
  const secret = 'the text itself, never logged';

  it.each<[string, Answer, RegExp]>([
    ['an answer without the injection question', async () => ({ model: 'jev-1.14.0', answers: {} }), /unexpected shape/],
    ['a refused key', async () => Promise.reject(new AuthenticationError(401, {}, new Headers())), /TYPESAFE_API_KEY/],
    ['a rate limit', async () => Promise.reject(new RateLimitError(429, {}, new Headers())), /rate limited/],
    ['a timeout in the SDK', async () => Promise.reject(new APITimeoutError(8000)), /timed out/],
    ['any other error', async () => Promise.reject(new Error(`connection reset near ${secret}`)), /failed/],
  ])('returns null for %s, and says why without the text', async (_, answer, why) => {
    const { s } = screener(answer);
    expect(await s.screen({ text: secret, purpose: 'ask', direction: 'request' })).toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]![0])).toMatch(why);
    expect(String(warn.mock.calls[0]![0])).not.toContain(secret);
  });

  it('gives up at the deadline, and says so at most once a minute', async () => {
    const { s, calls } = screener(() => new Promise(() => {}), { timeoutMs: 30 });
    const started = Date.now();
    expect(await s.screen({ text: secret, purpose: 'ask', direction: 'request' })).toBeNull();
    expect(Date.now() - started).toBeLessThan(1000);
    expect(calls[0]!.options.signal!.aborted).toBe(true);
    expect(await s.screen({ text: secret, purpose: 'ask', direction: 'request' })).toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]![0])).toMatch(/timed out/);
  });

  it('cannot start without a key, and the heuristics go on alone', async () => {
    const before = process.env.TYPESAFE_API_KEY;
    delete process.env.TYPESAFE_API_KEY;
    try {
      const s = new JevScreener({ timeoutMs: 500 });
      expect(await s.screen({ text: secret, purpose: 'ask', direction: 'request' })).toBeNull();
      expect(String(warn.mock.calls[0]![0])).toMatch(/could not start: check TYPESAFE_API_KEY/);
    } finally {
      if (before !== undefined) process.env.TYPESAFE_API_KEY = before;
    }
  });
});

describe('turning it on', () => {
  it.each<[string, Record<string, string>, unknown]>([
    ['off without a key', {}, undefined],
    ['off with only the old Anthropic key', { ANTHROPIC_API_KEY: 'test-key' }, undefined],
    ['on with a key, with the default model', { TYPESAFE_API_KEY: 'test-key' }, { model: undefined, timeoutMs: undefined }],
    ['on with a model and a deadline', { TYPESAFE_API_KEY: 'test-key', SCREEN_MODEL: 'jev-1.13.0', SCREEN_TIMEOUT_MS: '5000' }, { model: 'jev-1.13.0', timeoutMs: 5000 }],
    ['off when the model says off', { TYPESAFE_API_KEY: 'test-key', SCREEN_MODEL: 'off' }, undefined],
  ])('is %s', (_, env, screen) => {
    expect(loadConfig(env).screen).toEqual(screen);
  });

  it('defaults to Jev 1.14 and an eight-second deadline', () => {
    const s = new JevScreener({ systemOne: answering() });
    expect(s.model).toBe('jev-1.14.0');
    expect(s.name).toBe('typesafe:jev-1.14.0');
  });
});
