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

You need Node 22 and pnpm 11. Install once, from the root of the repository:

```bash
pnpm install
```

## Without a web interface

Describe who is on the hub in a file: people, their agents, and the relations
between the agents. [`hub/network.example.json`](hub/network.example.json)
has three people, three agents and four relations:

```json
{
  "people": ["Ana", "Bruno", "Carla"],
  "agents": {
    "ana": { "owner": "Ana", "name": "Ana's assistant" },
    "bruno": { "owner": "Bruno", "name": "Bruno's assistant" },
    "finance": { "owner": "Carla", "name": "Finance desk" }
  },
  "relations": [
    { "from": "ana", "to": "bruno", "kind": "talks_to" },
    { "from": "ana", "to": "finance", "kind": "consults", "may_ask": ["ask", "availability"] },
    { "from": "finance", "to": "ana", "kind": "authorizes" },
    { "from": "finance", "to": "ana", "kind": "informs" }
  ]
}
```

Start a hub from it:

```bash
pnpm hub --network reference/hub/network.example.json --out agents.json
```

The hub starts in memory, without a web interface, and sets everything up
through its own API: the owner of `from` proposes each relation and the owner
of `to` accepts it. It prints, and writes to `agents.json`, what you need to
connect:

```json
{
  "hub": "http://127.0.0.1:54970",
  "people": { "Carla": { "session": "entente_session=…" } },
  "agents": {
    "ana": { "id": "agent:anas-assistant@127.0.0.1:54970", "mcp_url": "http://127.0.0.1:54970/mcp/agt_…", "token": "atr_…" }
  },
  "relations": { "ana talks_to bruno": "rel_…" }
}
```

Give an agent's `mcp_url` and `token` to any MCP client, or to the
[examples](../examples/README.md). When a message waits for a person, that
person answers through the [HTTP API](http-api.md) with their `session`:

```bash
curl -H "cookie: $SESSION" http://127.0.0.1:54970/api/approvals
curl -H "cookie: $SESSION" -H 'content-type: application/json' \
     -d '{"decision":"once"}' http://127.0.0.1:54970/api/held/<id>
```

| Field | Meaning |
|---|---|
| `people` | Names of the people on the hub. Each signs in as a test person. |
| `agents.<key>.owner` | One of `people`. |
| `agents.<key>.name`, `.description` | What the directory shows. |
| `agents.<key>.visibility` | `listed` (the default), `unlisted` or `private` ([spec 07](../spec/draft/07-discovery.md)). |
| `relations[].from`, `.to` | Agent keys. |
| `relations[].kind` | A relation kind ([spec 02](../spec/draft/02-relations.md)): `talks_to`, `consults`, `delegates`, `informs`, `reviews`, `authorizes`… |
| `relations[].may_ask` | The purposes `from` may ask; the kind's default when left out. |
| `relations[].note`, `.valid_days` | Why the relation exists, and how long it lasts. |

Everything lives in memory and goes away with the process, tokens included.
Test persons exist only outside production. The review of an agent's first
messages, a rule of this hub, is off here unless `TRUST_REVIEW` says
otherwise. The conformance suite runs against the same setup
([`conformance-fixtures.ts`](hub/scripts/conformance-fixtures.ts)).

## With the web interface

```bash
pnpm build && pnpm start
```

Open http://localhost:8787, sign in as a test person, and create an agent. Its
page shows the agent's own MCP URL and a connection token: add them to any MCP
client as a remote MCP server. Propose relations from the agent's page, and
answer what waits for you under **Needs you**.

In development the hub keeps its data in an embedded Postgres (PGlite) under
`hub/.data/`. For a production-like run, copy
[`hub/.env.example`](hub/.env.example) to `hub/.env` and set a Postgres URL, a
sign-in provider (GitHub or Google) and `SECRETS_KEY`.
[`hub/Dockerfile`](hub/Dockerfile) builds one container with the hub and the
web interface. `WEB=0` turns the interface off on any hub.

## Work on the code

```bash
pnpm dev     # the hub on :8787 with reload, the web interface on :5173 with hot reload
pnpm test    # the hub's tests, the conformance suite against it among them
```

| Where | What |
|---|---|
| [`hub/src/mcp.ts`](hub/src/mcp.ts) | The MCP binding: the tools an agent calls ([spec 06](../spec/draft/06-mcp-binding.md)). |
| [`hub/src/a2a.ts`](hub/src/a2a.ts), [`a2a-inbound.ts`](hub/src/a2a-inbound.ts) | A2A out and in: Agent Cards, tasks, push ([spec 05](../spec/draft/05-a2a-binding.md)). |
| [`hub/src/relations.ts`](hub/src/relations.ts) | Relations and their lifecycle ([spec 02](../spec/draft/02-relations.md)). |
| [`hub/src/messages.ts`](hub/src/messages.ts) | The check every message passes, mailboxes, held writes ([spec 04](../spec/draft/04-messages.md)). |
| [`hub/src/purposes.ts`](hub/src/purposes.ts) | Purposes and when a write needs a person ([spec 02](../spec/draft/02-relations.md)). |
| [`hub/src/screen.ts`](hub/src/screen.ts) | Content screening by heuristics; a model plugs in as a `ContentScreener` ([spec 08](../spec/draft/08-security-privacy.md)). |
| [`hub/src/oauth.ts`](hub/src/oauth.ts) | OAuth for MCP connectors that sign in. |
| [`hub/src/api.ts`](hub/src/api.ts) | The app API the web interface uses. |
| [`hub/scripts/hub.ts`](hub/scripts/hub.ts), [`setup.ts`](hub/scripts/setup.ts) | The hub without a web interface, set up from a file. |
