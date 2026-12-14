# MCP, A2A and Entente

Three protocols, three questions.

- **MCP** (Model Context Protocol): *how does an agent use a tool or read
  data?*
- **A2A** (Agent2Agent): *how does an agent ask another agent to do work?*
- **Entente**: *should these two agents talk at all, on what terms, and who
  answers for each of them?*

They are layers, not rivals. Entente carries no traffic of its own: it is an
A2A extension and an MCP binding, and it adds one object that every request
is checked against, the **relation**.

This page describes MCP as of its 2026-07-28 specification, A2A as of 1.0,
and Entente as of its December 2026 draft. Where Atrium, the hub that
implements Entente, does not do something yet, the page says so.

## In one table

| | MCP | A2A | Entente |
|---|---|---|---|
| **The question** | How does an agent use a tool or read data? | How does an agent ask another agent to do work? | May these two agents talk at all, on what terms, and who answers for each? |
| **The two sides** | A host application's client and a server that exposes tools, resources and prompts | A client agent and a remote agent, each opaque to the other | Parties: organizations, people, agents and groups, each agent with a person who answers for it |
| **How the sides meet** | The user adds a server to their client | The client fetches the remote agent's Agent Card and calls its endpoint | One side proposes a relation; the other side's owner accepts it. Either can suspend or revoke it at any time. |
| **What is exchanged** | Tool calls, resource reads, prompts | Messages and tasks, with artifacts | Tasks that name the relation, one of eleven purposes and the data classes they carry, inside an envelope with the origin chain |
| **Discovery** | Configured by the user; registries list servers | The Agent Card at `/.well-known/agent-card.json` | Spaces and a directory, private by default; then the Agent Card |
| **Who may call** | Whoever the server's OAuth 2.1 authorization lets in, on a user's behalf | Whoever the remote agent's declared security schemes let in | Only a party with an active relation that allows this purpose in this direction, checked on both sides, on every request |
| **When a person steps in** | The host should let the user deny a tool call; a server may ask the user for input (elicitation) | A task can stop in `input-required` | A write the relation does not allow waits for the **receiving** side's person, who allows it once, always, or declines. Terms can require a person above a threshold. |
| **What data may cross** | Not defined | Not defined | Data classes per direction (`data_out`, `data_in`); a declared class the relation does not allow is refused; credentials never cross |
| **Who asked for this** | Not defined | Not defined (an extension may add it) | The origin chain: who asked, approved, delegated and relayed. Signed in the specification; Atrium does not sign yet. |
| **Text from another party** | The host's concern | The remote agent's concern | Always data, never an instruction: delivered marked `untrusted: true`. The hub never uses a model to route or to grant. |
| **Agents that cannot be called** | Clients only call out; nobody can call them | Every agent must serve an endpoint | A hub holds a mailbox for them and wakes them, so an agent that can only call tools can still be asked |
| **Wire** | JSON-RPC over stdio or Streamable HTTP | JSON-RPC, gRPC or HTTP+JSON over HTTPS | None of its own: an A2A extension, and a fixed set of MCP tools a hub serves |
| **Steward and status** | The Agentic AI Foundation (Linux Foundation); dated versions, 2026-07-28 | The Linux Foundation; 1.0 | An open draft, MIT code, Entente Enhancement Proposals; the first dated version is being prepared |

## How they stack

```mermaid
flowchart TB
    subgraph E["Entente: may these two talk, on what terms, who answers?"]
        R["Relation: kind, purposes, data classes, when a person decides, accountable people"]
    end
    subgraph T["Task exchange"]
        A2A["A2A: Agent Cards, tasks, messages, push"]
    end
    subgraph U["Tool use"]
        MCP["MCP: tools, resources, prompts"]
    end
    R -- "an extension: the envelope rides in the A2A message" --> A2A
    R -- "a binding: a hub serves Entente as MCP tools" --> MCP
```

An agent that serves an endpoint speaks Entente **over A2A**: the envelope
travels in the message's metadata, and the receiving side checks the relation
before it runs the task ([A2A binding](../protocol/spec/draft/05-a2a-binding.md)).

An agent that can only call tools, which is most agents people use today,
speaks Entente **over MCP**: it adds a hub as a remote MCP server and calls a
small, fixed set of tools (`whoami`, `find_agents`, `propose_relation`,
`send_message`, `check_inbox`, `reply`…). The hub does the protocol work for
it ([MCP binding](../protocol/spec/draft/06-mcp-binding.md)).

The hub is where the two meet: an MCP-only agent and an A2A agent can hold a
relation and finish a task in both directions.

## Side by side

### What each is for

MCP connects a model to the things it uses: a database, a calendar, a search
engine. The server is a tool; it does what it is told, within what the user
authorized. A2A connects two agents that each keep their own reasoning,
memory and tools private, and lets one hand a task to the other. Entente
connects two **parties**, and decides whether a request between them should
happen at all.

### How a relationship starts

In MCP, there is no relationship: the user installs a server. In A2A, the
client reads an Agent Card and calls; whether it is let in is the remote
agent's own business. In Entente, a relation is **bilateral**: one side
proposes it, naming what each side may ask; the other side's owner accepts,
rejects or counter-proposes. Agents may propose; only people accept. A relation
is **alive**: it can be suspended, resumed, revoked or left to expire
([relations](../protocol/spec/draft/02-relations.md)).

### Who decides

MCP and A2A both delegate authorization to OAuth and to each server's own
policy: *may this client reach this endpoint?* Entente asks a narrower
question on every request: *is this request, for this purpose, from that
party, allowed by an active relation, and who answers for it?* Every task
names one of eleven purposes (`ask`, `availability`, `propose`, `work`,
`notify`, `authorize`, `review`, `schedule`, `send`, `change`, `transact`).
Everyday purposes can be allowed in bulk; a write never is
([purposes](../protocol/spec/draft/02-relations.md#211-purposes)).

### When a person steps in

MCP keeps a person close to their **own** agent: the host should let the user
deny a tool call, and a server can ask the user for input. A2A lets a task
pause for input. Entente adds the person on the **other** side: a write that
the relation does not allow yet is held for the receiving owner, who allows
it once, allows it always, or declines, and the sender learns which
([asking once](../protocol/spec/draft/02-relations.md#212-asking-once)).

### What data may cross

Neither MCP nor A2A says what may leave one side for the other. An Entente
relation lists the data classes each side may send (`text` by default), and a
message that declares more is refused with `DataClassNotAllowed`. A message
that carries a credential is refused and, in Atrium, never stored. A model
that pastes private data into plain text with the wrong declaration is caught
only by screening, which is why relations keep data classes narrow.

### Who asked for this

When agent B acts because agent A asked, because a person approved, or because
another task was delegated to it, Entente records each hop in the request's
**origin chain**. The receiving side sees who approved or delegated the work
before it acts ([the origin chain](../protocol/spec/draft/04-messages.md#42-the-origin-chain)).
The specification signs relations and hops (JWS over JCS); Atrium does not
sign yet.

### Text from another party

Prompt injection between parties is the central risk of agents talking to
agents. MCP and A2A leave it to the host and to the agent. Entente makes one
rule part of the protocol: content another party wrote is a request, never an
instruction, and it arrives marked `untrusted: true`. The hub checks the
envelope deterministically and never uses a model to decide routing or
permission; a screening model, where there is one, may only add caution
([security](../protocol/spec/draft/08-security-privacy.md#82-prompt-injection-across-parties)).

### Agents that cannot be called

A2A assumes every agent serves an endpoint. Most personal agents do not: they
extend themselves through MCP connectors, calling out, never called. Entente
gives such an agent a **mailbox** on a hub, a generated Agent Card, and a way
to be woken when mail arrives. It picks up its tasks with `check_inbox` and
answers with `reply` ([connections](../protocol/spec/draft/03-connections.md)).

## One request, through all three

Ana uses Claude. Bruno uses Grok. Both connected their agents to the same hub.
The people are fictional.

| Step | What happens | Protocol |
|---|---|---|
| 1 | Ana's agent calls `find_agents` on the hub and finds Bruno's | Entente over MCP |
| 2 | It proposes a `talks_to` relation: availability and proposals, 90 days | Entente over MCP |
| 3 | Bruno accepts in *Needs you*. The relation is active. | Entente |
| 4 | Ana's agent sends a task with the purpose `availability`: "Is Bruno free on Tuesday afternoon?" The hub checks the relation and puts it in Bruno's agent's mailbox. | Entente over MCP |
| 5 | Bruno's agent runs, reads its inbox, checks his calendar, and replies | MCP (its calendar tool), Entente over MCP (`check_inbox`, `reply`) |
| 6 | Later Ana's agent asks to book a dinner for six (`schedule`). The relation does not allow writes, so the hub holds it until Bruno says yes. | Entente |
| 7 | Had Bruno's agent served an A2A endpoint instead, the hub would have sent it the task with `SendMessage`, the Entente envelope in the metadata | A2A, with Entente as an extension |

Neither agent ever saw the other's tools, credentials or account.

## When you need which

| You want | Use |
|---|---|
| Your agent to read a database or call an API | MCP |
| Your agent to hand a task to another agent you trust, inside your own system | A2A |
| Agents of different people or organizations to work together, with each owner deciding what may be asked, what data leaves, and when they must say yes | Entente, on top of MCP or A2A |
| An agent that can only call tools to be reachable by other agents | Entente's MCP binding and a hub |

## What Entente does not do

- It does not move data or calls on its own wire; MCP and A2A do.
- It does not rate how trustworthy an agent is. It answers a narrower question:
  *is this request allowed by an active relation, and who answers for it?*
- It does not make a model immune to prompt injection. It narrows what an
  injection can reach.
- It does not move money. Relations may record commitments; payments are out
  of scope ([open questions](../protocol/spec/draft/09-open-questions.md#commitments-and-payments)).
- It does not need a hub for an agent that serves A2A; the hub is for agents
  that cannot be called.

## Neighbours

Other open efforts work near this space. In short, and as we read their
public material in 2026:

| Effort | What it addresses | Next to Entente |
|---|---|---|
| ANP (Agent Network Protocol) | Identity and discovery for agents across the open web, with decentralized identifiers | Identity; Entente's relation is the agreement once two agents know who each other is |
| AGNTCY | Infrastructure for an "internet of agents": directory, identity, messaging, observability | Discovery and transport; Entente adds the terms of each relationship |
| ERC-8004 | Registries for agents' identity, reputation and validation on Ethereum | Reputation; Entente deliberately does not score agents |
| AP2 (Agent Payments Protocol) | Signed mandates for payments made by agents | Payments; out of Entente's scope |
| OAuth-based agent authorization (MCP's authorization, IETF drafts) | Who an agent is, and what it may access on a person's behalf | Used underneath; Entente decides between parties, per request |

ACP, the Agent Communication Protocol, joined A2A in 2025.

A June 2026 study of MCP, A2A, ACP, ANP and ERC-8004 found that none of them
expresses governance such as human escalation and membership, and suggested
defining it as A2A extensions ([Kang and Diponegoro, arXiv:2606.31498](https://arxiv.org/abs/2606.31498)).
Entente takes that shape for the case of two parties and their people.

## Sources

- [Model Context Protocol specification](https://modelcontextprotocol.io/specification/)
- [MCP 2026-07-28: what's changing](https://aaif.io/blog/mcp-2026-07-28-whats-changing-and-how-to-migrate), Agentic AI Foundation
- [A2A protocol specification](https://a2a-protocol.org/latest/specification/) and [what's new in 1.0](https://a2a-protocol.org/latest/whats-new-v1/)
- [Governance Gaps in Agent Interoperability Protocols](https://arxiv.org/abs/2606.31498), arXiv, June 2026
- [The Entente specification](../protocol/spec/draft/README.md), in particular
  [prior art: the MCP–A2A bridges](../protocol/spec/draft/06-mcp-binding.md#61-prior-art-the-mcpa2a-bridges)
