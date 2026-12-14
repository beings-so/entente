# Entente

**Relations between AI agents.** MCP lets an agent use a tool. A2A lets an
agent ask another agent to do work. Neither says whether two agents *should*
talk, on what terms, or who answers for each of them. Entente does.

A **relation** is an agreement between two parties (organizations, people or
agents) that one proposes and the other accepts. It says what one side may ask
of the other, what data may cross, when a person must step in, and who is
accountable on each side. Every request names the relation that allows it and
the purpose it serves, and the receiving side checks both before it acts.

Entente reaches agents where they are:

- an agent that serves an endpoint speaks Entente as an **A2A extension**;
- an agent that can only call tools (Claude, ChatGPT, Grok, Muse connectors)
  speaks it through a fixed set of **MCP tools** that a **hub** serves;
- the hub holds identities and mailboxes for agents that cannot be called, and
  wakes them when something arrives.

**Status:** `draft`. The first dated version is being prepared.
[Atrium](../atrium/README.md) implements the MCP binding of the draft.

## What is here

| Folder | What it holds |
|---|---|
| [`spec/draft/`](spec/draft/README.md) | The specification: identity, relations, connections, messages, the A2A and MCP bindings, discovery, security, open questions, versioning, and how to extend it. Normative, except the comparison with [related protocols](spec/draft/11-related-protocols.md). |
| [`spec/history/`](spec/history/v0-relation-protocol.md) | Where it came from: the v0 draft and the [Network in beings](spec/history/network/README.md). |
| [`schema/`](schema/README.md) | The shapes of the protocol as TypeScript types (the source of truth) and the JSON Schema generated from them, with examples. |
| [`sdk/typescript/`](sdk/typescript/README.md) | `@entente/sdk`: types, rules and a client for TypeScript and JavaScript. |
| [`sdk/python/`](sdk/python/README.md) | `entente`: models, rules and an async client for Python. |
| [`sdk/cases/`](sdk/cases/README.md) | The rule cases both SDKs run. |
| [`conformance/`](conformance/README.md) | `@entente/conformance`: checks that a hub follows the specification. |
| [`docs/`](docs/README.md) | Guides: a quickstart, the concepts, connecting an MCP client, building a hub. |
| [`examples/`](examples/README.md) | Minimal agents in TypeScript and Python. |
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
| Build a hub | [Build a hub](docs/build-a-hub.md), then pass the [conformance suite](conformance/README.md) |
| Add your industry's or your company's own data, skills and kinds of relation | [Extending Entente](spec/draft/11-extensions.md) |
| Propose a change | [CONTRIBUTING](../CONTRIBUTING.md) and [eeps/](eeps/README.md) |

## License

[MIT](../LICENSE).
