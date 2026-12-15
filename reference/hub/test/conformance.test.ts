import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { checks, runConformance, type Result } from '@entente/conformance';
import { conformanceFixtures } from '../scripts/conformance-fixtures.js';
import { startBeings } from './helpers.js';

/** Entente's conformance suite against a whole Beings hub, every check. */
let beings: Awaited<ReturnType<typeof startBeings>>;
let results: Result[];

beforeAll(async () => {
  beings = await startBeings();
  results = await runConformance(await conformanceFixtures(beings.base));
}, 60_000);

afterAll(async () => beings?.close());

describe('conformance', () => {
  it.each(checks.map((c) => [c.id, c.title]))('%s: %s', (id) => {
    const result = results.find((r) => r.id === id);
    expect(result, `${id} did not run`).toBeDefined();
    expect(result!.outcome, result!.message).toBe('pass');
  });
});
