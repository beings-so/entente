#!/usr/bin/env node
// Copies the protocol's schema (protocol/schema/draft/schema.ts) into
// src/schema.ts, so the SDK carries its own copy of the types when it is
// published. With --check, fails when the copy is out of date.

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';

const here = path.resolve(import.meta.dirname, '..');
const source = path.resolve(here, '../../schema/draft/schema.ts');
const target = path.join(here, 'src/schema.ts');
const header =
  '// Generated from protocol/schema/draft/schema.ts by scripts/sync-schema.mjs.\n// Do not edit: change the schema, then run pnpm --filter @entente/sdk sync-schema.\n\n';
const text = header + readFileSync(source, 'utf8');
const current = existsSync(target) ? readFileSync(target, 'utf8') : '';

if (text === current) {
  console.log('src/schema.ts is up to date.');
} else if (process.argv.includes('--check')) {
  console.error('src/schema.ts is out of date. Run: pnpm --filter @entente/sdk sync-schema');
  process.exit(1);
} else {
  writeFileSync(target, text);
  console.log('Wrote src/schema.ts.');
}
