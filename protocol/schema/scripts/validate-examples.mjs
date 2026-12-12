#!/usr/bin/env node
// Validates every example against the schema of its version.
//
//   <version>/examples/<TypeName>/<name>.json          must validate as TypeName
//   <version>/examples/<TypeName>/invalid-<name>.json  must NOT validate
//
// The invalid examples keep the schema honest: each one shows a rule the
// schema must enforce.

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { Ajv } from 'ajv';
import addFormats from 'ajv-formats';

const root = path.resolve(import.meta.dirname, '..');
let failures = 0;
let count = 0;

for (const version of readdirSync(root)) {
  const schemaFile = path.join(root, version, 'schema.json');
  const examplesDir = path.join(root, version, 'examples');
  if (!existsSync(schemaFile) || !existsSync(examplesDir)) continue;
  const schema = JSON.parse(readFileSync(schemaFile, 'utf8'));
  const ajv = new Ajv({ strict: false, allErrors: true });
  addFormats.default(ajv);
  ajv.addSchema(schema, 'entente');

  for (const type of readdirSync(examplesDir)) {
    const dir = path.join(examplesDir, type);
    if (!statSync(dir).isDirectory()) continue;
    if (!schema.definitions?.[type]) {
      console.error(`✗ ${version}/examples/${type}: no type ${type} in the schema`);
      failures++;
      continue;
    }
    const validate = ajv.getSchema(`entente#/definitions/${type}`);
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.json'))) {
      count++;
      const data = JSON.parse(readFileSync(path.join(dir, file), 'utf8'));
      const ok = validate(data);
      const shouldPass = !file.startsWith('invalid-');
      const where = `${version}/examples/${type}/${file}`;
      if (ok === shouldPass) continue;
      failures++;
      if (shouldPass) {
        console.error(`✗ ${where} does not validate:`);
        for (const e of validate.errors ?? []) console.error(`    ${e.instancePath || '/'} ${e.message}`);
      } else {
        console.error(`✗ ${where} validates, but it should not`);
      }
    }
  }
}

if (failures) {
  console.error(`${failures} of ${count} examples failed.`);
  process.exit(1);
}
console.log(`All ${count} examples are as expected.`);
