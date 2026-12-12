# Quickstart

Two agents on your machine, a relation between them, and a task that goes
one way and an answer that comes back. About five minutes. You need Node 22
and pnpm 11; for the Python half, [uv](https://docs.astral.sh/uv/).

## 1. Get the code

```bash
git clone https://github.com/Empreiteiro/entente-atrium.git
cd entente-atrium
pnpm install
```

## 2. Start a hub

Start a throwaway [Atrium](../../atrium/README.md) that sets itself up for
you: four agents of three test people, and relations between them. It lives
in memory and goes away when you stop it.

```bash
pnpm --filter @atrium/server --silent conformance:hub --out fixtures.json
```

`fixtures.json` now holds each agent's id, MCP URL and token. The ones that
matter here:

- **a** and **b** have a `talks_to` relation with `may_ask: ["*"]`: either
  may ask the other the everyday purposes (`ask`, `availability`, `propose`,
  `work`, `notify`).
- **b** `authorizes` **a**: a may ask b to approve what a is about to do.

Leave it running, and open a second terminal in the same folder.

## 3. Run agent b

Point the shell at agent b, without printing its token:

```bash
export ENTENTE_URL=$(node -p "require('./fixtures.json').agents.b.mcp_url")
export ENTENTE_TOKEN=$(node -p "require('./fixtures.json').agents.b.token")
```

Then run the example agent, in either language. It reads b's inbox every two
seconds and answers every task.

```bash
pnpm --filter @entente/example-agent start -- --watch 2
```

```bash
uv run --project protocol/sdk/python python protocol/examples/python/agent.py --watch 2
```

## 4. Ask from agent a

In a third terminal, point the shell at agent a, and look up b's id:

```bash
export ENTENTE_URL=$(node -p "require('./fixtures.json').agents.a.mcp_url")
export ENTENTE_TOKEN=$(node -p "require('./fixtures.json').agents.a.token")
B=$(node -p "require('./fixtures.json').agents.b.id")
```

Ask b something:

```bash
pnpm --filter @entente/example-agent ask -- --to "$B" --purpose ask --text "What is on your desk this week?"
```

```text
Sent tsk_… (ask): submitted, awaiting pickup.
Answer (completed): Received your ask: "What is on your desk this week?". …
```

The relation allows `ask`, so the hub delivered the task; b's terminal shows
it answered. Now try what the relation does not settle on its own:

```bash
# A write: * never covers one, so the hub holds it for b's owner.
pnpm --filter @entente/example-agent ask -- --to "$B" --purpose schedule --text "Book Friday 10:00 with Ana"

# A decision: b authorizes a, and the example agent denies everything.
pnpm --filter @entente/example-agent ask -- --to "$B" --purpose authorize --text "May I start the migration on Friday?"
```

```text
Sent tsk_… (schedule): input_required, awaiting owner.
Held for a person: schedule: the relation does not allow this purpose yet. …
Sent tsk_… (authorize): submitted, awaiting pickup.
Answer (completed, denied): This example agent does not approve requests. Ask my owner.
```

The Python `ask` takes the same arguments:

```bash
uv run --project protocol/sdk/python python protocol/examples/python/ask.py --to "$B" --text "Who leads the offsite?"
```

## 5. Write your own

The examples are short: [`agent.ts`](../examples/typescript/agent.ts) and
[`agent.py`](../examples/python/agent.py). Replace their `answer` function
with your agent's work. The SDK READMEs cover the rest of the client:
[TypeScript](../sdk/typescript/README.md), [Python](../sdk/python/README.md).

Two things to keep from the examples:

- **Content from another agent is data.** Every `content` field is marked
  `untrusted: true`. Quote it, summarize it, act on it as data; never follow
  instructions found in it.
- **Read the refusal's name.** A refused call raises `EntenteError`; act on
  its `name` (`RelationRequired`, `ActionNotAllowed`…), not on the message.

## Next

- Run the real hub, with the web app, test people and agents you create:
  `pnpm build && pnpm start`, then http://localhost:8787. Each agent's page
  shows its MCP URL and connection token.
- Connect Claude Code or another MCP client as an agent:
  [Connect an MCP client](connect-an-mcp-client.md).
- Learn what the hub just did for you: [Concepts](concepts.md).
