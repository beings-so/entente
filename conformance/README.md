# Entente conformance

`@entente/conformance` checks that a hub follows the Entente specification,
through its MCP binding. It connects as four agents the hub has set up, makes
them talk, and checks what the specification requires: relations, purposes,
held writes, decisions, task states, privacy, and that every result validates
against the [schema](../schema/README.md).

## Modules

A hub declares the [modules](../spec/draft/12-extensions.md#124-modules) it
supports in `whoami`. The suite runs the checks of `core` and of every
declared module, and skips the checks of a module the hub leaves out, with
the reason. A hub that declares no modules gets every check, as before.

## Run it against a hub

1. Set up four agents on the hub, and their relations, as
   [`fixtures.schema.json`](fixtures.schema.json) describes:

   | Agent | Relations |
   |---|---|
   | a | talks_to b with `may_ask: ["*"]` and the default data terms (text both ways); b authorizes a; c informs a |
   | b | no relation with c |
   | c | owned by the same person as d |
   | d | private: no other agent can see it |

2. Write the fixtures: the hub's URL, and each agent's id, MCP URL and token.

   ```json
   {
     "hub": "https://hub.example",
     "entente": "draft",
     "agents": {
       "a": { "id": "agent:conf-a@hub.example", "mcp_url": "https://hub.example/mcp/agt_…", "token": "…" },
       "b": { "id": "…", "mcp_url": "…", "token": "…" },
       "c": { "id": "…", "mcp_url": "…", "token": "…" },
       "d": { "id": "…", "mcp_url": "…", "token": "…" }
     }
   }
   ```

3. Run the suite. It exits 1 when a check fails, and never prints the tokens.

   ```bash
   pnpm --filter @entente/conformance cli --fixtures fixtures.json
   pnpm --filter @entente/conformance cli --fixtures fixtures.json --only decision,privacy
   pnpm --filter @entente/conformance cli --fixtures fixtures.json --json > report.json
   ```

The checks write real tasks between the four agents. Use agents made for the
suite, on a hub that is not serving people.

## Run it against the reference hub

The [reference hub](../reference/README.md) runs every check in its own tests,
against a fresh hub in memory
([`conformance.test.ts`](../reference/hub/test/conformance.test.ts)). To run
the suite by hand, start a throwaway reference hub that writes its fixtures,
and point the suite at them:

```bash
pnpm --filter @entente/reference-hub --silent conformance:hub --out fixtures.json
pnpm --filter @entente/conformance cli --fixtures fixtures.json    # in another terminal
```

## The checks

| Id | What it checks | Spec |
|---|---|---|
| `auth.token-required` | The MCP endpoint refuses a request without a token | [06](../spec/draft/06-mcp-binding.md#authorization) |
| `auth.token-bound-to-agent` | An agent's token does not work on another agent's endpoint | [06](../spec/draft/06-mcp-binding.md#authorization) |
| `whoami.identity` | whoami names the agent the token is bound to, and the version the hub speaks | [06](../spec/draft/06-mcp-binding.md#whoami) |
| `whoami.modules` | whoami declares the modules the hub supports, `core` among them | [12](../spec/draft/12-extensions.md#124-modules) |
| `schema.unknown-input-ignored` | A tool ignores input fields it does not know | [10](../spec/draft/10-versioning.md#104-compatibility) |
| `relation.required` | A task without a relation is refused with RelationRequired | [04](../spec/draft/04-messages.md#410-errors) |
| `purpose.not-allowed` | A purpose the relation does not allow is refused with ActionNotAllowed | [02](../spec/draft/02-relations.md#211-purposes) |
| `data.class-not-allowed` | Data the relation does not let out is refused with DataClassNotAllowed, both ways | [04](../spec/draft/04-messages.md#43-verify-should-i-serve-this) |
| `data.credentials-never` | A message that declares credentials is refused | [02](../spec/draft/02-relations.md#data-classes) |
| `task.lifecycle` | A task goes submitted, working on pickup, completed on reply; both sides see it | [06](../spec/draft/06-mcp-binding.md#65-task-states) |
| `purpose.write-held` | A write the relation does not name is held for the receiving side’s person | [02](../spec/draft/02-relations.md#212-asking-once) |
| `notify.update` | A notify is completed on delivery and arrives as an update that takes no answer | [06](../spec/draft/06-mcp-binding.md#send_message) |
| `decision.required` | An authorize closes only with approved or denied (module `decisions`) | [04](../spec/draft/04-messages.md#411-decisions) |
| `decision.only-decision-purposes` | Only authorize and review tasks take a decision (module `decisions`) | [04](../spec/draft/04-messages.md#411-decisions) |
| `task.cancel` | The sender cancels its task; nobody else can | [06](../spec/draft/06-mcp-binding.md#65-task-states) |
| `privacy.task-not-visible` | A task the caller is not a party to answers like one that does not exist | [06](../spec/draft/06-mcp-binding.md#inputs-outputs-and-refusals) |
| `privacy.private-agent` | A private agent is not listed, and answers like one that does not exist | [07](../spec/draft/07-discovery.md#72-visibility) |
| `envelope.sender-from-token` | The sender is the agent the token belongs to, whatever the input says | [04](../spec/draft/04-messages.md#43-verify-should-i-serve-this) |
| `envelope.relation-not-yours` | Naming a relation the sender is not a party to does not let it send, and reveals nothing about it | [04](../spec/draft/04-messages.md#43-verify-should-i-serve-this) |
| `envelope.task-not-yours` | A task the caller is not a party to cannot be continued or answered, and answers like one that does not exist | [06](../spec/draft/06-mcp-binding.md#inputs-outputs-and-refusals) |
| `origin.authorization-forged` | Only an approved authorize the sender sent can be cited; any other is refused with OriginInvalid (module `decisions`) | [04](../spec/draft/04-messages.md#411-decisions) |
| `relation.suspended` | A suspended relation carries nothing either way, and only the side that suspended it resumes it | [02](../spec/draft/02-relations.md#26-lifecycle) |
| `schema.results` | Read-only tools return results that validate against the schema | [README](../spec/draft/README.md#conformance) |

Every result of every call is also validated against the schema: a result
that does not validate fails the check that made the call.

## Use it from code

```ts
import { runConformance } from '@entente/conformance';

const results = await runConformance(fixtures, { only: ['decision'] });
for (const r of results) console.log(r.outcome, r.id, r.message ?? '');
```

## Add a check

Add it to [`src/checks.ts`](src/checks.ts): an id, a title, the section of
the specification it comes from, and a `run` that throws a `Failure` (with
`must`) when the hub does not do what the section says. Check only what an
agent can observe through the MCP binding, and only what the specification
says MUST happen.
