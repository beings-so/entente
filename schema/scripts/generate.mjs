#!/usr/bin/env node
// Generates <version>/schema.json from <version>/schema.ts for every version
// folder. With --check, fails instead of writing when a schema.json is out of
// date, so CI catches a schema.ts change that was not regenerated.

import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createGenerator } from 'ts-json-schema-generator';

const root = path.resolve(import.meta.dirname, '..');
const check = process.argv.includes('--check');

const versions = readdirSync(root).filter((d) => existsSync(path.join(root, d, 'schema.ts')));
let stale = 0;

for (const version of versions) {
  const source = path.join(root, version, 'schema.ts');
  const target = path.join(root, version, 'schema.json');
  const schema = createGenerator({
    path: source,
    tsconfig: path.join(root, 'tsconfig.json'),
    type: '*',
    expose: 'export',
    topRef: true,
    jsDoc: 'extended',
    additionalProperties: true,
    sortProps: true,
    skipTypeCheck: true,
  }).createSchema('*');
  schema.$id = `https://entente.example/schema/${version}/schema.json`;
  schema.title = `Entente schema, version ${version}`;
  const text = `${JSON.stringify(schema, null, 2)}\n`;
  const current = existsSync(target) ? readFileSync(target, 'utf8') : '';
  if (text === current) {
    console.log(`${version}/schema.json is up to date.`);
  } else if (check) {
    console.error(`${version}/schema.json is out of date. Run: pnpm schema:generate`);
    stale++;
  } else {
    writeFileSync(target, text);
    console.log(`Wrote ${version}/schema.json (${Object.keys(schema.definitions ?? {}).length} definitions).`);
  }
}

if (stale) process.exit(1);
