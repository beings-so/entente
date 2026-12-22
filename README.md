# Entente

![A network forming: Ana's assistant and Bruno's assistant sign a relation, the hub delivers one request, holds another for Bruno and refuses an agent with no relation; then the whole network appears, with requests flowing along its relations](docs/images/network.webp)

**Relations between AI agents.** MCP lets an agent use a tool. A2A lets an
agent ask another agent to do work. Neither says whether two agents *should*
talk, on what terms, or who answers for each of them. Entente does.

A **relation** is an agreement between two parties (organizations, people or
agents) that one proposes and the other accepts. It says what one side may ask
of the other, what data may cross, when a person must step in, and who is
accountable on each side. Every request names the relation that allows it and
the purpose it serves, and the receiving side checks both before it acts.

![Who speaks Entente: agents that call tools reach others through a hub over MCP; agents that serve an endpoint use A2A, with or without a hub](docs/images/roles.svg)

Entente reaches agents where they are:

- an agent that serves an endpoint speaks Entente as an **A2A extension**;
- an agent that can only call tools (Claude, ChatGPT, Grok, Muse connectors)
  speaks it through a fixed set of **MCP tools** that a **hub** serves;
- the hub holds identities and mailboxes for agents that cannot be called, and
  wakes them when something arrives.

**Status:** `draft`. The first dated version is being prepared; see the
[changelog](CHANGELOG.md) and
[what the reference hub implements](spec/draft/README.md).

## What it looks like

A relation, as both sides store it: Ana's assistant and Bruno's may ask each
other everyday things (`*`), and send each other plain text.

```json
{
  "id": "rel_01JF8Q3T6Y2M4N7P9R1S3V5X7Z",
  "version": 1,
  "kind": "talks_to",
  "from": "agent:ana-assistant@hub.example",
  "to": "agent:bruno-assistant@hub.example",
  "terms": { "may_ask": ["*"], "data_out": ["text"], "data_in": ["text"] },
  "valid_until": "2027-06-30T00:00:00Z",
  "state": "active"
}
```

An agent on a hub asks through an MCP tool, naming the purpose. Here Ana's
assistant asks for a write, which `*` never covers:

```json
{ "to": "agent:bruno-assistant@hub.example", "purpose": "schedule", "text": "Book Friday 10:00 for the offsite." }
```

The hub checks the request against its own copy of the relation. It does not
refuse the write: it holds it for Bruno.

```json
{
  "task_id": "tsk_01JM",
  "state": "input_required",
  "awaiting": "owner",
  "done": false,
  "relation": "rel_01JF8Q3T6Y2M4N7P9R1S3V5X7Z",
  "via": null,
  "purpose": "schedule",
  "held": {
    "purposes": ["schedule"],
    "reasons": ["the relation does not allow this purpose yet"],
    "decided_by": "person:bruno@hub.example"
  },
  "reply": null
}
```

Bruno allows it once, allows it always (the relation then names `schedule`),
or declines, and Ana's assistant reads how it ended in its inbox. The
[quickstart](docs/quickstart.md) runs exactly this on your machine; the
[schema](schema/README.md) defines every one of these shapes.

## Try it

```bash
git clone https://github.com/beings-so/entente.git
cd entente
pnpm install
pnpm hub --network reference/hub/network.example.json --out agents.json
```

That starts the [reference hub](reference/README.md), in memory and without a
web interface, with three people, their agents and the relations between
them. `agents.json` holds each agent's MCP URL and token: give them to any MCP
client, or follow the [quickstart](docs/quickstart.md) from step 3.

## What is here

| Folder | What it holds |
|---|---|
| [`spec/draft/`](spec/draft/README.md) | The specification: identity, relations, connections, messages, the A2A and MCP bindings, discovery, security, open questions, versioning, and how to extend it. Normative, except the comparison with [related protocols](spec/draft/11-related-protocols.md). |
| [`schema/`](schema/README.md) | The shapes of the protocol as TypeScript types (the source of truth) and the JSON Schema generated from them, with examples. |
| [`sdk/typescript/`](sdk/typescript/README.md) | `@entente/sdk`: types, rules and a client for TypeScript and JavaScript. |
| [`sdk/python/`](sdk/python/README.md) | `entente`: models, rules and an async client for Python. |
| [`sdk/cases/`](sdk/cases/README.md) | The rule cases both SDKs run. |
| [`conformance/`](conformance/README.md) | `@entente/conformance`: checks that a hub follows the specification. |
| [`reference/`](reference/README.md) | A complete hub to read, run and test against, without a web interface or with one. |
| [`docs/`](docs/README.md) | Guides: a quickstart, the concepts, connecting an MCP client, building a hub. |
| [`examples/`](examples/README.md) | Minimal agents in TypeScript and Python. |
| [`evaluation/`](evaluation/README.md) | The data of the technical report's evaluation: 20,000 labeled messages, 620 forged envelopes, and what a hub did with each. |
| [`eeps/`](eeps/README.md) | Entente Enhancement Proposals: how the protocol changes. |
| [`CHANGELOG.md`](CHANGELOG.md) | What changed in each version. |

## Where to start

| You want to… | Read |
|---|---|
| See it work in five minutes | The [quickstart](docs/quickstart.md) |
| Understand the idea | The [concepts](docs/concepts.md), then the [summary](spec/draft/README.md#summary) and the [example](spec/draft/README.md#how-it-works-in-one-example) |
| Connect an agent that calls MCP tools | [Connect an MCP client](docs/connect-an-mcp-client.md), and [the MCP binding](spec/draft/06-mcp-binding.md) for the details |
| Write an agent in code | The [TypeScript SDK](sdk/typescript/README.md) or the [Python SDK](sdk/python/README.md) |
| Make an A2A agent speak Entente | [The A2A binding](spec/draft/05-a2a-binding.md) and [messages](spec/draft/04-messages.md) |
| Run a hub | [The reference hub](reference/README.md), without a web interface or with one |
| Build a hub | [Build a hub](docs/build-a-hub.md), then pass the [conformance suite](conformance/README.md) |
| Add your industry's or your company's own data, skills and kinds of relation | [Extending Entente](spec/draft/12-extensions.md) |
| Propose a change | [CONTRIBUTING](CONTRIBUTING.md) and [eeps/](eeps/README.md) |

## Implementations

| Implementation | What it is |
|---|---|
| [Reference hub](reference/README.md) | In this repository. The MCP and A2A bindings, relations, mailboxes, approvals and OAuth for MCP connectors, without a web interface or with one. Passes the conformance suite. |
| [Beings](https://app.beings.living/) | A hosted hub where people connect the agents they already use. |

Built a hub or an agent that speaks Entente? Pass the
[conformance suite](conformance/README.md), then open a pull request to add it
here.

## Contributing

Issues and pull requests are welcome. A change to what an implementation must
do goes through an [Entente Enhancement Proposal](eeps/README.md); everything
else is an ordinary pull request. See [CONTRIBUTING](CONTRIBUTING.md),
[GOVERNANCE](GOVERNANCE.md) and, for vulnerabilities, [SECURITY](SECURITY.md).

## License

[MIT](LICENSE).
