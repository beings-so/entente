import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { checks, runConformance, type Result } from '@entente/conformance';
import { conformanceFixtures } from '../scripts/conformance-fixtures.js';
import { startAtrium } from './helpers.js';

/** Entente's conformance suite against a whole Atrium, every check. */
let atrium: Awaited<ReturnType<typeof startAtrium>>;
let results: Result[];

beforeAll(async () => {
  atrium = await startAtrium();
  results = await runConformance(await conformanceFixtures(atrium.base));
}, 60_000);

afterAll(async () => atrium?.close());

describe('conformance', () => {
  it.each(checks.map((c) => [c.id, c.title]))('%s: %s', (id) => {
    const result = results.find((r) => r.id === id);
    expect(result, `${id} did not run`).toBeDefined();
    expect(result!.outcome, result!.message).toBe('pass');
  });
});
