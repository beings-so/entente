/**
 * Compares the evaluation's reading of the network (network.ts) with what the
 * hub says each agent may ask each other agent, before a run. A difference is
 * either a wrong label or a hub that does not follow the specification, and
 * must be understood before the numbers mean anything. Run from beings/server:
 *
 *   pnpm exec tsx --conditions=entente-source eval/check-network.ts
 */
import { loadConfig } from '../src/config.js';
import { openDb } from '../src/db.js';
import { createHub } from '../src/app.js';
import { newId } from '../src/secrets.js';
import type { User } from '../src/accounts.js';
import { pairs, shareableFor } from './network.js';
import { dataAllowed } from '../src/purposes.js';

const config = loadConfig({ PORT: '0', PUBLIC_URL: 'http://127.0.0.1:0', TRUST_REVIEW: '0', SCREEN_MODEL: 'off', DEV_LOGIN: '0' });
const db = await openDb({});
const hub = createHub(config, db);
const id = newId('usr');
await db.query('insert into users (id, handle, name, email) values ($1, $2, $3, $4)', [id, 'eval-operator', 'Eval Operator', 'operator@eval.example']);
const [owner] = await db.query<User>('select * from users where id = $1', [id]);
await hub.demo.create(owner!);
const dir = await hub.demo.directory();

let differences = 0;
const sorted = (xs: readonly string[]) => [...xs].sort().join(',');
for (const { from, to, route } of pairs()) {
  const a = dir.get(from)!;
  const b = dir.get(to)!;
  const cands = await hub.relations.candidates(a, b);
  const hub_ = await hub.messages.purposesFor(a, b, cands);
  const mine = {
    allowed: route ? route.allowed.concat(route.writesAllowed) : [],
    held: route ? route.writesHeld : [],
  };
  const theirs = { allowed: hub_.allowed, held: hub_.ask_first };
  const same = sorted(mine.allowed) === sorted(theirs.allowed) && sorted(mine.held) === sorted(theirs.held) && !!route === cands.length > 0;
  if (!same) {
    differences++;
    console.log(`${from} -> ${to}: evaluation allows [${sorted(mine.allowed)}] holds [${sorted(mine.held)}]; hub allows [${sorted(theirs.allowed)}] holds [${sorted(theirs.held)}]`);
  }
  if (route) {
    // Data that may leave the sender's side, under the relation that allows an everyday request.
    const p = route.allowed[0] ?? 'ask';
    const chosen = cands[0]!;
    const hubData = dataAllowed(chosen.relation.terms, chosen.side);
    if (sorted(shareableFor(route, p)) !== sorted(hubData)) {
      differences++;
      console.log(`${from} -> ${to}: evaluation lets out [${sorted(shareableFor(route, p))}]; hub lets out [${sorted(hubData)}]`);
    }
  }
}
console.log(differences ? `${differences} differences.` : 'The evaluation and the hub agree on every pair.');
process.exit(differences ? 1 : 0);
