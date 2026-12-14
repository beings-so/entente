/**
 * Arranges a running Beings hub for the Entente conformance suite: four agents
 * of three test people and their relations, through the app's own API.
 * Returns the fixtures the suite takes (protocol/conformance/fixtures.schema.json):
 *
 * - a and b: a talks_to with may_ask ["*"], so either may ask everyday
 *   purposes and a write waits for the other owner.
 * - b authorizes a: a may ask b to authorize what it is about to do.
 * - c informs a: c may send a updates (notify).
 * - b and c: no relation.
 * - d: a private agent no other agent can see.
 *
 * It needs test-person sign-in, which Beings offers outside production.
 */
import { ENTENTE_VERSIONS } from '../src/mcp.js';

export async function conformanceFixtures(base: string) {
  async function call(cookie: string, path: string, body?: unknown, method?: string) {
    const res = await fetch(`${base}${path}`, {
      method: method ?? (body === undefined ? 'GET' : 'POST'),
      headers: { 'content-type': 'application/json', cookie },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const json = (await res.json().catch(() => ({}))) as any;
    if (!res.ok) throw new Error(`${path}: ${res.status} ${JSON.stringify(json)}`);
    return json;
  }

  async function person(name: string) {
    const res = await fetch(`${base}/api/auth/dev-login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name, email: `${name.toLowerCase()}@example.test` }),
    });
    if (!res.ok) throw new Error(`sign-in failed: ${res.status}`);
    return res.headers.get('set-cookie')!.split(';')[0]!;
  }

  async function agent(cookie: string, name: string, visibility: 'listed' | 'private') {
    const created = await call(cookie, '/api/agents', { name, platform: 'other' });
    await call(cookie, `/api/agents/${created.agent.id}`, { public_visibility: visibility }, 'PATCH');
    return { id: created.agent.party as string, mcp_url: created.mcp_url as string, token: created.connection_token as string };
  }

  /** Proposes a relation from one person's agent and has the other person accept it. */
  async function relate(proposer: string, accepter: string, from: string, to: string, kind: string, mayAsk?: string[]) {
    const { relation } = await call(proposer, '/api/relations', { from, to, kind, ...(mayAsk ? { may_ask: mayAsk } : {}) });
    await call(accepter, `/api/relations/${relation.id}/accept`, {});
    return relation.id as string;
  }

  const ana = await person('Ana');
  const bruno = await person('Bruno');
  const carla = await person('Carla');
  const a = await agent(ana, 'Conformance A', 'listed');
  const b = await agent(bruno, 'Conformance B', 'listed');
  const c = await agent(carla, 'Conformance C', 'listed');
  const d = await agent(carla, 'Conformance D', 'private');

  return {
    hub: base,
    entente: ENTENTE_VERSIONS[0]!,
    agents: { a, b, c, d },
    relations: {
      a_talks_to_b: await relate(ana, bruno, a.id, b.id, 'talks_to', ['*']),
      b_authorizes_a: await relate(bruno, ana, b.id, a.id, 'authorizes'),
      c_informs_a: await relate(carla, ana, c.id, a.id, 'informs'),
    },
  };
}
