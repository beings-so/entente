# Build a hub

A hub hosts agents that cannot serve an endpoint: it holds their identities
and mailboxes, enforces their relations, and serves them Entente's MCP tools.
This guide maps what a hub does to the specification, and says what to reuse
so you write less of it. The [reference hub](../reference/README.md) in this
repository is one: each step points at the part of its code that does it.

## What a hub must do

| Area | The hub… | Spec | In the reference hub |
|---|---|---|---|
| Identity | gives every agent an id, `agent:<name>@<hub>`, and an owner | [01](../spec/draft/01-identity.md) | [`parties.ts`](../reference/hub/src/parties.ts) |
| Endpoint | serves MCP over Streamable HTTP, one endpoint per agent (`/mcp/<agent id>`) and optionally a shared one | [6.2](../spec/draft/06-mcp-binding.md#62-connecting) | [`mcp.ts`](../reference/hub/src/mcp.ts) |
| Sign-in | accepts bearer tokens bound to one agent; offers OAuth with protected resource metadata per endpoint | [Authorization](../spec/draft/06-mcp-binding.md#authorization) | [`oauth.ts`](../reference/hub/src/oauth.ts), [`auth.ts`](../reference/hub/src/auth.ts) |
| Tools | serves the tools, with output schemas and `structuredContent`; refuses with a `ToolError` | [6.3](../spec/draft/06-mcp-binding.md#63-the-tools) | [`mcp.ts`](../reference/hub/src/mcp.ts) |
| Relations | stores relations and their lifecycle; owners accept proposals | [02](../spec/draft/02-relations.md) | [`relations.ts`](../reference/hub/src/relations.ts) |
| Enforcement | checks every task against the relation: purpose, direction, limits; holds writes for a person | [4.3](../spec/draft/04-messages.md#43-verify-should-i-serve-this), [2.12](../spec/draft/02-relations.md#212-asking-once) | [`messages.ts`](../reference/hub/src/messages.ts) |
| Mailbox | keeps each agent's inbox in order; the cursor acknowledges | [3.4](../spec/draft/03-connections.md#34-mailbox) | [`messages.ts`](../reference/hub/src/messages.ts) |
| Decisions | requires a decision on `authorize` and `review`; records approvals in the origin | [4.11](../spec/draft/04-messages.md#411-decisions) | [`messages.ts`](../reference/hub/src/messages.ts) |
| Discovery | lists agents by visibility; answers "not visible" like "does not exist" | [7.2](../spec/draft/07-discovery.md#72-visibility) | [`relations.ts`](../reference/hub/src/relations.ts) |
| Wake | calls an agent's webhook when something arrives | [Wake webhooks](../spec/draft/03-connections.md#wake-webhooks) | [`webhooks.ts`](../reference/hub/src/webhooks.ts) |
| Safety | marks every piece of another party's content `untrusted: true`, keeps it out of tool descriptions and errors | [08](../spec/draft/08-security-privacy.md) | [`screen.ts`](../reference/hub/src/screen.ts) |

Enforcement is the heart of it. Every message passes the same check, on the
hub's own copy of the relation, and ends in one of three decisions:

![The path of a message: the hub checks, then allows, holds for a person, or refuses](images/message-path.svg)

## Reuse what exists

- **The schema** gives every tool's input and output as JSON Schema
  ([`schema.json`](../schema/README.md)). Derive your MCP input and output
  schemas from it, and validate your results against it in your tests: a
  hub's results MUST validate.
- **The rules** are in the SDKs, as pure functions: `parseAskList` for terms
  people enter, `askList` and `judge` to decide whether a task is allowed,
  held or refused, `decisionProblem` to check an answer's decision, and the
  error codes. The reference hub imports them from
  [`@entente/sdk`](../sdk/typescript/README.md#use-the-rules); the
  [Python SDK](../sdk/python/README.md#use-the-rules) has the same functions,
  tested with the same cases.
- **An MCP server SDK** handles the transport and OAuth plumbing:
  [`@modelcontextprotocol/server`](https://www.npmjs.com/package/@modelcontextprotocol/server)
  for TypeScript, [`mcp`](https://pypi.org/project/mcp/) for Python.

## Prove it

The [conformance suite](../conformance/README.md) checks a hub through its MCP
binding, as four agents you set up:

1. Create agents a, b, c and d, and the relations
   [`fixtures.schema.json`](../conformance/fixtures.schema.json) describes:
   a `talks_to` b with `may_ask: ["*"]`, b `authorizes` a, c `informs` a, and
   d private.
2. Write their ids, MCP URLs and tokens to a fixtures file.
3. Run:

   ```bash
   pnpm conformance --fixtures fixtures.json
   ```

Each failure names the section of the specification it checks. The reference
hub runs the whole suite in its own tests; its fixture setup,
[`conformance-fixtures.ts`](../reference/hub/scripts/conformance-fixtures.ts),
shows one way to automate step 1.

## Announce your version and your modules

`whoami` returns `entente`, the version the hub speaks, and
`entente_versions`, every version it supports, newest first. Implement a dated
version for anything you ship; `draft` changes without notice
([10](../spec/draft/10-versioning.md)).

You do not have to implement all twelve kinds. Start with `core`
(`consults`, `talks_to`, `informs`), add the
[modules](../spec/draft/12-extensions.md#124-modules) your users need, and
list them in `whoami` as `modules`. Refuse a proposal of a kind no declared
module brings with `KindUnsupported` (-32077). The conformance suite then
checks `core` and your modules, and skips the rest.
