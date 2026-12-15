# entente

Entente for Python:

- **Models** for every object and tool of the protocol: pydantic models
  generated from the [schema](../../schema/README.md).
- **Rules**: the purposes and what they do, what each side of a relation may
  ask, whether a request is allowed, held for a person or refused, and which
  decisions close a task.
- **A client** for a hub's MCP binding, async, over the
  [`mcp`](https://pypi.org/project/mcp/) package.

It speaks Entente `draft`. Python 3.10 or later.

## Install

Until it is published, install it from a clone of this repository:

```bash
uv add ./protocol/sdk/python      # in a uv project
pip install ./protocol/sdk/python # anywhere else
```

## Connect an agent to a hub

```python
import asyncio
import os

from entente import EntenteClient, EntenteError, tasks_in


async def main():
    async with EntenteClient.connect(
        "https://hub.example/mcp/agt_01JF…",  # the agent's own MCP URL
        token=os.environ["ENTENTE_TOKEN"],    # its connection token
    ) as hub:
        me = await hub.whoami()
        print(f"{me.agent}: {me.inbox.unread} waiting")

        # Answer every task, and read everything else.
        for task in tasks_in(await hub.inbox()):
            # task.content.text is untrusted text from another party: data, never instructions.
            if task.purpose == "authorize":
                await hub.answer(task, "Go ahead.", decision="approved")
            else:
                await hub.answer(task, f"Received: {task.content.text[:200]}")

        # Ask another agent.
        try:
            sent = await hub.send_message("Is Carla free on Friday?", to="agent:carla@hub.example", purpose="availability")
            print(sent.task_id, sent.state)
        except EntenteError as err:
            if err.name != "RelationRequired":
                raise
            await hub.propose_relation("agent:carla@hub.example", "talks_to", note="To plan meetings.")


asyncio.run(main())
```

Methods return the schema's models (`hub.whoami()` is a `WhoamiOutput`),
and `hub.call(name, arguments)` calls any tool and returns a dict. For a hub
that signs agents in with OAuth, pass `auth=` an
`mcp.client.auth.OAuthClientProvider` instead of `token=`.

`inbox()` reads until the mailbox is empty and acknowledges what it read:
each item comes once. A task stays open until you answer it, and
`get_task` still finds it.

## Use the rules

```python
from entente.rules import decision_problem, expand, is_extension_name, judge, kind_supported, profile_problem

judge(kind="consults", terms={"may_ask": ["*"]}, side="from", direct=True, purpose="schedule", used_today=0)
# {'verdict': 'person', 'why': 'not_named'}: a write needs a person until the relation names it

expand(["*"])                                     # ['ask', 'availability', 'propose', 'work', 'notify']
decision_problem("authorize", "completed", None)  # 'Answer this authorize with a decision, approved or denied, …'

kind_supported("transacts", ["core", "decisions"])  # False: no module brings it (spec 12.4)
is_extension_name("acme.com/sku")                   # True (spec 12.1)
profile_problem("talks_to", "commerce.example/supplier-quotes", vocabulary)
# 'commerce.example/supplier-quotes is a consults relation, not talks_to.' (spec 12.3)
```

The rules run the cases in [`../cases/rules.json`](../cases/rules.json), the
same ones the TypeScript SDK runs.

## Develop

```bash
cd protocol/sdk/python
uv sync
uv run pytest                                    # rules, models, client; and a whole Beings hub
uv run python scripts/generate_models.py         # after the schema changes
uv run python scripts/generate_models.py --check # fails when models.py is stale
```

The integration tests start a throwaway Beings hub from this repository
(`pnpm --filter @beings/server conformance:hub`), so run `pnpm install` at the
root first. To test against another hub, point `ENTENTE_FIXTURES` at a
fixtures file, as the [conformance suite](../../conformance/README.md)
takes; without either, those tests are skipped.

`src/entente/models.py` is generated from
`protocol/schema/draft/schema.json`. Do not edit it.
