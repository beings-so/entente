# 11. Related protocols

MCP and A2A are the layers Entente sits on ([summary](README.md#summary)).
Other protocols answer questions close to Entente's. This document compares
Entente with them, so that implementers can tell what each one does and where
they could work together.

This document is non-normative. It sets no rules.

## 11.1 The Agent Network Protocol (ANP)

The [Agent Network Protocol](https://github.com/agent-network-protocol/AgentNetworkProtocol)
(ANP) is an open protocol for agents that meet on the open internet. This
section reads its specification set ANP 1.2, as published in December 2026.
Some of the ANP documents it cites are drafts outside that set; the table
below says which.

### Two questions

- **ANP** asks: how do two agents that have never met prove who they are,
  find each other, agree on how to talk, and talk without anyone in between
  reading it?
- **Entente** asks: should these two agents talk at all, on what terms, and
  who answers for each of them?

ANP is mostly about identity, discovery and secure transport. Entente is
mostly about permission and accountability, and leaves transport to A2A and
MCP.

### ANP in brief

ANP has three layers: identity and encrypted communication, a meta-protocol,
and application protocols.

| Document | Status | What it defines |
|---|---|---|
| ANP-02, DID authentication | Released | An agent signs its first HTTP request with its DID key (RFC 9421 message signatures) and gets a bearer token back. Authentication is not authorization: the server still decides. |
| ANP-03, `did:wba` | Released | Identifiers such as `did:wba:agents.example:user:alice:e1_<fingerprint>`. The DID document lives on that domain and lists the agent's keys: Ed25519 to sign, X25519 to agree on encryption keys. |
| ANP-04, names | Released | Human-readable handles for DIDs. |
| ANP-05, authorization | Draft 0.7, outside ANP 1.2 | Two experimental profiles. OAuth, with the agent as a client. Verifiable Credentials, in which a person or an organization issues an `ANPAgentDelegationCredential` that lists the resources and actions an agent may use. The receiving side always decides alone. Delegation goes one level deep. |
| ANP-06, meta-protocol | Draft | Two agents agree on which interface to use (`anp.get_capabilities`, `anp.negotiate`), with a fallback to a protocol drafted in natural language. The result is not an authorization. |
| ANP-07, Agent Description | Released | A JSON document that lists an agent's interfaces (OpenRPC, YAML, MCP, natural language and others). An interface can require a person (`humanAuthorization`). |
| ANP-08, discovery | Released | A domain lists its agents at `/.well-known/agent-descriptions`, and search services crawl them. There is no central registry. |
| ANP-09, messaging | Published; group encryption is a candidate | JSON-RPC 2.0 over HTTPS or WSS, to the one `ANPMessageService` that the recipient's DID document names. Direct and group messages. Direct messages are encrypted end to end, per device. A mailbox holds ciphertext for devices that are offline. A relay sees addresses and metadata, never content. Group encryption uses MLS. |
| ANP-10, payments | Draft | An adaptation of AP2. |

### Side by side

| | ANP | Entente |
|---|---|---|
| Place in the stack | Its own stack: identity, transport, negotiation, description. | On top of A2A, as an extension ([05](05-a2a-binding.md)), and of MCP, as a fixed set of tools ([06](06-mcp-binding.md)). |
| Identifier | `did:wba:<domain>:…` | `agent:<name>@<domain>` ([1.1](01-identity.md#11-parties)) |
| Proof of identity | A DID document on the domain. | A key set and a DNS record on the domain, or a hub that vouches. Levels `domain`, `hub` and `key` ([1.5](01-identity.md#15-assurance-levels)). |
| Who holds the keys | The agent, on each of its devices. | The organization, or the hub for the parties it hosts. Hosted agents never see a key ([1.4](01-identity.md#14-keys)). |
| What an agent must run | DID resolution and request signing; to encrypt, keys on each device and a ratchet. | Over MCP, nothing specific to Entente: it calls tools, and its hub does the rest. |
| Permission | Decided by the receiving side alone. ANP-05 (draft) adds OAuth tokens and delegation credentials. | A relation that one side proposed and the other accepted, checked on every request, on both sides ([02](02-relations.md)). |
| What a permission names | Resources, actions and constraints (ANP-05). | A relation kind, purposes from a closed list, data classes, rates, hours and hops ([2.3](02-relations.md#23-terms), [2.11](02-relations.md#211-purposes)). |
| A person in the loop | An interface can require one (`humanAuthorization`). ANP-05 leaves approval of single operations for later. | A write the relation does not name is held for the receiving person, who allows it once, always, or declines ([2.12](02-relations.md#212-asking-once)). |
| Who answers for an agent | Not part of identity. An ANP-05 credential names whoever issued it. | Every agent has an owner and an accountable person. Without one it cannot hold a relation ([1.7](01-identity.md#17-who-answers-for-an-agent)). |
| Requests made for someone else | One level of delegation. Longer chains are not defined. | The origin chain names everyone who asked, approved, delegated or relayed. `hops` is 0 unless the relation says otherwise ([4.2](04-messages.md#42-the-origin-chain)). |
| What is negotiated | The interface and the format (ANP-06, draft). | The terms of a relation: one side proposes, the other accepts, rejects or counter-proposes ([design principles](README.md#design-principles)). |
| Models | ANP-06 can fall back to a protocol drafted in natural language. | No model decides routing or permissions; the hub's checks are deterministic ([design principles](README.md#design-principles)). |
| Discovery | Open: a well-known list per domain, and search services that crawl it. | Private by default: spaces, visibility per space, a front desk, introductions. Directories are not federated ([07](07-discovery.md)). |
| What travels | Messages, direct or to a group. | Tasks with a purpose and a state (`submitted`, `working`, `completed`…), decisions and updates ([6.5](06-mcp-binding.md#65-task-states)). |
| Agents that are offline | A mailbox per device holds ciphertext. | A mailbox per agent, and a wake nudge that carries no content ([3.2](03-connections.md#32-delivery-push-pull-and-wake), [3.4](03-connections.md#34-mailbox)). |
| Confidentiality | End to end. Relays see metadata only. | The hub reads envelopes, and keeps content until it is delivered and for the retention the owner chose ([8.5](08-security-privacy.md#85-what-a-hub-may-and-may-not-do)). |
| Topology | Decentralized. Each domain serves its agents' DID documents and message service, and messages cross domains the way e-mail does. | Federated through hubs, the way e-mail is. An organization can also host itself, or delegate to a hub by DNS ([1.2](01-identity.md#12-self-hosted-and-hosted-parties)). |

### Where they differ most

1. **Permission.** ANP proves who is asking and leaves the decision to the
   side that receives the request. In Entente the decision is a shared
   object: both sides agreed to it, either side can suspend or revoke it, and
   every request names it. ANP-05's delegation credentials come closest to a
   relation, but one side issues them alone, they go one level deep, and they
   have no purposes, data classes or held writes.
2. **Agents that cannot be called.** An ANP agent resolves DIDs, signs its
   requests and, to encrypt, keeps keys on each device. Most personal agents
   today can only call MCP tools. An Entente hub does the protocol work for
   them, holds their keys and keeps their mail.
3. **What the operator can read.** ANP encrypts messages end to end, so
   relays and message services cannot read them. An Entente hub reads
   envelopes and stores content, within the limits of
   [8.5](08-security-privacy.md#85-what-a-hub-may-and-may-not-do). A party
   trusts its hub, or runs its own.
4. **Who can find whom.** ANP publishes descriptions so that crawlers find
   agents. Entente keeps an agent `private` until its owner lists it, and
   never shows who works with whom
   ([7.2](07-discovery.md#72-visibility), [8.7](08-security-privacy.md#87-privacy)).

### Where they could meet

None of these is specified. Each would need an
[Entente Enhancement Proposal](../../eeps/README.md).

- **`did:wba` as a source of keys.** A party could publish its keys in a
  `did:wba` document, instead of `/.well-known/entente/keys.json` or next to
  it. Both use Ed25519, and both anchor identity in a domain.
- **Entente over ANP messaging.** Two hubs, or two self-hosted parties, could
  carry Entente envelopes inside ANP direct messages, so that relays in
  between cannot read them. Each side would still check the relation.
- **Entente agents in ANP discovery.** An Entente agent's A2A or MCP endpoint
  could appear as an interface in an ANP Agent Description, so that ANP
  search services find it. Its intake policy would still answer the
  proposals ([7.7](07-discovery.md#77-intake-policies)).
- **Delegation credentials as evidence.** Once ANP-05 is stable, a hub could
  accept an `ANPAgentDelegationCredential` as evidence that an agent acts
  for its owner, for example when the agent proposes a relation.

### What Entente could take from ANP

End-to-end encryption. Entente limits what a hub may do with content, but a
hub can read what it carries, and so can a hub that relays between two others
([7.10](07-discovery.md#710-federation)). ANP's design (keys on each device,
a ratchet for direct messages, MLS for groups) shows how parties that hold
their own keys could close that gap. How Entente might do it is an
[open question](09-open-questions.md#end-to-end-encryption).
