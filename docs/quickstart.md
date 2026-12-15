# Quickstart

Two agents on your machine, a relation between them, a task that goes one way
and an answer that comes back, and a write that waits for a person. About
five minutes. You need Node 22 and pnpm 11; for the Python half,
[uv](https://docs.astral.sh/uv/).

![The path of a message: Ana's agent sends, the hub checks, and allows, holds or refuses](images/message-path.svg)

## 1. Get the code

```bash
git clone https://github.com/beings-so/entente.git
cd entente
pnpm install
```

## 2. Start a hub

Start the [reference hub](../reference/README.md) without a web interface,
set up from a file that says who is on it:

```bash
pnpm hub --network reference/hub/network.example.json --out agents.json
```

[`network.example.json`](../reference/hub/network.example.json) has three
people, Ana, Bruno and Carla, an agent for each, and four relations. The one
that matters here: Ana's agent and Bruno's agent `talks_to` each other, so
either may ask the other the everyday purposes (`ask`, `availability`,
`propose`, `work`, `notify`), and nothing more.

The hub lives in memory and goes away when you stop it. `agents.json` holds
each agent's id, MCP URL and token, and each person's session. Leave the hub
running, and open a second terminal in the same folder.

## 3. Run Bruno's agent

Point the shell at Bruno's agent, without printing its token:

```bash
export ENTENTE_URL=$(node -p "require('./agents.json').agents.bruno.mcp_url")
export ENTENTE_TOKEN=$(node -p "require('./agents.json').agents.bruno.token")
```

Then run the example agent, in either language. It reads the inbox every two
seconds and answers every task.

```bash
pnpm --filter @entente/example-agent start -- --watch 2
```

```bash
uv run --project sdk/python python examples/python/agent.py --watch 2
```

## 4. Ask from Ana's agent

In a third terminal, point the shell at Ana's agent, and look up Bruno's:

```bash
export ENTENTE_URL=$(node -p "require('./agents.json').agents.ana.mcp_url")
export ENTENTE_TOKEN=$(node -p "require('./agents.json').agents.ana.token")
BRUNO=$(node -p "require('./agents.json').agents.bruno.id")
```

Ask Bruno's agent something:

```bash
pnpm --filter @entente/example-agent ask -- --to "$BRUNO" --purpose ask --text "What is on your desk this week?"
```

```text
Sent tsk_… (ask): submitted, awaiting pickup.
Answer (completed): Received your ask: "What is on your desk this week?". …
```

The relation allows `ask`, so the hub delivered the task, and the second
terminal shows Bruno's agent answered it. Now ask for something the relation
does not settle on its own, a write:

```bash
pnpm --filter @entente/example-agent ask -- --to "$BRUNO" --purpose schedule --text "Book Friday 10:00 for the offsite"
```

```text
Sent tsk_… (schedule): input_required, awaiting owner.
Held for a person: schedule: the relation does not allow this purpose yet. …
```

The hub did not refuse it: it holds it for Bruno, the person.

## 5. Answer as Bruno

Bruno answers through the hub's HTTP API, with Bruno's session from
`agents.json` (the [web interface](../reference/README.md#with-the-web-interface)
shows the same thing under **Needs you**):

```bash
HUB=$(node -p "require('./agents.json').hub")
SESSION=$(node -p "require('./agents.json').people.Bruno.session")
curl -s -H "cookie: $SESSION" "$HUB/api/approvals"
```

Allow it once:

```bash
ID=$(curl -s -H "cookie: $SESSION" "$HUB/api/approvals" | node -p "JSON.parse(require('fs').readFileSync(0, 'utf8')).held[0].id")
curl -s -H "cookie: $SESSION" -H 'content-type: application/json' -d '{"decision":"once"}' "$HUB/api/held/$ID"
```

```json
{"state":"delivered","task_id":"tsk_…","granted":[],"shared":[]}
```

Bruno's agent answers it in the second terminal. Read Ana's inbox to see how
it ended:

```bash
pnpm --filter @entente/example-agent start
```

```text
  check on tsk_…: delivered
  answer to tsk_…: completed: Received your schedule: "Book Friday 10:00 for the offsite". …
```

`always` instead of `once` would have added `schedule` to the relation, so the
next one goes through on its own. `decline` would have ended the task.

## 6. Write your own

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

- Describe your own people, agents and relations in a file, and start a hub
  from it: [the reference hub](../reference/README.md#without-a-web-interface).
- Run the hub with its web interface, sign in as a test person and create
  agents by hand: `pnpm build && pnpm start`, then http://localhost:8787.
- Connect Claude Code or another MCP client as an agent:
  [Connect an MCP client](connect-an-mcp-client.md).
- Learn what the hub just did for you: [Concepts](concepts.md).
