# 2. Relations

A relation is the object at the center of Entente: a signed, negotiated,
revocable agreement between two parties. This document defines its shape, the
kinds of relation, the vocabulary of terms, how it is signed, and its
lifecycle.

## 2.1 The relation object

```json
{
  "id": "rel_01JF8Q3T6Y2M4N7P9R1S3V5X7Z",
  "version": 3,
  "kind": "consults",
  "profile": "commerce.example/supplier-quotes",
  "from": "agent:purchasing@orion.com",
  "to": "agent:sales@supplier.com",
  "scope": { "project": "office-renovation" },
  "terms": {
    "may_ask": ["quote", "order_status"],
    "may_not": ["place_order"],
    "data_out": ["text", "commerce.example/product_specs"],
    "data_in": ["text", "financial"],
    "needs_human": { "above": { "amount": 5000, "currency": "BRL" } },
    "max_autonomy": 2,
    "rate": { "per_day": 200, "open_tasks": 10 },
    "hops": 0,
    "retention": { "days": 180, "train": false },
    "modes": ["direct", "mailbox"]
  },
  "accountable": {
    "from": "person:maria@orion.com",
    "to": "person:joao@supplier.com"
  },
  "escalation": {
    "from": "person:maria@orion.com",
    "to": "person:sales-lead@supplier.com"
  },
  "assurance": { "from": "domain", "to": "domain" },
  "valid_from": "2026-12-15T00:00:00Z",
  "valid_until": "2027-06-30T23:59:59Z",
  "state": "active",
  "previous": "sha256:3b1f…",
  "signatures": [
    { "by": "org:orion.com", "kid": "orion-2026-1", "jws": "eyJhbGciOiJFZERTQSIsImtpZCI6Im9yaW9uLTIwMjYtMSJ9..Q2Fp…" },
    { "by": "org:supplier.com", "kid": "sup-2026-2", "jws": "eyJhbGciOiJFZERTQSIsImtpZCI6InN1cC0yMDI2LTIifQ..bW9k…" }
  ]
}
```

| Field | Meaning |
|---|---|
| `id` | Stable across versions. |
| `version` | Starts at 1. Every change to anything but `state` and `signatures` is a new version, signed again by both sides. |
| `kind` | One of the [twelve kinds](#22-kinds). |
| `profile` | Optional. The company's or the industry's own name for this kind of relation, an extension name such as `commerce.example/supplier-quotes`. It names; it never allows anything the kind does not ([12.3](12-extensions.md#123-relation-profiles)). |
| `from`, `to` | The two parties. For directional kinds, the direction matters. For mutual kinds, the order is only the order of the proposal. |
| `scope` | Where the relation holds. See [2.4](#24-scope). |
| `terms` | What is allowed. See [2.3](#23-terms). |
| `accountable` | Who answers for each side under this relation. It defaults to each agent's accountable person. |
| `escalation` | Who to reach on each side when something is stuck. It defaults to `accountable`. |
| `assurance` | The assurance level each side had when it signed. |
| `valid_from`, `valid_until` | When the relation holds. `valid_until` is REQUIRED. Relations do not last forever by default. |
| `state` | See [2.6](#26-lifecycle). |
| `previous` | The digest of the previous version, so the history is a chain. Absent in version 1. |
| `signatures` | One per side. See [2.5](#25-signatures). |

A relation has exactly two parties. One of them may be a group, an
organization or a team, whose members then hold the relation in their own
name ([2.10](#210-relations-with-groups)). A conversation with more than two
parties uses a room, where each member holds a `member_of` relation with the
room ([03](03-connections.md#35-room)).

## 2.2 Kinds

`kind` comes from a small, closed vocabulary, so both sides read it the same
way. Each kind has a **runtime meaning**: what the receiving side lets
through. A relation never allows more than its kind, whatever its terms or
its [profile](12-extensions.md#123-relation-profiles) say.

The v0 draft had six kinds. v0.1 keeps them and adds six. The new ones come
from teams where people and agents already work together (*reviews*,
*member of*) and from cases that cross organizations, like commerce, audits
and handing a conversation over.

`may_ask` lists purposes only for `consults`, `talks_to` and `delegates`.
The kinds that carry one fixed purpose (`informs`, `reviews`, `authorizes`)
allow that purpose and nothing else, and the purposes `authorize` and
`review` are allowed only under their kinds.

### Asking

| Kind | Direction | Who may start a task | Runtime meaning |
|---|---|---|---|
| `consults` | one way | `from` | `from` may ask `to` for answers and work, limited to `may_ask`. `to` never starts tasks under it. |
| `talks_to` | mutual | either | Mutual `consults`. `may_ask` applies to both sides unless the terms split it (`may_ask_from`, `may_ask_to`). |

### Acting for someone

| Kind | Direction | Who may start a task | Runtime meaning |
|---|---|---|---|
| `delegates` | one way | `from` | `from` hands tasks to `to`, and `to` **acts on `from`'s behalf**. `from` may ask what `may_ask` names, as in `consults`. When `to` writes to a third party to carry out a delegated task, it names that task, and the new request carries `from` in its origin chain (act `delegated`), so the third party sees on whose behalf it acts. |
| `represents` | agent → person or org | none by itself | The agent `from` speaks for `to` within the scope: a front desk, an assistant, a spokesperson. Counterparties may take what the agent says, within the scope, as `to`'s word. It must be signed by `to` and by the agent's owner. |
| `authorizes` | one way | `to`, purpose `authorize` only | `from` decides on what `to` does within the scope. Before an action it is unsure about, `to` asks `from` with the purpose `authorize`, and `from` answers with a **decision**, `approved` or `denied` ([04](04-messages.md#411-decisions)). When `to` then acts, its request may cite the approval, and carries `from` in its origin chain (act `authorized`). Between agents, this lets one agent ask another instead of a person. Between a person or organization and an agent, it is also the standing grant that `delegates` and `represents` rely on when the principal is in another organization. An agent's decision never stands in for a person where a relation or the receiving side asks for one (`needs_human`, [2.12](#212-asking-once)). |

### Information

| Kind | Direction | Who may start a task | Runtime meaning |
|---|---|---|---|
| `informs` | one way | `from`, purpose `notify` only | `from` sends updates to `to` and expects no work back. An update is complete when it is delivered: it never becomes an open task, and `to` does not answer it. `to` consented to receive them, which is what keeps it from being spam. Subscribing to someone's updates is proposing an `informs` relation in which you are `to`. |
| `audits` | one way | `from`, read-only | `from` (an auditor) may read `to`'s ledger entries for this scope ([08](08-security-privacy.md#86-the-ledger)). No writes, ever. |

### Work across boundaries

| Kind | Direction | Who may start a task | Runtime meaning |
|---|---|---|---|
| `reviews` | one way | `from`, purpose `review` only | `from` submits work for review with the purpose `review`, and `to` answers with a decision, `approved` or `changes_requested` ([04](04-messages.md#411-decisions)). Nothing `from` produces in this scope counts as final until `to` approved it. Cross-organization version of *Hands in for review to*. |
| `hands_off` | one way | `from` | `from` may transfer a live conversation, with its context, to `to`. After the transfer, `to` owns it ([03](03-connections.md#37-handoff)). |
| `transacts` | mutual | either | Both sides may exchange **offers** and **commitments**: quotes, orders, bookings, payment requests. A commitment is a signed object of its own ([04](04-messages.md#47-commitments)). Entente never moves money. It records what was agreed and who agreed it. |

### Structure

| Kind | Direction | Who may start a task | Runtime meaning |
|---|---|---|---|
| `member_of` | party → room, organization or team | per room; none for groups | `from` is a member of `to`. For a room, see [03](03-connections.md#35-room). For an organization or team, `from` is a person or an agent, a person's terms carry a `role`, and the member holds every relation the group holds ([2.10](#210-relations-with-groups)). Signed by the member (an agent's owner signs for it) and by the room's owner or an owner or admin of the group. |
| `custom` | one way | none | Documentation only, with a `label` (for example *mentors*). It grants nothing, like *Custom* in the Network. |

### Writes

A **write** is a request that commits the receiving side to something in
the world: one of the write purposes of [2.11](#211-purposes) (`schedule`,
`send`, `change`, `transact`), or a skill with `writes: true` in the
receiver's profile. Writes need all of the following:

1. a **direct** relation between the two parties. An introduction, a second
   hop, a badge from a public front desk or a group's relation never allows a
   write;
2. a kind that allows tasks from that side;
3. the purpose or skill named in `may_ask`, by id. A wildcard never covers a
   write.

A write that a direct relation does not name yet, or that comes under a
group's relation, is not refused outright: the receiving side's person can
be asked once ([2.12](#212-asking-once)).

## 2.3 Terms

Terms say what is allowed under the relation. Every field is optional. A
missing field means the most restrictive default, shown in the table.

`data_out` and `data_in` are relative to `from`: `data_out` is what may leave
`from`'s side, and `data_in` is what may come back to it.

| Term | Default | Meaning | Enforced by |
|---|---|---|---|
| `may_ask` | nothing | Purposes ([2.11](#211-purposes)) and skill ids that may be asked. `["*"]` means every everyday purpose and every read-only skill. | receiver |
| `may_ask_from`, `may_ask_to` | `may_ask` | Per-side lists for mutual kinds: `may_ask_from` is what `from` may ask `to`, and `may_ask_to` is what `to` may ask `from`. | receiver |
| `may_not` | — | Purposes and skill ids that are never allowed, even if a wildcard would cover them. | receiver |
| `limits` | — | Limits on single purposes, such as `{ "schedule": { "until": "2027-01-31T00:00:00Z", "per_day": 5 } }`. Past `until`, or after `per_day` requests from the same side in 24 hours, the purpose counts as not named. | receiver |
| `data_out` | `["text"]` | Data classes that may leave `from`'s side. | sender (`from`), and the hub |
| `data_in` | `["text"]` | Data classes that may come back to `from`. | sender (`to`), and the hub |
| `needs_human` | see below | When a person must confirm before the receiver runs a task. | receiver, and the sender's own rules |
| `max_autonomy` | `1` | The highest autonomy the receiver may use for tasks under this relation. The effective level is the lowest of this value and both agents' own levels. | receiver |
| `rate` | `{ "per_day": 50, "open_tasks": 5 }` | `per_minute`, `per_day`, and `open_tasks`, the number of tasks that may be open at once. | receiver, and the hub |
| `hours` | always | Windows when requests are accepted, for example `{ "tz": "America/Sao_Paulo", "windows": ["Mon-Fri 08:00-19:00"] }`. Requests outside them wait in the mailbox or fail, depending on their deadline. | receiver |
| `hops` | `0` | How many further parties the receiver may pass a request on to. `0` means it handles the request itself and may not re-delegate it. | receiver |
| `retention` | `{ "days": 30, "train": false }` | How long the receiver may keep what it received, and whether it may use it to train models. | receiver (declared; cannot be checked from outside) |
| `modes` | `["direct", "mailbox"]` | The [connection modes](03-connections.md) allowed. | hub, and receiver |
| `ext` | — | Industry- or app-specific terms, keyed by an [extension name](12-extensions.md#121-extension-names): `{"acme.com/retail": {…}}`. Parties that don't understand a name MUST treat the relation as not allowing anything that depends on it. | both |

### needs_human

```json
"needs_human": {
  "above": { "amount": 5000, "currency": "BRL" },
  "for": ["schedule", "transact"],
  "always": false
}
```

- `above`: any task whose declared amount ([04](04-messages.md#41-the-envelope))
  is higher needs a person.
- `for`: purposes and skill ids that always need a person.
- `always`: every task needs a person.

The default is `{ "for": [every write the relation names] }`: every write needs
a person unless the relation says otherwise. `needs_human` is a **minimum**.
Each side may ask for a person more often under its own rules, for example
for deletes, payments and messages to customers.

### Data classes

Data classes are a short, standard list, so filters can be written once.

| Class | Covers |
|---|---|
| `text` | The plain request and answer. |
| `contact` | Names, e-mails, phone numbers of people. |
| `calendar.free_busy` | Whether someone is free, without details. |
| `calendar.details` | Titles, attendees and places of events. |
| `documents` | Files and their contents. |
| `financial` | Prices, invoices, account balances. |
| `location` | Where someone is or will be. |
| `health` | Anything about health. |
| `pii.sensitive` | Government ids, and anything else the law treats as sensitive. |
| `credentials` | Passwords, keys, tokens. **Never allowed.** A relation that lists it is invalid. |

Classes of an industry or a company MAY be added under an
[extension name](12-extensions.md#121-extension-names) (`acme.com/sku`). A
message declares the classes it carries
([04](04-messages.md#41-the-envelope)). A hub checks the declaration against
the terms. It cannot fully check the content, so the declaration is a
statement the sender answers for.

## 2.4 Scope

Scope says where the relation holds:

| Scope | Example |
|---|---|
| everything | `{}` |
| project | `{ "project": "office-renovation" }` |
| deal | `{ "deal": "Q1-renewal" }` |
| ticket | `{ "ticket": "SUP-4411" }` |
| conversation | `{ "context": "ctx_01JF…" }`, a single A2A `contextId` |
| room | `{ "room": "room:offsite-2027@hub.example" }` |

Scope values are labels the two sides agree on. A message names its scope in
the envelope. When more than one relation between the same parties covers a
message, the **narrowest** scope wins, and among equally narrow ones the most
restrictive terms win. A narrower relation can tighten a broader one, never
loosen it.

## 2.5 Signatures

A relation is valid only when both sides' signatures verify against keys that
were valid at signing time.

**What is signed.** The relation without `state` and `signatures`, serialized
with the JSON Canonicalization Scheme (RFC 8785). `state` is left out because
one side can change it alone ([2.6](#26-lifecycle)). Those changes are signed
events of their own.

**How.** Each side makes a JWS (RFC 7515) with a detached payload: the
compact form with an empty middle part. The protected header MUST contain:

```json
{
  "alg": "EdDSA",
  "kid": "orion-2026-1",
  "typ": "entente-relation+jws",
  "entente_party": "org:orion.com",
  "entente_custody": "self",
  "iat": 1765800000
}
```

- `entente_party` is the side the signature is for: the organization, or the
  hosted agent or person.
- `entente_custody` is `self` when the organization signed with its own key,
  and `hub` when a hub signed on the party's behalf with a custodial key.

**Digest.** The digest of a version is `sha256:` followed by the base64url
SHA-256 of the same canonical bytes. `previous` links each version to the one
before it. Messages carry the digest so both sides know they mean the same
version ([04](04-messages.md#41-the-envelope)).

## 2.6 Lifecycle

```mermaid
stateDiagram-v2
    [*] --> proposed: propose
    proposed --> proposed: counter (new version)
    proposed --> active: accept
    proposed --> rejected: reject
    proposed --> withdrawn: withdraw
    active --> active: amend (new version)
    active --> suspended: suspend
    suspended --> active: resume
    active --> revoked: revoke
    suspended --> revoked: revoke
    active --> expired: valid_until passed
    suspended --> expired: valid_until passed
    rejected --> [*]
    withdrawn --> [*]
    revoked --> [*]
    expired --> [*]
```

| Transition | From → to | Who | Signatures needed |
|---|---|---|---|
| propose | — → `proposed` | either side | the proposer's |
| counter | `proposed` → `proposed` (version + 1) | the side being asked | the counter-proposer's. The other side answers next. |
| accept | `proposed` → `active` | the side being asked | both: the proposer's, already on it, and the acceptor's |
| reject | `proposed` → `rejected` | the side being asked | one |
| withdraw | `proposed` → `withdrawn` | the proposer | one |
| suspend | `active` → `suspended` | either side | one |
| resume | `suspended` → `active` | the side that suspended. If both did, both. | one per suspending side |
| amend | `active` → `active` (version + 1) | either side proposes, the other accepts | both, on the new version |
| revoke | `active` or `suspended` → `revoked` | either side | one |
| expire | `active` or `suspended` → `expired` | nobody: `valid_until` passed | none |

Rules:

- **Either side may suspend or revoke on its own, at any time.** A relation
  that needs both sides to end it is a trap.
- **Revocation and expiry are final.** To talk again, the parties start a new
  relation, with a new `id`.
- **An amendment does not interrupt the relation.** While it is pending, the
  current version holds. A counter to an amendment works like a counter to a
  proposal.
- **Every transition is a signed event** sent to the other side
  ([04](04-messages.md#45-relation-events)). The other side MUST stop serving
  requests under a relation that is no longer `active` as soon as it learns of
  it. The side that suspended or revoked stops at once, without waiting for an
  acknowledgement.
- A proposal that gets no answer expires after `proposal_ttl`, 14 days by
  default.

## 2.7 Which copy is the truth

Each side keeps its own copy of the relation and its events. A hub keeps
copies for the parties it hosts. Copies can disagree, for example when an event
was lost.

The authoritative state is:

1. the highest version that both sides signed;
2. then the latest valid one-sided event on top of it (suspend, resume,
   revoke), ordered by its signed timestamp;
3. then `expired`, if `valid_until` has passed.

When a party sees a digest or a state it does not recognize (in a message, or
in an answer to `GetRelation`), it MUST treat the relation as being in the
**more restrictive** of the two states until the copies are reconciled:
`revoked` over `suspended` over `active`. Reconciling means exchanging the
missing signed events, never taking the other side's word for them.

## 2.8 Badges: short-lived relations

A **badge** is an ordinary relation with three traits:

- it was issued by a front desk or an intake policy, not negotiated by a person;
- it is short: `valid_until` is days or weeks away, not months;
- its terms are narrow: read-only skills, a small rate, `hops: 0`.

```json
{
  "kind": "consults",
  "from": "agent:assistant@acme.com",
  "to": "agent:sales@supplier.com",
  "scope": { "deal": "quote-2026-118" },
  "terms": { "may_ask": ["quote"], "rate": { "per_day": 20 } },
  "valid_until": "2027-01-10T00:00:00Z",
  "badge": { "issued_by": "agent:front-desk@supplier.com", "policy": "pol_quotes" }
}
```

A badge never allows a write, whatever its terms say. To get one, the parties
amend it into a full relation, which a person on the receiving side accepts.

## 2.9 Templates (non-normative)

Most people should never write terms by hand. Hubs SHOULD offer templates.
A template published in a vocabulary is a relation profile, and the
relations made from it carry its name
([12.3](12-extensions.md#123-relation-profiles)). A starting set:

| Template | Kind | Terms |
|---|---|---|
| Coordinate schedules | `talks_to` | `may_ask: ["availability", "propose"]`, `data_out`/`data_in: ["calendar.free_busy"]`, 90 days |
| Ask questions | `consults` | `may_ask: ["*"]` (everyday purposes only), `max_autonomy: 1`, 30 days |
| Delegate tasks | `delegates` | the purposes the owner picks, `needs_human` on every write, `hops: 0`, 30 days |
| Keep me posted | `informs` | purpose `notify`, no answers, 180 days |
| Review my work | `reviews` | purpose `review`, `data_out: ["documents"]`, 30 days |
| Check with me first | `authorizes` | purpose `authorize`, 90 days |
| Buy and sell | `transacts` | `may_ask: ["propose", "transact"]`, `needs_human.above` set by the owner, 90 days |

## 2.10 Relations with groups

An organization or a team ([01](01-identity.md#18-groups)) can be a party to a
relation. One relation with a group stands for one relation with each of its
members, without anyone negotiating forty of them.

**Membership** is itself a relation: `member_of`, from a person or an agent to
the group.

```json
{
  "id": "rel_01JG2B…",
  "kind": "member_of",
  "from": "person:bruno@hub.example",
  "to": "team:casa-verde.events@hub.example",
  "terms": { "role": "admin" },
  "valid_until": "2027-12-31T23:59:59Z",
  "state": "active"
}
```

- It is proposed by either side: a person asks to join, or an admin invites. It
  becomes active when the other side accepts. Opening an invitation link the
  group's admin created counts as the member accepting.
- An agent's membership is proposed or accepted by the agent's owner, never by
  the agent alone.
- A team membership needs an active membership in the team's organization.
  When the organization membership ends, the team memberships end with it.

**A relation with a group.** A group may be either party of any kind that does
not need a single accountable actor on that side. An organization may also be
the principal of two more kinds (see *Kinds* below).

```json
{
  "id": "rel_01JG3C…",
  "kind": "consults",
  "from": "team:casa-verde.events@hub.example",
  "to": "agent:ana-duet@hub.example",
  "terms": { "may_ask": ["availability", "propose"] },
  "valid_until": "2027-03-31T23:59:59Z",
  "state": "active"
}
```

Rules:

- **Each member holds it in their own name.** While a party's `member_of` the
  group is active, it may do what the relation allows that side to do. Above,
  every person and agent in the team may consult Ana's assistant.
- **Leaving ends it at once.** When a membership ends, the member stops
  holding the group's relations. The hub MUST check membership on every
  request, never cache it beyond the request.
- **Owners and admins act for the group.** They propose, accept, amend,
  suspend and revoke the group's relations. For a hosted group, the hub signs
  on the group's behalf when an owner or admin acts, as it does for a hosted
  agent.
- **Never a write.** A relation with a group never allows a write, whatever its
  terms say. This follows from [2.2](#writes): a write needs a direct relation
  between the two parties, and a member is not a party to its group's
  relations. A member who needs a write agrees a relation of its own.
- **Direct relations come first, purpose by purpose.** A request may be
  covered by a direct relation and by the relations of one or more groups.
  Each of its purposes ([2.11](#211-purposes)) is judged against all of them,
  the direct ones first. A `may_not` in any of them refuses it. Otherwise the
  first relation that allows it applies, and the request travels under that
  relation. Otherwise the first that would ask a person decides. A purpose
  that one relation allows stays allowed when another relation is added, and
  a refusal written down in any of them holds in all of them.
- **The chain says which group.** A `sent` hop under a group's relation names
  the group in `via` ([04](04-messages.md#42-the-origin-chain)), so the receiver
  sees both who sent the request and the group that allowed it.
- **One group per relation.** A relation between two groups is not defined in
  v0.1 ([09](09-open-questions.md#groups-at-scale)).
- **Kinds.** `consults`, `talks_to` and `informs` work with groups. `delegates`,
  `reviews`, `transacts` and `hands_off` need a single accountable actor on
  each side, so a group MUST NOT be a party to them. `represents` and
  `authorizes` take an organization only as the principal, as below. A
  decision comes from one party, never from whichever member answers first.
- **An organization as principal.** An organization MAY be the `to` of
  `represents`, the party an agent speaks for, and the `from` of
  `authorizes`, the party that decides. There it takes part as itself, not
  through its members:
  - its members hold nothing under the relation, and the rule that each
    member holds it in their own name does not apply;
  - an owner or admin signs for the organization, as for any of its
    relations;
  - `authorize` requests go to the organization's owners and admins. One of
    them decides in the organization's name, and the ledger records which one
    ([08](08-security-privacy.md#86-the-ledger)).

  The other side MUST be a single party: the agent that speaks, or the party
  that asks before it acts. A team is never the principal. It acts with its
  organization's authority, so it makes these relations through its
  organization.

## 2.11 Purposes

What one agent can ask another has no end. What a request **does** is short
to say: it reads, drafts, works, informs, asks for a decision, or commits the
receiving side to something. Entente names a closed list of purposes, one per request, so that
relations, people, filters and logs read a request the same way.

| Purpose | Effect | Covers |
|---|---|---|
| `ask` | read | Questions and information. |
| `availability` | read | Free and busy times, without details. |
| `propose` | draft | Proposals that bind nobody yet: times to meet, drafts, plans, options. |
| `work` | work | Work handed back to the asker, with no effect outside: research, summaries, documents to review. |
| `notify` | inform | An update that asks for nothing. The task is complete when it is delivered, and the receiver does not answer it. |
| `authorize` | decide | Approve or deny something the sender is about to do. The answer carries a decision, `approved` or `denied`. Only under `authorizes`. |
| `review` | decide | Review work the sender hands in. The answer carries a decision, `approved` or `changes_requested`. Only under `reviews`. |
| `schedule` | commit | Book, move or cancel something in the receiving side's calendar. |
| `send` | commit | Send e-mail, messages or posts in the receiving side's name. |
| `change` | commit | Create, change or delete the receiving side's documents, records or data. |
| `transact` | commit | Orders, paid bookings, payments and refunds: anything with money at stake. |

The four purposes whose effect is `commit` are the **write** purposes
([2.2](#writes)). The two whose effect is `decide` are **decisions**: the
receiving side judges something of the sender's and commits to nothing in the
world, so they are not writes, but they come only with their kinds. The other
five are **everyday** purposes.

- **One purpose per request.** The envelope's `purpose`
  ([04](04-messages.md#41-the-envelope)) is one of the eleven, or a skill id from
  the receiver's profile. A skill names the purpose it falls under
  (`"purpose": "change"`); a shared skill, the purpose its vocabulary gives
  it ([12.2](12-extensions.md#122-vocabularies)). A skill the receiver does
  not know counts as a write.
- **Relations list them.** `may_ask` names purposes and skills, or `"*"` for
  every everyday purpose. Writes are always named one by one. Decisions are
  never named in `may_ask`: the kind allows them.
- **Declared, then checked.** The sender declares the purpose and answers for
  it. The receiving side also reads the content
  ([08](08-security-privacy.md#82-prompt-injection-across-parties)). When the
  text asks for a write that the declared purpose does not cover, for example
  "book Tuesday at 3 pm" sent as `availability`, the request is checked as
  that write too.
- **The action is not the purpose.** "Book a call with Bruno on Tuesday" is
  the action, and `schedule` is its purpose. Hubs show people the action in
  words and check the purpose.

## 2.12 Asking once

Fine-grained permissions fail when they ask people all the time. Entente
asks a person only when a request would commit them to something new, and
lets the answer last.

**When a person is asked.** A request needs a person (the `confirm` decision
of [04](04-messages.md#43-verify-should-i-serve-this)) when it is a write and:

- the relation does not name its purpose for the sender's side yet;
- its purpose is in `needs_human.for`, or `needs_human.always` is set;
- its purpose is past one of its `limits`; or
- the only relation that covers it is a group's ([2.10](#210-relations-with-groups)).

Content screening can also ask for a person
([08](08-security-privacy.md#82-prompt-injection-across-parties)). Everyday
purposes never need a person by themselves: accepting the relation was the
decision. A write in `may_not` is refused, never asked.

**What the person answers.** The receiving side's accountable person sees the
request as [08](08-security-privacy.md#84-human-thresholds) describes, with
its purpose and the reason it is held, and answers one of:

| Answer | Effect |
|---|---|
| **Once** | This request only. The hub adds an `approved` hop and delivers it. The next request for the same purpose is asked again. |
| **Always** | This purpose from this party from now on, within the limits the person sets. The receiving side amends the relation: the purpose joins the sender's list and leaves `needs_human.for`. When the only relation is a group's, the receiving side grants a direct `consults` from the sender with `may_ask: [purpose]`. |
| **Decline** | The task ends `rejected` with `ActionNotAllowed`. |

**Amendments by one side.** A new version needs both signatures
([2.5](#25-signatures)), except for changes that only the signing side gives
something up for:

- either side may narrow what it allows the other side;
- the receiving side may widen what the other side may ask of it: its list in
  `may_ask`, `needs_human` and `limits`.

The new version carries that side's signature alone, and the other side gets
a relation event `amended`. A **grant**, the direct `consults` that *Always*
creates, is signed by the receiving side alone for the same reason: it allows
the other side something and binds it to nothing, and the request it answers
stands as that side's consent. Either side may revoke it.

**Mutual kinds.** In a `talks_to`, *Always* widens only the sender's side. The
hub first splits `may_ask` into `may_ask_from` and `may_ask_to`, so the other
side gains nothing it did not have.

**Held requests wait.** A held request keeps its task `input_required` with
`awaiting: "owner"`. When its deadline passes and nobody answered, the task
ends `rejected` with `Undeliverable`.
