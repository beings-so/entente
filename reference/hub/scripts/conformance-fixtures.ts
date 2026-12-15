/**
 * Arranges a running hub for the Entente conformance suite: four agents
 * of three test people and their relations, set up through the hub's own API
 * (setup.ts). Returns the fixtures the suite takes
 * (conformance/fixtures.schema.json):
 *
 * - a and b: a talks_to with may_ask ["*"], so either may ask everyday
 *   purposes and a write waits for the other owner.
 * - b authorizes a: a may ask b to authorize what it is about to do.
 * - c informs a: c may send a updates (notify).
 * - b and c: no relation.
 * - d: a private agent no other agent can see.
 *
 * It needs test-person sign-in, which the hub offers outside production.
 */
import { ENTENTE_VERSIONS } from '../src/mcp.js';
import { setUp, type Network } from './setup.js';

export const CONFORMANCE_NETWORK: Network = {
  people: ['Ana', 'Bruno', 'Carla'],
  agents: {
    a: { owner: 'Ana', name: 'Conformance A' },
    b: { owner: 'Bruno', name: 'Conformance B' },
    c: { owner: 'Carla', name: 'Conformance C' },
    d: { owner: 'Carla', name: 'Conformance D', visibility: 'private' },
  },
  relations: [
    { from: 'a', to: 'b', kind: 'talks_to', may_ask: ['*'] },
    { from: 'b', to: 'a', kind: 'authorizes' },
    { from: 'c', to: 'a', kind: 'informs' },
  ],
};

export async function conformanceFixtures(base: string) {
  const { agents, relations } = await setUp(base, CONFORMANCE_NETWORK);
  return {
    hub: base,
    entente: ENTENTE_VERSIONS[0]!,
    agents: { a: agents.a!, b: agents.b!, c: agents.c!, d: agents.d! },
    relations: {
      a_talks_to_b: relations['a talks_to b']!,
      b_authorizes_a: relations['b authorizes a']!,
      c_informs_a: relations['c informs a']!,
    },
  };
}
