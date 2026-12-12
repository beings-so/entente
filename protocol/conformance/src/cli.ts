#!/usr/bin/env node
/**
 * entente-conformance --fixtures fixtures.json [--only auth,task] [--json]
 *
 * Runs the conformance suite against the hub the fixtures describe, and
 * exits 1 when a check fails. Tokens in the fixtures are never printed.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { checks } from './checks.js';
import type { Fixtures } from './context.js';
import { runConformance, type Result } from './run.js';

const args = process.argv.slice(2);
if (args[0] === '--') args.shift();
const { values } = parseArgs({
  args,
  options: {
    fixtures: { type: 'string', short: 'f' },
    only: { type: 'string' },
    json: { type: 'boolean', default: false },
    list: { type: 'boolean', default: false },
    help: { type: 'boolean', short: 'h', default: false },
  },
});

const usage = `Usage: entente-conformance --fixtures <file> [--only <id prefixes>] [--json]
       entente-conformance --list

  --fixtures, -f  The hub's fixtures: four agents and their relations (fixtures.schema.json).
                  "-" reads them from standard input.
  --only          Comma-separated id prefixes, such as auth,decision.
  --json          Print the results as JSON.
  --list          List the checks and exit.`;

if (values.help) {
  console.log(usage);
  process.exit(0);
}
if (values.list) {
  for (const c of checks) console.log(`${c.id.padEnd(34)} ${c.title}`);
  process.exit(0);
}
if (!values.fixtures) {
  console.error(usage);
  process.exit(2);
}

// Under pnpm the script runs in its package folder; a path is relative to where the command was typed.
const path = values.fixtures === '-' ? 0 : resolve(process.env.INIT_CWD ?? process.cwd(), values.fixtures);
const fixtures = JSON.parse(readFileSync(path, 'utf8')) as Fixtures;
for (const name of ['a', 'b', 'c', 'd'] as const) {
  const agent = fixtures.agents?.[name];
  if (!agent?.id || !agent.mcp_url || !agent.token) {
    console.error(`The fixtures lack agent ${name} (id, mcp_url and token).`);
    process.exit(2);
  }
}

const mark = { pass: '✓', fail: '✗', skip: '–' } as const;
const print = (r: Result) => {
  console.log(`${mark[r.outcome]} ${r.id.padEnd(34)} ${r.title}`);
  if (r.message) console.log(`    ${r.message}${r.outcome === 'fail' ? `\n    See spec ${r.spec}` : ''}`);
};

if (!values.json) console.log(`Entente conformance against ${fixtures.hub ?? new URL(fixtures.agents.a.mcp_url).origin}\n`);
const results = await runConformance(fixtures, {
  only: values.only?.split(',').map((s) => s.trim()).filter(Boolean),
  onResult: values.json ? undefined : print,
});
const count = (o: Result['outcome']) => results.filter((r) => r.outcome === o).length;
if (values.json) console.log(JSON.stringify({ hub: fixtures.hub ?? null, results }, null, 2));
else console.log(`\n${count('pass')} passed, ${count('fail')} failed, ${count('skip')} skipped`);
process.exit(count('fail') ? 1 : 0);
