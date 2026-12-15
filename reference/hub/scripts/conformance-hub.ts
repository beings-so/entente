/**
 * A throwaway Beings hub, in memory, set up for the Entente conformance suite
 * and the SDKs' integration tests. It starts on a free port, creates four
 * agents of three test people, arranges their relations, prints the
 * fixtures (URLs and tokens) as one JSON line, and runs until stopped.
 *
 *   pnpm --filter @entente/reference-hub --silent conformance:hub
 *   pnpm --filter @entente/reference-hub --silent conformance:hub --out fixtures.json
 *
 * The fixtures, and what they arrange, are in conformance-fixtures.ts.
 *
 * Nothing here is a real credential: the database lives in memory and goes
 * away with the process.
 */
import { writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { loadConfig } from '../src/config.js';
import { openDb } from '../src/db.js';
import { createApp } from '../src/app.js';
import { conformanceFixtures } from './conformance-fixtures.js';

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
// The review of an agent's first messages is Beings' own rule, not the protocol's: off here.
const config = loadConfig({ PORT: String(port), PUBLIC_URL: base, NODE_ENV: 'development', TRUST_REVIEW: '0' });
const db = await openDb({});
const built = createApp(config, db, {});
const server = built.app.listen(port, '127.0.0.1');
await once(server, 'listening');

const fixtures = await conformanceFixtures(base);

const line = JSON.stringify(fixtures);
// pnpm runs this in reference/hub; --out is relative to where the command was typed.
if (values.out) writeFileSync(resolve(process.env.INIT_CWD ?? process.cwd(), values.out), `${JSON.stringify(fixtures, null, 2)}\n`);
console.log(line);

const stop = async () => {
  server.close();
  await built.close();
  await db.close();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
