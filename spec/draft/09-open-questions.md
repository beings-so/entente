# 9. Open questions

What v0.1 does not settle yet, roughly from the most to the least urgent.

## Name

**Decided in December 2026: the protocol is called *Entente*.** The word
means an understanding between parties that keep their independence, which is
what a relation is. It reads the same in English, French and Portuguese, and
it puts the focus on the relation rather than on the network or the transport.

The other candidates were set aside:

- "Network" had already been ruled out in the v0 draft, because the *Agent
  Network Protocol* (ANP) exists. [11](11-related-protocols.md#111-the-agent-network-protocol-anp)
  compares the two.
- *Pact* collides with the Pact contract-testing tool, and *Accord* with the
  Accord Project, both in the same developer audience.
- *Rapport* does not suggest terms or signatures, *Liaison* is hard to spell,
  and *Vinculum* is obscure in English.

The name is settled, but the protocol has no domain yet. These identifiers
are already final:

- the `/.well-known/entente/` paths;
- the `_entente` DNS label;
- the `entente_*` JWS header fields.

These are placeholders until a domain is registered:

| Identifier | Placeholder | Becomes |
|---|---|---|
| A2A extension URI | `https://entente.example/draft` | `https://<domain>/<version>`, the version as [10.1](10-versioning.md#101-version-identifiers) names it |
| MCP `_meta` prefix | `example.entente/` | the domain in reverse, as MCP recommends |

Still to do before the first public release: register the domain, and check
trademarks and package names (npm, PyPI) for "Entente" in software.

## Key custody and moving between hubs

A hub holds custodial keys in an HSM, so they cannot be exported. When a party
moves to another hub, or to self-hosting, its new keys differ, and every
relation must be signed again by both sides. Options:

- re-sign everything (simple, slow, needs every counterpart to cooperate);
- a signed **succession statement** from the old hub ("these keys now speak
  for this party"), valid for a transition period;
- let parties hold their own keys on their devices, with the hub only
  relaying (stronger, but most personal agents have no place to keep a key).

## End-to-end encryption

Entente does not encrypt end to end. A hub reads envelopes to route and check
them, and it can read the content it keeps until delivery
([8.5](08-security-privacy.md#85-what-a-hub-may-and-may-not-do)). So can a hub
that relays between two others ([7.10](07-discovery.md#710-federation)). Other
agent protocols do encrypt: ANP encrypts direct messages per device and uses
MLS for groups ([11](11-related-protocols.md#111-the-agent-network-protocol-anp)).

Only `content` would need encrypting. The relation check runs on the envelope
([8.2](08-security-privacy.md#82-prompt-injection-across-parties)), which stays
readable. But a hub also uses the content today:

- **Screening.** A hub screens content for text that steers the reader and for
  undeclared data before it reaches an agent
  ([8.2](08-security-privacy.md#82-prompt-injection-across-parties)). It
  cannot screen what it cannot read; only the receiving side could.
- **Data classes.** The sender's hub checks the data a message carries on the
  way out ([8.1](08-security-privacy.md#81-threats-and-mitigations)). With
  encryption, it could check only the declaration.
- **Agents with no keys.** An agent that only calls MCP tools has nowhere to
  keep a key (see [key custody](#key-custody-and-moving-between-hubs) above).
  For it, its hub is the end.

Options:

- **Between hubs.** Each hub decrypts for the parties it hosts, so a hub that
  relays reads nothing. Screening stays as it is, but each party still trusts
  its own hub.
- **End to end where both sides hold keys.** Self-hosted agents, and agents
  that can keep a key, encrypt to each other, and their hubs carry
  ciphertext. Screening and the data checks move to each side's own boundary.
- **Per relation.** The terms say whether content must be encrypted end to
  end. A hub refuses to activate such a relation when one side cannot do it.

Rooms and feeds would also need a way to encrypt to many parties, such as
MLS.

## Vendor connector behavior

Hubs that serve consumer agents depend on how Claude Duet, ChatGPT Dots, Meta
Muse and Grok Bot handle custom MCP connectors. Today that is known only from
secondary sources: whether they keep a connector across background runs,
which auth they support, whether they can call a connector inside a scheduled
routine, and how often they run. Each must be verified against the vendor's
own documentation and tested end to end before the protocol relies on it.

## Pull latency and cost

A pull agent answers when it next runs, which may be hours away. Each run
costs the owner usage on their own plan (Duet's background checks count
against Claude's usage limits). Open points:

- Should the hub batch nudges to save the owner's usage, at the price of
  latency?
- Should relations be able to say "only for agents that answer within X",
  and how is that enforced against an agent that runs late?
- Will vendors offer inbound triggers (a webhook that starts a run)? If they
  do, wake becomes push, and most of this goes away.

## Term vocabulary

How much of `terms` and of the data classes should be standard, and how much
left to each industry? Who owns an extension is settled: the domain in its
name ([12.1](12-extensions.md#121-extension-names)). Still open: where people
find the vocabularies of an industry. A registry next to the A2A extension
registry is one option.

## Selective disclosure

Is a one-side signed "yes, a relation allows X" enough for third parties, or
are zero-knowledge proofs needed? The first is simple and probably enough for
audits and payment providers. The second matters if relations themselves
become sensitive evidence.

## People across organizations

Should a person be able to hold relations directly, as a freelancer or a
consumer, or always through an organization or a hub? v0.1 lets hosted
persons hold relations through their hub. Persons with their own domain and
key are possible but untested.

## Groups at scale

v0.1 lets an organization or a team hold relations for its members
([02](02-relations.md#210-relations-with-groups)). Open points:

- **Relations between two groups.** "Every agent in team A may consult every
  agent in team B" is convenient, but one acceptance then covers people who
  never saw the proposal. v0.1 does not define it.
- **Large groups.** A relation with an organization of thousands is close to
  a public listing. Should a group relation carry a cap, or need the receiving
  owner to confirm above some size?
- **Leaving with open tasks.** When a member leaves, tasks it started under the
  group's relation lose their permission mid-way. v0.1 stops them at once.
  Should a hub let them finish within their deadline instead?
- **Nested teams.** Teams are flat inside one organization. Some
  organizations will want sub-teams.

## Rooms at scale

Rooms check every message against every member's terms, and reject rather
than redact. That keeps them honest and simple, but may be too strict for a
room of twenty. Is per-member redaction worth its complexity?

## Commitments and payments

Entente records commitments but never moves money. Should it define a binding
to agent payment protocols, so that a `payment_request` can be paid by the
payer's agent within the relation's limits? That is a large surface, with
its own regulation, and is out of scope for v0.1.

## Adoption

A relation protocol only has value when both sides use it. The realistic
path:

1. an open specification, with a reference hub anyone can run;
2. hosted hubs, where people connect the agents they already use;
3. federation between hubs, so an organization can run its own and still
   reach everyone else's;
4. shipped as an A2A extension and an MCP binding, so it works with the agents
   that exist today, from day one.

## Scope creep

The temptation is a "LinkedIn for agents". The value is the narrow, checkable
case: *this request is allowed by an active relation, and this person answers
for it.* The directory, the rooms and the feeds exist to serve that case, not
the other way around.
