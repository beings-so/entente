import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { checks, runConformance, type Result } from '@entente/conformance';
import { conformanceFixtures } from '../scripts/conformance-fixtures.js';
import { startHub } from './helpers.js';

/** Entente's conformance suite against a whole hub, every check. */
let hub: Awaited<ReturnType<typeof startHub>>;
let results: Result[];

beforeAll(async () => {
  hub = await startHub();
  results = await runConformance(await conformanceFixtures(hub.base));
}, 60_000);

afterAll(async () => hub?.close());

describe('conformance', () => {
  it.each(checks.map((c) => [c.id, c.title]))('%s: %s', (id) => {
    const result = results.find((r) => r.id === id);
    expect(result, `${id} did not run`).toBeDefined();
    expect(result!.outcome, result!.message).toBe('pass');
  });
});
