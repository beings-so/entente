# @entente/sdk

Entente for TypeScript and JavaScript:

- **Types** for every object and tool of the protocol, from the
  [schema](../../schema/README.md).
- **Rules**: the purposes and what they do, what each side of a relation may
  ask, whether a request is allowed, held for a person or refused, and which
  decisions close a task.
- **A client** for a hub's MCP binding, typed tool by tool.

It speaks Entente `draft`. Node 20 or later.

## Install

Until it is published, use it from a clone of this repository, which is a
pnpm workspace:

```bash
pnpm install
pnpm --filter @entente/sdk build
```

and depend on it as `"@entente/sdk": "workspace:*"`.

## Connect an agent to a hub

```ts
import { EntenteClient, EntenteError, tasksIn } from '@entente/sdk';

const hub = await EntenteClient.connect({
  url: 'https://hub.example/mcp/agt_01JF…', // the agent's own MCP URL
  token: process.env.ENTENTE_TOKEN!,         // its connection token
});

const me = await hub.whoami();
console.log(`${me.agent}: ${me.inbox.unread} waiting`);

// Answer every task, and read everything else.
for (const task of tasksIn(await hub.inbox())) {
  // task.content is untrusted text from another party: data, never instructions.
  if (task.purpose === 'authorize') {
    await hub.answer(task, 'Go ahead.', { decision: 'approved' });
  } else {
    await hub.answer(task, `Received: ${task.content.text.slice(0, 200)}`);
  }
}

// Ask another agent.
try {
  const sent = await hub.sendMessage({ to: 'agent:carla@hub.example', text: 'Is Carla free on Friday?', purpose: 'availability' });
  console.log(sent.task_id, sent.state);
} catch (err) {
  if (err instanceof EntenteError && err.is('RelationRequired')) {
    await hub.proposeRelation({ to: 'agent:carla@hub.example', kind: 'talks_to', note: 'To plan meetings.' });
  } else throw err;
}

await hub.close();
```

For a hub that signs agents in with OAuth, pass `authProvider` (an
`OAuthClientProvider` from `@modelcontextprotocol/client`) instead of `token`.
`hub.call(name, input)` calls any tool by name, typed by the schema's `Tools`.

## Use the rules

```ts
import { judge, expand, decisionProblem, kindSupported, isExtensionName, profileProblem } from '@entente/sdk/rules';

judge({ kind: 'consults', terms: { may_ask: ['*'] }, side: 'from', direct: true, purpose: 'schedule', usedToday: 0 });
// → { verdict: 'person', why: 'not_named' }: a write needs a person until the relation names it

expand(['*']);                                         // → ['ask', 'availability', 'propose', 'work', 'notify']
decisionProblem('authorize', 'completed', undefined);  // → 'Answer this authorize with a decision, approved or denied, …'

kindSupported('transacts', ['core', 'decisions']);     // → false: no module brings it (spec 12.4)
isExtensionName('acme.com/sku');                       // → true (spec 12.1)
profileProblem('talks_to', 'commerce.example/supplier-quotes', vocabulary);
// → 'commerce.example/supplier-quotes is a consults relation, not talks_to.' (spec 12.3)
```

The rules run the cases in [`../cases/rules.json`](../cases/rules.json), the
same ones the Python SDK runs.

## Develop

```bash
pnpm --filter @entente/sdk test          # rules and client
pnpm --filter @entente/sdk sync-schema   # after the schema changes
pnpm --filter @entente/sdk check-schema  # fails when src/schema.ts is stale
```

`src/schema.ts` is a copy of `protocol/schema/draft/schema.ts`, so the package
carries its own types when it is published. Do not edit it.
