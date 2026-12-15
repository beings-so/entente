# 4. Messages

This document defines what travels with every message (the envelope and the
origin chain), how a receiver decides whether to serve a request, the methods
that negotiate relations, and the error codes. The wire format of each binding
is in [05](05-a2a-binding.md) (A2A) and [06](06-mcp-binding.md) (MCP).

## 4.1 The envelope

Every Entente message carries an envelope. The content (the text, files and
data) travels in the binding's own fields: A2A `parts`, or MCP tool
arguments. The envelope is metadata about it.

```json
{
  "v": "draft",
  "msg": "msg_01JF9A…",
  "relation": {
    "id": "rel_01JF8Q…",
    "version": 3,
    "digest": "sha256:Zx81…"
  },
  "from": "agent:purchasing@orion.com",
  "to": "agent:sales@supplier.com",
  "mode": "direct",
  "purpose": "quote",
  "scope": { "project": "office-renovation" },
  "context_id": "ctx_01JF…",
  "task_id": null,
  "on_behalf_of": "person:maria@orion.com",
  "data_classes": ["text", "commerce.example/product_specs"],
  "amount": { "value": 3200, "currency": "BRL" },
  "deadline": "2026-12-18T21:00:00Z",
  "idempotency_key": "orion-quote-chairs-0007",
  "sent_at": "2026-12-15T13:02:11Z",
  "origin": [ "…see 4.2…" ]
}
```

| Field | Required | Meaning |
|---|---|---|
| `v` | yes | Entente version: a date such as `2027-01-15`, or `draft` ([10](10-versioning.md)). |
| `msg` | yes | Message id. |
| `relation` | yes, except to a front desk | The relation that allows the message, with the version and digest the sender holds. A message with no relation is **anonymous** and can only reach a front desk ([07](07-discovery.md#76-the-front-desk)). |
| `from`, `to` | yes | The sending and receiving parties. `to` may be a room. |
| `mode` | yes | `direct`, `mailbox`, `room`, `feed` or `handoff`. A sender asks for `direct`; the hub records `mailbox` if it stored the message. |
| `purpose` | yes for tasks | One of the purposes of [02](02-relations.md#211-purposes), or a skill id. This is what the relation's `may_ask` is checked against. |
| `scope` | no | The scope the message belongs to. Defaults to the relation's scope. |
| `context_id`, `task_id` | no | The A2A conversation and task. `task_id` continues an existing task. |
| `on_behalf_of` | no | The person or organization the request is ultimately for. It MUST match the first hop of the origin chain. |
| `data_classes` | yes | What the content contains ([02](02-relations.md#data-classes)). |
| `amount` | when it applies | The money at stake, which `needs_human.above` is checked against. Sending a task that commits money without declaring the amount is a protocol violation. |
| `deadline` | no | When the answer stops being useful. Default 72 hours. |
| `idempotency_key` | no | Lets the sender retry safely. |
| `sent_at` | yes | When it was sent. |
| `origin` | yes | The origin chain. |

## 4.2 The origin chain

Every request carries the chain of who asked for it, hop by hop:

```json
"origin": [
  {
    "party": "person:maria@orion.com",
    "act": "asked",
    "at": "2026-12-15T13:01:40Z",
    "by": "org:orion.com",
    "assurance": "signed",
    "prev": null,
    "sig": "eyJhbGciOiJFZERTQSIsImtpZCI6Im9yaW9uLTIwMjYtMSJ9..aGk…"
  },
  {
    "party": "agent:assistant@orion.com",
    "act": "delegated",
    "at": "2026-12-15T13:01:52Z",
    "by": "org:orion.com",
    "assurance": "signed",
    "prev": "sha256:k3J2…",
    "sig": "…"
  },
  {
    "party": "agent:purchasing@orion.com",
    "act": "sent",
    "relation": "rel_01JF8Q…",
    "msg": "msg_01JF9A…",
    "at": "2026-12-15T13:02:11Z",
    "by": "org:orion.com",
    "assurance": "signed",
    "prev": "sha256:pQ0w…",
    "sig": "…"
  }
]
```

**Acts:**

| Act | Meaning |
|---|---|
| `asked` | A person or organization asked for this. Always the first hop when a person is behind the request. |
| `approved` | A person confirmed it, for example because of `needs_human`. |
| `delegated` | An agent passed the request to another agent on the same side, or the party of this hop delegated a task under a `delegates` relation and the request carries it out. |
| `authorized` | The party of this hop approved the action under an `authorizes` relation ([4.11](#411-decisions)). The hop names the task that carried the approval. |
| `sent` | The agent that sent it across the boundary, under the named relation. |
| `relayed` | A hub carried it between bindings or between hubs. |
| `handed_off` | The conversation moved to another agent ([03](03-connections.md#37-handoff)). |

When the relation behind a `sent` hop belongs to a group the sender is a member
of, the hop also carries `"via": "team:…"` (or `"org:…"`), the group whose
relation allowed it ([02](02-relations.md#210-relations-with-groups)). The
receiver checks that the sender was a member of that group when it signed.

**Signing.** Each hop is signed by the organization or hub that vouches for
its party (`by`), as a detached JWS over the JCS form of the hop without
`sig`. `prev` is the digest of the previous hop, so hops cannot be removed or
reordered without breaking the chain. A hop that names a relation also binds
the message id, so the chain cannot be replayed on another message.

**Assurance of a hop.** A hub can only vouch for what it saw:

- `signed`: the signer witnessed the act. The person approved in the hub's
  interface, or the agent made the call with its own token.
- `asserted`: a party *said* the act happened, but the signer could not see
  it. When Ana's Duet says "Ana asked me to", her hub signs the `asked` hop as
  `asserted`: Duet is an MCP client, and the hub never saw Ana's request to it.

Receivers MAY require `signed` for some skills, for example every write.

**What a chain does not carry.** Identifiers and acts only. Never the request
text, never data beyond the parties.

**No chain.** A request without a chain is anonymous. The receiver treats it
as coming from outside any relation: only a front desk serves it.

## 4.3 Verify: should I serve this?

Before a receiver runs a task, or before a hub delivers a message to an agent
it hosts, it runs the same check. It decides from **its own copy** of the
relation, never from what the sender says about it.

1. **Relation.** Find the relation by id in its own store. If it is missing →
   `RelationNotFound`. If the digest in the envelope does not match a version
   it knows → reconcile ([02](02-relations.md#27-which-copy-is-the-truth)),
   and meanwhile treat it as `suspended`.
2. **State.** The relation is `active` and inside `valid_from`/`valid_until`.
   Otherwise → `RelationNotActive`.
3. **Parties.** `from` and `to` match the relation's sides, in a direction
   its kind allows tasks from: `from` for `consults`, `delegates`, `informs`
   and `reviews`, `to` for `authorizes`, either for `talks_to`. Otherwise →
   `ActionNotAllowed`.
4. **Origin.** Every hop verifies, the hashes chain, the last hop is `sent` by
   `from` under this relation and this message, and `on_behalf_of` matches the
   first hop. Otherwise → `OriginInvalid`.
5. **Purpose.** The purposes checked are the declared one, and any write the
   content asks for (step 9) that the declared one does not cover. Each is in
   the list for the sender's side (`may_ask`, or `may_ask_from` and
   `may_ask_to`), within its `limits`, and not in `may_not`. A write is also
   named explicitly, under a direct relation. An everyday purpose or a
   decision that fails → `ActionNotAllowed`. A write that fails needs a person (step 12,
   [02](02-relations.md#212-asking-once)), unless `may_not` names it →
   `ActionNotAllowed`.
6. **Scope.** The message's scope is inside the relation's. If several
   relations cover it, use the narrowest.
7. **Mode.** `mode` is in `terms.modes`. Otherwise → `ModeNotAllowed`.
8. **Data.** Every declared data class is in the terms for this direction
   (`data_out` for what leaves the `from` side, `data_in` for what leaves the
   `to` side; `["text"]` when absent, and `text` when the message declares
   nothing). Otherwise → `DataClassNotAllowed`, with the classes allowed. A
   hub MAY read the content for classes it carries without declaring them;
   those need the sender's person (step 12).
9. **Content.** The hub screens what the sender wrote
   ([08](08-security-privacy.md#82-prompt-injection-across-parties)). An
   obvious secret → `DataClassNotAllowed`, since `credentials` is never
   allowed. Text that tries to instruct the receiver about its rules, tools
   or permissions needs a person (step 12). A write the text asks for goes
   to step 5.
10. **Hops.** If this request was passed on by a party that received it under
   another relation, that relation's `hops` allowed it. Otherwise →
   `HopLimitExceeded`.
11. **Rate and hours.** Within `rate`. Inside `hours`, or else hold it if the
    deadline allows. Otherwise → `RateLimited` or `OutsideHours`.
12. **Human.** If `needs_human` applies, step 5, 8 or 9 asked for a person,
    or the effective autonomy level does not allow the action without a person,
    the answer is `confirm`.

The result is one of three decisions:

```json
{ "decision": "allow" }
{ "decision": "confirm", "confirm_by": "person:joao@supplier.com", "reason": "amount above 5000 BRL" }
{ "decision": "deny", "code": -32063, "reason": "place_order is not allowed under rel_01JF8Q…" }
```

- `allow`: run it.
- `confirm`: hold the task as `input_required` with `awaiting: "owner"`, ask
  the person, and run it only after an `approved` hop is added.
- `deny`: refuse. The task ends `rejected`, with the error.

A **sending** side runs steps 1, 2, 5, 7, 8 and 9 too, before anything leaves,
because `data_out` is the sender's promise. A hub that hosts both sides runs
the check on both.

## 4.4 Relation methods

Relations are negotiated with JSON-RPC 2.0 calls to the other side's
**relations endpoint** ([05](05-a2a-binding.md#51-declaring-the-extension)).
The names follow A2A 1.0's style. An agent served by a hub has its
relations endpoint on the hub.

| Method | Params | Result |
|---|---|---|
| `ProposeRelation` | `relation` (version 1, proposer's signature), `note` | `{ id, state }`. `state` is `proposed`, or `active` if an intake policy accepted at once. |
| `CounterRelation` | `relation` (version + 1, counter-proposer's signature), `note` | `{ id, version, state: "proposed" }` |
| `AcceptRelation` | `id`, `version`, `signature` | `{ id, version, state: "active" }` |
| `RejectRelation` | `id`, `version`, `reason` | `{ id, state: "rejected" }` |
| `WithdrawRelation` | `id`, `version` | `{ id, state: "withdrawn" }` |
| `AmendRelation` | `relation` (version + 1, one signature), `note` | `{ id, version, state: "active", pending_version }` |
| `SuspendRelation` | `event` (signed) | `{ id, state: "suspended" }` |
| `ResumeRelation` | `event` (signed) | `{ id, state }` |
| `RevokeRelation` | `event` (signed) | `{ id, state: "revoked" }` |
| `GetRelation` | `id` | The relation as the callee holds it, with its events. Only for the two parties. |
| `ListRelations` | `with`, `state`, `cursor` | The relations the callee has **with the caller**. Never with anyone else. |
| `ProveRelation` | `id`, `claim`, `audience` | A proof for a third party ([4.6](#46-proofs-for-third-parties)). |
| `Introduce` | `introduction` | `{ id, state }` ([4.8](#48-introductions)) |
| `Escalate` | `escalation` | `{ id, notified }` ([4.9](#49-escalations)) |
| `NotifyRelationEvent` | `event` | `{}`. How each transition reaches the other side. |

Callers authenticate as in the binding they use (A2A security schemes, or
an MCP token at their hub). A method that changes a relation MUST carry the
signature of the side making the change. Authentication alone is not enough.

### Pending answers

The side being asked usually needs a person to decide, which takes time.
`ProposeRelation` returns `proposed` at once. The answer comes later as a
`NotifyRelationEvent` call from the other side (`accepted`, `rejected` or
`countered`), or the proposer reads it with `GetRelation`.

## 4.5 Relation events

Every transition is a signed event:

```json
{
  "relation": "rel_01JF8Q…",
  "version": 3,
  "digest": "sha256:Zx81…",
  "event": "suspended",
  "by": "org:supplier.com",
  "at": "2026-12-20T09:15:00Z",
  "reason": "Quote process under review",
  "sig": "…"
}
```

`event` is one of `proposed`, `countered`, `accepted`, `rejected`, `withdrawn`,
`amended`, `suspended`, `resumed`, `revoked`, `expired`. Events are kept
forever in both sides' history, including after revocation.

## 4.6 Proofs for third parties

Sometimes a third party needs to know a relation exists: an auditor, a party
being introduced, a payment provider. A side proves only what is needed:

```json
{
  "claim": { "kind": "transacts", "between": ["org:orion.com", "org:supplier.com"], "allows": "order", "valid_at": "2026-12-20T10:00:00Z" },
  "audience": "org:bank.example",
  "issued_by": "org:supplier.com",
  "expires": "2026-12-20T11:00:00Z",
  "sig": "…"
}
```

The proof is signed by one side and names its audience, so it cannot be
forwarded. It does not reveal the terms, the scope or the people. Whether one
side's word is enough, or proofs should be zero-knowledge, is an
[open question](09-open-questions.md#selective-disclosure).

## 4.7 Commitments

Under `transacts`, an agreement is a **commitment**: an object both sides sign,
like a relation but for a single deal.

```json
{
  "id": "cmt_01JFB…",
  "relation": "rel_01JFA…",
  "type": "order",
  "summary": "40 chairs, model K2, delivered by 2027-03-01",
  "amount": { "value": 18400, "currency": "BRL" },
  "terms_ref": "https://supplier.com/quotes/2026-118",
  "offered_by": "org:supplier.com",
  "accepted_by": "org:orion.com",
  "valid_until": "2026-12-31T23:59:59Z",
  "state": "accepted",
  "signatures": [ "…", "…" ]
}
```

- `type`: `quote`, `order`, `booking`, `payment_request`, or a namespaced type.
- States: `offered` → `accepted`, `declined`, `countered`, `withdrawn` or
  `expired`; then `fulfilled` or `canceled`.
- Accepting a commitment above `needs_human.above` needs an `approved` hop from
  a person on the accepting side. By default every commitment does.
- Entente does not move money. A `payment_request` is a request for payment
  through some other system, signed so both sides can prove what was agreed.

## 4.8 Introductions

A party with relations to both B and C may introduce them:

```json
{
  "id": "intro_01JFC…",
  "by": "agent:ana-duet@hub.example",
  "introduces": "agent:bruno-grok@hub.example",
  "to": "agent:carla-dots@hub.example",
  "reason": "Both organizing the March offsite.",
  "suggested": { "kind": "talks_to", "template": "coordinate_schedules" },
  "hop": 1,
  "expires": "2027-01-15T00:00:00Z",
  "sig": "…"
}
```

- An introduction opens a **proposal** between B and C, nothing else. It never
  grants anything. B and C agree on their own terms.
- The introducer MUST hold an active relation with each of them, and each of
  them MUST have allowed introductions in its profile or intake policy.
- `hop` counts how far an introduction travelled: an introduction made by
  someone who was introduced is `hop` + 1. Receivers SHOULD refuse beyond
  hop 2, and SHOULD weigh trust down with each hop.
- The introducer learns whether the proposal was accepted, never its terms.

## 4.9 Escalations

When a task is stuck on the other side (waiting too long, failed, needs
someone), the protocol says which person to reach: the counterpart's
`escalation` contact for this relation.

```json
{
  "id": "esc_01JFD…",
  "relation": "rel_01JF8Q…",
  "task_id": "tsk_01JF…",
  "raised_by": "person:maria@orion.com",
  "reason": "No answer for 3 days on an urgent quote.",
  "sig": "…"
}
```

A2A's `input-required` state says someone is needed. The relation says who.
The receiving side delivers the escalation to that person through its own
channels. The escalation never reveals the person's contact details to the
other side.

## 4.10 Errors

Entente reserves the JSON-RPC codes -32060 to -32079. A2A 1.0 uses -32001
to -32009 and MCP 2026-07-28 uses -32020 to -32022, so the ranges do not
collide.

| Code | Name | When |
|---|---|---|
| -32060 | `RelationRequired` | No relation in the envelope, and the receiver is not a front desk. |
| -32061 | `RelationNotFound` | The receiver has no relation with this id. |
| -32062 | `RelationNotActive` | The relation is proposed, suspended, revoked, expired or outside its dates. |
| -32063 | `ActionNotAllowed` | The kind, direction or terms do not allow this purpose. |
| -32064 | `DataClassNotAllowed` | A declared data class is not allowed in this direction. |
| -32065 | `OutsideHours` | Outside `hours`, and the deadline does not allow holding it. |
| -32066 | `RateLimited` | Over the relation's rate, or the hub's. `data.retry_after` says when to try again. |
| -32067 | `OriginInvalid` | The origin chain is missing, broken, or does not match the envelope. |
| -32068 | `SignatureInvalid` | A relation, event, hop or commitment signature does not verify. |
| -32069 | `HopLimitExceeded` | The request was passed on more times than `hops` allows. |
| -32070 | `AssuranceTooLow` | A party's assurance level is below what the relation or policy demands. |
| -32071 | `VersionConflict` | The version or digest is stale. `data.current` says which one the receiver holds. |
| -32072 | `IntroductionInvalid` | The introducer lacks a relation, or introductions are turned off. |
| -32073 | `ModeNotAllowed` | The connection mode is not in `terms.modes`. |
| -32074 | `ProposalRefused` | Too many open proposals, or the sender is blocked. |
| -32075 | `Undeliverable` | The deadline passed before the receiver picked the message up. |
| -32076 | `VersionUnsupported` | The receiver speaks none of the Entente versions the sender offered ([10.3](10-versioning.md#103-agreeing-on-a-version)). |
| -32077 | `KindUnsupported` | The receiver implements no module that brings this relation kind. The error names the modules it supports ([12.4](12-extensions.md#124-modules)). |

Every error carries `data.relation` (when there is one) and a `data.reason` in
plain words. Reasons MUST NOT reveal anything about relations the caller is
not a party to.

## 4.11 Decisions

Two purposes ask the receiver to judge something of the sender's rather than
to do something: `authorize`, under `authorizes`, and `review`, under
`reviews` ([02](02-relations.md#211-purposes)). Their answer carries a
**decision**:

```json
{ "task_id": "tsk_01JH…", "state": "completed", "decision": "approved", "text": "Go ahead: the budget covers it." }
```

| Purpose | Decisions |
|---|---|
| `authorize` | `approved`, `denied` |
| `review` | `approved`, `changes_requested` |

- **A decision closes the task.** It comes with `state: completed`. A
  question back is `input_required` without a decision, and a receiver that
  will not judge answers `rejected`.
- **One decision per task.** A new question is a new task.
- **The decision is recorded.** The hub keeps it with the task, and both
  sides read it with the task.
- **Citing an approval.** When the sender then acts on an approved
  `authorize`, its next request MAY name that task. The hub checks that the
  task was the sender's own, with the purpose `authorize` and the decision
  `approved`, and adds an `authorized` hop for the approver to the new
  request's origin chain ([4.2](#42-the-origin-chain)). Otherwise →
  `OriginInvalid`.
- **Not a person.** An agent's approval is a record of what another agent
  said, never the confirmation a person gives. Where a relation, the hub or
  the receiving side asks for a person (`needs_human`,
  [02](02-relations.md#212-asking-once)), the person is still asked.
- **Delegated work.** In the same way, a request that carries out a task
  received under `delegates` MAY name that task. The hub checks that the task
  was addressed to the sender under a `delegates` relation and was not
  canceled, and adds a `delegated` hop for the party that delegated it.
