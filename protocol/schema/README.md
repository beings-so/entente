# Entente schema

The shapes of the protocol, by version: parties and ids, relations and their
terms, purposes and decisions, the envelope and the origin chain, tasks and
the mailbox, the MCP binding's tool inputs and outputs, and the error codes.

| File | What it is |
|---|---|
| [`draft/schema.ts`](draft/schema.ts) | **The source of truth**, as TypeScript types with doc comments. |
| [`draft/schema.json`](draft/schema.json) | JSON Schema (draft-07), generated from `schema.ts`. Every type is under `definitions`. |
| [`draft/examples/`](draft/examples) | Examples by type. `invalid-*.json` files show what the schema must refuse. |

The [specification](../spec/draft/README.md) says what the shapes mean and
which rules apply. Where the two disagree, the specification wins.

## Using it

From TypeScript, import the types:

```ts
import type { Relation, CheckInboxOutput } from '@entente/schema/draft';
```

From any other language, validate against `schema.json`, picking a type by
its definition:

```python
from jsonschema import Draft7Validator
import json

schema = json.load(open("protocol/schema/draft/schema.json"))
validator = Draft7Validator({"$ref": "#/definitions/Envelope", **schema})
validator.validate(envelope)
```

Objects MAY carry fields the schema does not list, and implementations MUST
ignore them ([10.4](../spec/draft/10-versioning.md#104-compatibility)), so
every object allows additional properties.

## Changing it

1. Edit `draft/schema.ts`. Only `draft` changes; dated versions are frozen.
2. Run `pnpm schema:generate` to write `schema.json`.
3. Add or update an example under `draft/examples/<Type>/`, and an
   `invalid-*.json` for any rule you added.
4. Run `pnpm schema:check`: it fails when `schema.json` is out of date or an
   example does not behave.
