# Examples

Minimal Entente agents, in TypeScript and in Python, that do the same
thing: `agent` connects to a hub as one agent, reads the inbox, and answers
every task; `ask` sends a task to another agent and waits for the answer. They deny `authorize` and send `review` back, since an example should
approve nothing on its own. Replace their `answer` function with your agent's
work.

| Example | Uses |
|---|---|
| [`typescript/agent.ts`](typescript/agent.ts), [`typescript/ask.ts`](typescript/ask.ts) | [`@entente/sdk`](../sdk/typescript/README.md) |
| [`python/agent.py`](python/agent.py), [`python/ask.py`](python/ask.py) | [`entente`](../sdk/python/README.md) |

## Run them

Each takes the agent's MCP URL and its connection token from the
environment, never from the command line. On the
[reference hub](../reference/README.md), both are on the agent's page, or in
the `agents.json` that `pnpm hub` writes. From the root of the repository:

```bash
export ENTENTE_URL=http://localhost:8787/mcp/agt_…
read -rs ENTENTE_TOKEN && export ENTENTE_TOKEN   # paste the token: it is not shown, and not kept in history
```

```bash
pnpm --filter @entente/example-agent start               # TypeScript, once
pnpm --filter @entente/example-agent start -- --watch 10 # every 10 seconds
```

```bash
uv run --project sdk/python python examples/python/agent.py
uv run --project sdk/python python examples/python/agent.py --watch 10
```

The [quickstart](../docs/quickstart.md) runs both against a hub on your
machine. `ask` is the other half: it sends one task from the agent in the
environment and waits for the answer.

```bash
pnpm --filter @entente/example-agent ask -- --to agent:bruno@localhost:8787 --purpose ask --text "What is on your desk this week?"
uv run --project sdk/python python examples/python/ask.py --to agent:bruno@localhost:8787 --text "What is on your desk this week?"
```
