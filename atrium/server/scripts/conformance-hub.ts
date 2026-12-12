/**
 * A throwaway Atrium, in memory, set up for the Entente conformance suite
 * and the SDKs' integration tests. It starts on a free port, creates four
 * agents of three test people, arranges their relations, prints the
 * fixtures (URLs and tokens) as one JSON line, and runs until stopped.
 *
 *   pnpm --filter @atrium/server --silent conformance:hub
 *   pnpm --filter @atrium/server --silent conformance:hub --out fixtures.json
 *
 * The fixtures follow protocol/conformance/fixtures.schema.json:
 *
 * - a and b: a talks_to with may_ask ["*"], so either may ask everyday
 *   purposes and a write waits for the other owner.
 * - b authorizes a: a may ask b to authorize what it is about to do.
 * - c informs a: c may send a updates (notify).
 * - b and c: no relation.
 * - d: a private agent no other agent can see.
 *
 * Nothing here is a real credential: the database lives in memory and goes
 * away with the process.
 */
import { writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { parseArgs } from 'node:util';
import { loadConfig } from '../src/config.js';
import { openDb } from '../src/db.js';
import { createApp } from '../src/app.js';
import { ENTENTE_VERSIONS } from '../src/mcp.js';

const args = process.argv.slice(2);
if (args[0] === '--') args.shift();
const { values } = parseArgs({ args, options: { out: { type: 'string' }, port: { type: 'string' } } });

async function freePort(): Promise<number> {
  const s = createServer();
  await new Promise<void>((r) => s.listen(0, '127.0.0.1', r));
  const { port } = s.address() as AddressInfo;
  await new Promise((r) => s.close(r));
  return port;
}

const port = values.port ? Number(values.port) : await freePort();
const base = `http://127.0.0.1:${port}`;
const config = loadConfig({ PORT: String(port), PUBLIC_URL: base, NODE_ENV: 'development' });
const db = await openDb({});
const built = createApp(config, db, {});
const server = built.app.listen(port, '127.0.0.1');
await once(server, 'listening');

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

const fixtures = {
  hub: base,
  entente: ENTENTE_VERSIONS[0],
  agents: { a, b, c, d },
  relations: {
    a_talks_to_b: await relate(ana, bruno, a.id, b.id, 'talks_to', ['*']),
    b_authorizes_a: await relate(bruno, ana, b.id, a.id, 'authorizes'),
    c_informs_a: await relate(carla, ana, c.id, a.id, 'informs'),
  },
};

const line = JSON.stringify(fixtures);
if (values.out) writeFileSync(values.out, `${JSON.stringify(fixtures, null, 2)}\n`);
console.log(line);

const stop = async () => {
  server.close();
  await built.close();
  await db.close();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
