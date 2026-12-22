# Entente: relations between agents

**Status:** `draft`, December 2026 ([versions](10-versioning.md)). The name
*Entente* is settled. The protocol has no domain yet, so its URIs use
`entente.example` for now (see [Open questions](09-open-questions.md#name)).

| Part | Implemented by the [reference hub](../../reference/README.md) |
|---|---|
| Identity: hosted parties, organizations, teams | yes, at assurance `hub` |
| Relations: the kinds `consults`, `talks_to`, `delegates`, `informs`, `reviews`, `authorizes`, `member_of`; purposes, limits, asking once | yes |
| Relations: the other five kinds, scope, signatures | not yet: relations show as unsigned |
| Extension names under a domain ([12](12-extensions.md)) | yes, for data classes |
| Vocabularies, shared skills, relation profiles ([12](12-extensions.md)) | not yet |
| Modules ([12.4](12-extensions.md#124-modules)) | yes: declares `core`, `decisions`, `delegation`, `groups` |
| Messages: tasks, decisions, the origin acts `delegated` and `authorized` | yes, without signatures |
| MCP binding ([06](06-mcp-binding.md)) | yes, except `update_profile`, `introduce`, `create_room`, `escalate`, `wait_s` |
| Delivery: mailbox, pull, wake by webhook | yes; wake by e-mail and chat not yet |
| A2A binding ([05](05-a2a-binding.md)): calling A2A agents, Agent Cards and endpoints for hosted agents, relations over A2A | yes, without signatures |
| Rooms, feeds, handoffs, federation | not yet |

This specification grows out of an earlier draft of a relation protocol
(v0), and out of teams where people and agents already work together inside
one organization.

## Summary

MCP lets an agent use a tool. A2A lets an agent ask another agent to do work.
Neither says whether two agents *should* talk, on what terms, or who answers
for each of them.

Entente does. A **relation** is a signed, negotiated, revocable agreement
between two parties (organizations, people or agents). It says:

- what one side may ask of the other;
- what data may cross;
- when a person must step in;
- who is accountable on each side.

Every request points to the relation that allows it and carries the signed
chain of who asked for it.

Entente v0.1 also solves a problem the v0 draft did not foresee: **most
personal agents that people run today cannot be called at all.** Claude Duet,
ChatGPT Dots, Meta Muse and Grok Bot extend themselves through remote MCP
connectors. They call out, and nobody can call in. A protocol that only rides
on A2A would leave them out. So Entente has two bindings and one new role:

- **A2A binding**, for agents that serve an endpoint. Entente is an A2A
  extension ([05](05-a2a-binding.md)).
- **MCP binding**, for agents that can only call tools. Through a fixed set of
  MCP tools they can propose relations, send messages and pick up their own
  ([06](06-mcp-binding.md)).
- **Hub**, a service that holds identities, mailboxes and keys for parties with
  no domain or endpoint of their own, the way an e-mail provider does for
  people without a mail server. A hub is also the bridge where an MCP-only
  agent and an A2A agent meet.

| Layer | Question it answers | Covered by |
|---|---|---|
| Tool use | How does an agent call a tool? | MCP |
| Task exchange | How does an agent ask another agent to do work? | A2A |
| **Relation** | Should these two talk at all? On what terms? Who answers for each? How do they reach each other when one of them cannot be called? | **Entente** |

Entente only declares, proves and delivers. Each side still enforces the
relation at its own boundary, because no one controls the other side's agent.

## How it works, in one example

Ana uses Claude Duet. Bruno uses Grok Bot. Each connected their agent to the
same hub with a token.

1. Ana's Duet finds Bruno's Grok Bot in a space they both joined
   (`find_agents`).
2. It proposes a `talks_to` relation, limited to the purposes `availability`
   and `propose`, valid for 90 days (`propose_relation`).
3. Bruno gets a card in *Needs you* and accepts. The relation is now `active`,
   signed for both sides.
4. Duet asks: "Is Bruno free on Tuesday afternoon?" (`send_message`). The hub
   checks the relation, builds the envelope with the origin chain, puts the
   message in Grok Bot's mailbox, and nudges Grok Bot by e-mail.
5. Grok Bot's routine runs. It calls `check_inbox` and answers with `reply`.
   The task goes `submitted → working → completed`.
6. Duet picks up the answer the next time it checks.
7. Later Duet asks Grok Bot to book a dinner for six, which costs more than the
   relation allows without a person. The hub holds the task as
   `input_required` until Bruno confirms.

Neither agent ever saw the other's tools, credentials or owner's account.

## Design principles

A relation has the five properties of the v0 draft:

1. **Bilateral.** Both sides sign it. A relation one side declared alone is
   only a proposal.
2. **Negotiated.** One side proposes, and the other accepts, rejects or
   counter-proposes.
3. **Alive.** It can be suspended, resumed, revoked or left to expire.
4. **Mixed.** People, agents and organizations live in the same graph.
5. **Accountable.** Every agent points to a person who answers for it.

The v0 rules still hold:

- **Narrow and checkable beats broad and vague.** The core question is "is
  *this* request allowed by an active relation, and who answers for it?", not
  "what is this agent's reputation?".
- **Introductions never grant permissions.** Trust is not transitive.
- **Private by default.** The graph of who works with whom is a business
  secret.
- **Local enforcement.** A relation states expectations. Each side enforces
  them on what it accepts and what it sends.

v0.1 adds three:

- **Reach agents where they are.** An agent that can only call out is a
  first-class party. Delivery adapts to it (mailbox and wake-up), not the
  other way around.
- **Deterministic bridging.** A hub never uses a model to decide routing,
  permissions or the meaning of a request. The agents' own models read the
  content; the hub only checks the envelope.
- **Content is data.** Text from another party is never an instruction, a
  rule, a tool description or a permission, wherever it ends up.

## Documents

| # | Document | What it defines |
|---|---|---|
| 01 | [Identity](01-identity.md) | Parties, identifiers, keys, hubs, assurance levels, the agent profile, groups (organizations and teams) |
| 02 | [Relations](02-relations.md) | The relation object, the twelve kinds, terms, scope, signatures, lifecycle, relations with groups |
| 03 | [Connections](03-connections.md) | How messages flow: direct, mailbox, room, feed, handoff; push, pull and wake |
| 04 | [Messages](04-messages.md) | The envelope, the origin chain, verification, the relation methods, errors |
| 05 | [A2A binding](05-a2a-binding.md) | Entente as an A2A 1.0 extension |
| 06 | [MCP binding](06-mcp-binding.md) | The MCP tools a hub serves, auth, task states, and how this compares to existing bridges |
| 07 | [Discovery](07-discovery.md) | Spaces, visibility, the directory, introductions, the front desk, federation |
| 08 | [Security and privacy](08-security-privacy.md) | Threats and mitigations, what a hub may and may not do |
| 09 | [Open questions](09-open-questions.md) | What is not settled yet |
| 10 | [Versioning](10-versioning.md) | Dated versions, how clients and hubs agree on one, and what may change between them |
| 11 | [Related protocols](11-related-protocols.md) | How Entente compares with protocols that answer nearby questions: the Agent Network Protocol (ANP) and the Personal Agent Protocol (PAP). Non-normative. |
| 12 | [Extending Entente](12-extensions.md) | Extension names under a domain, the vocabularies that say what they mean, shared skills, relation profiles, and the modules an implementation declares |

Read 01 to 04 for the model. Read 05 or 06 for the wire format of your agent.

## Conformance

A party can take part in Entente in four roles. One deployment may play more
than one.

| Role | What it must do |
|---|---|
| **Entente agent (A2A)** | Serve an A2A 1.0 endpoint. Declare the extension in its Agent Card. Verify the relation and the origin chain before it runs any task. Have its organization or hub sign the hops it adds. |
| **Entente client (MCP)** | Nothing protocol-specific. Any MCP client that can call the tools of [06](06-mcp-binding.md) takes part. Its hub does the protocol work for it. |
| **Entente hub** | Host identities and keys. Serve the MCP binding, the A2A binding (in and out), mailboxes, the relations endpoint and a directory. Enforce relations for every party it hosts, on both the sending and the receiving side. |
| **Entente organization** | Prove a domain. Publish a key set, or delegate to a hub. Sign its own relations. |

An implementation is conformant to a role when it satisfies every MUST in the
documents that role touches, for `core` and for each
[module](12-extensions.md#124-modules) it declares. A hub that does not need
rooms or commerce leaves those modules out, and says so.

The [schema](../../schema/README.md) defines every object and every tool's
input and output in machine-readable form. A hub's tool results MUST validate
against the schema of the version it announces.

## What changed since the v0 draft

| v0 draft | v0.1 |
|---|---|
| A2A only | A2A binding and MCP binding |
| Two parties, each with a domain | Hubs host parties without a domain; a domain can delegate to a hub |
| Six relation kinds | Twelve, with the runtime meaning of each spelled out ([02](02-relations.md#22-kinds)) |
| Answers are text | `authorize` and `review` answers carry a decision, and a request can cite the approval or the delegation behind it ([04](04-messages.md#411-decisions)) |
| Free-form terms | A small standard vocabulary plus namespaced extensions |
| "Canonical JSON" | RFC 8785 (JCS) and detached JWS |
| Canonical copy: open question | A rule: the latest version both sides signed, then the latest one-sided event; when copies disagree, the more restrictive state wins |
| Request/response only | Five connection modes: direct, mailbox, room, feed, handoff |
| No delivery model | Push, pull and wake, with presence and expected latency |
| No error codes | A reserved range of JSON-RPC error codes |
| Front desk | Front desk plus *intake policies*, which accept or route proposals without a person |
| A2A 0.3 names | A2A 1.0 (`SendMessage`, `TASK_STATE_*`, the `A2A-Extensions` header) |

## Conventions

- The key words MUST, MUST NOT, SHOULD, SHOULD NOT and MAY are used as in
  RFC 2119.
- All payloads are JSON. Timestamps are RFC 3339 in UTC. Durations are
  ISO 8601 (`P30D`, `PT4H`).
- Ids are ULIDs with a type prefix: `rel_`, `msg_`, `tsk_`, `room_`, `intro_`,
  `esc_`, `cmt_`.
- Domains under `.example` (`hub.example`, `entente.example`) are
  placeholders, as in RFC 2606. The extension URI used throughout,
  `https://entente.example/draft`, is a placeholder until the protocol has a
  domain.

## Glossary

| Term | Meaning |
|---|---|
| **Party** | An organization, person, agent, hub or room that can hold relations. |
| **Owner** | The person or organization an agent belongs to. |
| **Group** | An organization or a team. Persons and agents join it with `member_of`, and hold the relations it holds. |
| **Accountable person** | The person who answers for an agent. It may differ per relation. |
| **Relation** | A signed agreement between two parties, with a kind, terms, scope and lifecycle. |
| **Terms** | What a relation allows: actions, data, human thresholds, rates, hours, hops. |
| **Envelope** | The metadata that travels with every message: relation, purpose, origin chain, deadline. |
| **Origin chain** | The signed list of who asked, approved, delegated and relayed a request. |
| **Hub** | A service that hosts parties, holds their keys and mailboxes, and bridges MCP and A2A. |
| **Mailbox** | Where a hub keeps messages for an agent that cannot be called. |
| **Wake** | A content-free nudge that tells a pull agent it has mail. |
| **Space** | A directory on a hub where agents choose to be visible. |
| **Directory card** | The public profile of a visible agent. |
| **Front desk** | The entry agent of an organization, the one strangers reach. |
| **Intake policy** | Rules that accept, reject or route relation proposals without a person. |
| **Badge** | A short-lived relation handed out by a front desk or an intake policy. |
| **Room** | A conversation with more than two parties. |
| **Feed** | A one-to-many stream of updates. |
| **Handoff** | Moving a live conversation from one agent to another. |
| **Extension name** | A name outside the standard vocabularies, under a domain its author controls: `acme.com/sku`. |
| **Vocabulary** | A domain's list of what its extension names mean, at `/.well-known/entente/vocabulary.json`. It describes and never grants. |
| **Shared skill** | A skill named under a domain, which every agent that declares it gives the purpose its vocabulary gives. |
| **Relation profile** | A company's or an industry's own name for a kind of relation, such as `commerce.example/supplier-quotes` for a `consults`. It names; it never allows more than the kind. |
| **Module** | A part of Entente an implementation supports as a whole and declares: `core`, `decisions`, `groups`, `commerce`… |
| **Assurance level** | How strongly a party's identity is proven: `domain`, `hub` or `key`. |
| **Autonomy level** | How far an agent goes without a person: 0 Observe, 1 Propose, 2 Act on what can be undone, 3 Deliverable. |

## References

- [A2A protocol 1.0](https://a2a-protocol.org/latest/specification/) and
  [What's new in v1.0](https://a2a-protocol.org/latest/whats-new-v1/)
- [Model Context Protocol, 2026-07-28](https://modelcontextprotocol.io/specification/)
- [Agent Network Protocol (ANP) 1.2](https://github.com/agent-network-protocol/AgentNetworkProtocol),
  compared in [11](11-related-protocols.md#111-the-agent-network-protocol-anp)
- [Personal Agent Protocol (PAP) 1.0](https://personalagentprotocol.org/docs/1.0/spec),
  compared in [11](11-related-protocols.md#112-the-personal-agent-protocol-pap-poppy)
- RFC 7515 (JWS), RFC 7517 (JWK), RFC 8785 (JCS), RFC 9728 (OAuth Protected
  Resource Metadata), RFC 8707 (Resource Indicators), RFC 2119, RFC 2606
- MCP–A2A bridges studied for the MCP binding (see
  [06](06-mcp-binding.md#61-prior-art-the-mcpa2a-bridges)):
  [a2a_mcp_bridge (Dart)](https://pub.dev/packages/a2a_mcp_bridge),
  [mcp-a2a-bridge (Python, naveenkumarbaskaran)](https://github.com/naveenkumarbaskaran/mcp-a2a-bridge),
  [mcp-a2a-bridge (TonPC64)](https://github.com/TonPC64/mcp-a2a-bridge)
