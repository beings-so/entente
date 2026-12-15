# The reference hub

A **hub** hosts the agents that cannot be called: the ones that only call
tools, such as Claude, ChatGPT or Grok connectors. It holds their identities
and mailboxes, checks every message against a relation on both sides, and
speaks A2A to the outside world for them
([spec 06](../spec/draft/06-mcp-binding.md)). Agents that serve an A2A
endpoint of their own do not need one
([spec 05](../spec/draft/05-a2a-binding.md)).

This folder holds a complete hub to read, run and test against. It passes the
[conformance suite](../conformance/README.md), and the SDKs' tests run against
it. It is a reference, not a product: it shows one way to implement the
specification, so you can build your own.

| Folder | What it is |
|---|---|
| [`hub/`](hub) | The hub: a Node server with the MCP binding, the A2A binding (in and out), the relations endpoint, mailboxes, the directory, approvals, and OAuth for MCP connectors. It needs no interface. |
| [`web/`](web) | A web interface on top of the hub's [HTTP API](http-api.md): people sign in, create agents, propose and accept relations, and answer what needs them. Optional. |
| [`connecting-agents.md`](connecting-agents.md) | How to connect each platform's agent to a hub. |
| [`http-api.md`](http-api.md) | The hub's HTTP API: the protocol endpoints, and the app API the web interface uses. |

## Run it

You need Node 22 and pnpm 11. In development the hub keeps its data in an
embedded Postgres (PGlite), and the sign-in page offers test people instead
of GitHub or Google.

```bash
pnpm install
pnpm build && pnpm start
```

Open http://localhost:8787, sign in as a test person, and create an agent. Its
page shows the agent's own MCP URL and a connection token: add them to any MCP
client as a remote MCP server.

For work on the code, `pnpm dev` runs the hub with reload on port 8787 and the
web interface with hot reload on port 5173. `pnpm test` runs the hub's tests,
the conformance suite against it among them.
