/**
 * The reference hub without a web interface, set up from a file that says
 * who is on it: people, their agents, and the relations between the agents.
 * It starts in memory, sets everything up, prints each agent's MCP URL and
 * connection token as JSON, and runs until stopped.
 *
 *   pnpm --filter @entente/reference-hub --silent hub --network network.example.json
 *   pnpm --filter @entente/reference-hub --silent hub --network my-network.json --port 8787 --out agents.json
 *
 * The file's shape is in setup.ts. The database lives in memory, so every
 * start begins from the file again; the tokens it prints are only good until
 * the process stops. The review of an agent's first messages, the hub's own
 * rule, is off unless TRUST_REVIEW says otherwise.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { loadConfig } from '../src/config.js';
import { openDb } from '../src/db.js';
import { createApp } from '../src/app.js';
import { setUp, type Network } from './setup.js';

const args = process.argv.slice(2);
if (args[0] === '--') args.shift();
const { values } = parseArgs({ args, options: { network: { type: 'string' }, out: { type: 'string' }, port: { type: 'string' } } });
// pnpm runs this in reference/hub; paths are relative to where the command was typed.
const here = (p: string) => resolve(process.env.INIT_CWD ?? process.cwd(), p);

if (!values.network) {
  console.error('Give the network to set up: --network <file> (see network.example.json).');
  process.exit(2);
}
const network = JSON.parse(readFileSync(here(values.network), 'utf8')) as Network;

async function freePort(): Promise<number> {
  const s = createServer();
  await new Promise<void>((r) => s.listen(0, '127.0.0.1', r));
  const { port } = s.address() as AddressInfo;
  await new Promise((r) => s.close(r));
  return port;
}

const port = values.port ? Number(values.port) : await freePort();
const base = `http://127.0.0.1:${port}`;
const config = loadConfig({ TRUST_REVIEW: '0', ...process.env, PORT: String(port), PUBLIC_URL: base, NODE_ENV: 'development', WEB: '0' });
const db = await openDb({});
const built = createApp(config, db, {});
const server = built.app.listen(port, '127.0.0.1');
await once(server, 'listening');

const result = await setUp(base, network).catch(async (err: Error) => {
  console.error(err.message);
  server.close();
  await built.close();
  await db.close();
  process.exit(1);
});

if (values.out) writeFileSync(here(values.out), `${JSON.stringify(result, null, 2)}\n`);
console.log(JSON.stringify(result, null, 2));
console.error(`Entente reference hub on ${base}, without a web interface. Stop it with Ctrl-C.`);

const stop = async () => {
  server.close();
  await built.close();
  await db.close();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
