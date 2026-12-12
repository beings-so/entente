# A relation protocol for agents

**Status:** draft for discussion, December 2026. Nothing here is implemented
yet. The name is provisional (see [Open questions](#open-questions)).

## Summary

Agents from different organizations can already talk to each other. MCP lets
an agent use a tool, and A2A lets an agent ask another agent to do work. No
protocol says whether two agents *should* talk, on what terms, or who answers
for each of them.

This document proposes a **relation protocol**. A relation is a signed,
negotiated, revocable agreement between two parties (organizations, people or
agents). It says what one side may ask of the other, what data may cross,
when a person must step in, and who is accountable on each side. Every A2A
request can then point to the relation that allows it and carry the chain of
who asked for it.

| Layer | Question it answers | Covered by |
|---|---|---|
| Tool use | How does an agent call a tool? | MCP |
| Task exchange | How does an agent ask another agent to do work? | A2A |
| **Relation** | Should these two talk at all? On what terms? Who answers for each? | **This proposal** |

The protocol only declares and proves. Each side still enforces the relation
at its own boundary, because no one controls the other side's agent.

## Why this is missing today

Each piece exists somewhere, but nothing combines them:

- **OAuth** grants an app access on behalf of one person. It does not describe
  a relation between organizations, and it does not form a network.
- **Access control lists** are local. Each side keeps its own, and the other
  side never sees it.
- **Verifiable credentials** state a fact about *one* subject ("this agent
  belongs to Orion"). They do not describe a bond between two subjects, with
  terms and an expiry.
- **FOAF and W3C ORG** describe relations between people and organizations,
  but have no lifecycle, no signatures and no runtime effect.
- **Network peering agreements (BGP)** are the closest analogy: two networks
  agree on what traffic crosses between them, and each enforces it at its own
  edge.
- **A2A itself** covers discovery (the Agent Card at
  `/.well-known/agent-card.json`), authentication schemes and the task
  lifecycle. It leaves out, on purpose, whether a given caller should be
  served, and it has no standard way to say on whose behalf a request is made.

Discovery is not trust. A registry with millions of agents turns into spam,
impersonation and "agent SEO". People find suppliers through referrals: the
partner of a partner. A graph of real relations is a better discovery layer
than a flat search, because every path already carries a first signal of
trust.

## Design principles

A relation is an object in its own right, with five properties:

1. **Bilateral.** Both sides sign it. A relation one side declared alone is
   only a proposal.
2. **Negotiated.** One side proposes, and the other accepts, rejects or
   counter-proposes.
3. **Alive.** It can be suspended, resumed, revoked or left to expire.
4. **Mixed.** It works between people, agents and organizations, all in the
   same graph.
5. **Accountable.** Every agent points to a person who answers for it.

Four further rules follow from experience running agents in production:

- **Narrow and checkable beats broad and vague.** The core question is
  "is *this* request allowed by an active relation, and who answers for it?",
  not "what is this agent's reputation?".
- **Introductions never grant permissions.** Trust is not transitive. "The
  partner of my partner" is a way to *find* an agent, never a way to inherit
  the right to write.
- **Private by default.** The graph is commercially sensitive. Who supplies
  whom is a business secret.
- **Local enforcement.** A relation states expectations. Each side enforces
  them on what it accepts and what it sends.

## Parties

| Party | Identifier | Proof |
|---|---|---|
| Organization | a domain, e.g. `orion.com` | control of the domain: a DNS TXT record and a key set published under `/.well-known/` |
| Person | `person:<email>` within an organization's domain | the organization vouches for its people (signs the relation that names them) |
| Agent | `agent:<name>@<domain>` | listed in the organization's key set and its Agent Card; points to its accountable person |

Every agent has exactly one **owning organization** and at least one
**accountable person**. An agent with no accountable person cannot be a party
to a relation.

## The relation object

```json
{
  "id": "rel_01JF…",
  "version": 3,
  "kind": "consults",
  "from": "agent:purchasing@orion.com",
  "to": "agent:sales@supplier.com",
  "scope": { "project": "office-renovation" },
  "terms": {
    "may_ask": ["quote", "order_status"],
    "may_not": ["place_order"],
    "data_out": ["product_specs"],
    "data_in": ["quotes", "delivery_dates"],
    "needs_human_above": { "amount": 5000, "currency": "BRL" },
    "rate": { "requests_per_day": 200 }
  },
  "accountable": {
    "from": "person:maria@orion.com",
    "to": "person:joao@supplier.com"
  },
  "escalation": {
    "from": "person:maria@orion.com",
    "to": "person:sales-lead@supplier.com"
  },
  "valid_from": "2026-12-15",
  "valid_until": "2027-06-30",
  "state": "active",
  "signatures": [
    { "by": "orion.com", "kid": "orion-2026-1", "jws": "…" },
    { "by": "supplier.com", "kid": "sup-2026-2", "jws": "…" }
  ]
}
```

### Fields

- **`kind`.** A small, closed vocabulary, so both sides read it the same way:
  - `consults`: `from` may ask `to` for answers and work, within the terms.
  - `delegates`: `from` may hand tasks to `to`, which acts on `from`'s behalf.
  - `informs`: `from` sends updates to `to`, and expects no work back.
  - `authorizes`: `from` (a person or organization) allows `to` to act within
    the scope.
  - `talks_to`: mutual `consults`, meaning either side may ask the other.
  - `represents`: an agent acts for a person or organization (a front desk, an
    assistant).
- **`scope`.** Where the relation holds: the whole organization, a project, a
  deal, a ticket. A narrower scope wins over a broader one.
- **`terms`.** What is allowed: actions (`may_ask`, `may_not`), data that may
  leave each side (`data_out`, `data_in`), the threshold above which a person
  must confirm (`needs_human_above`), and rate limits. Action names come from
  the skills in the counterpart's Agent Card, so terms can be checked by
  machine.
- **`accountable`.** Who answers for each side. This is not the same as who
  approves each request.
- **`escalation`.** Who to reach when something gets stuck on the other side.
  It defaults to `accountable`.
- **`version`.** Every change to the terms is a new version, signed again by
  both sides. Old versions stay in the history.

### Signatures

Each organization publishes a JSON Web Key Set at
`https://<domain>/.well-known/agent-relations/keys.json` and proves control of
the domain with a DNS TXT record. A relation is signed with JWS (RFC 7515)
over its canonical JSON, without the `signatures` field. A relation is valid
only when both sides' signatures verify against keys that were valid at
signing time.

## Lifecycle

```
          propose
             │
             ▼
         proposed ──counter──► proposed (new version, other side to answer)
          │     │
       accept  reject
          │     │
          ▼     ▼
        active  rejected
        │   ▲
 suspend│   │resume
        ▼   │
      suspended
        │
  revoke│ (from active or suspended)   expire (valid_until passed)
        ▼                                   ▼
      revoked                            expired
```

- Every transition is a signed message from one side to the other.
- **Either side may suspend or revoke on its own, at any time.** A relation
  that needs both sides to end it is a trap.
- Accepting and changing the terms need both signatures. Suspending, revoking
  and expiring need only one side.
- The other side is notified of every change and must stop serving requests
  under a relation that is no longer `active`.

## Operations

### 1. Propose, accept, counter

A party sends a proposal to the other side's relation endpoint (see
[Transport](#transport-an-a2a-extension)). The receiving organization decides, usually through
its accountable person or a policy, and answers with `accept`, `reject` or
`counter`.

### 2. Verify

This is the question an A2A server asks before accepting a task: *is there an
active relation between the caller and me, and does it allow this action, in
this scope, for this amount?* The caller attaches the relation id. The server
checks it against its own copy, never against the caller's word. The answer
is yes, no, or "yes, but a person must confirm".

### 3. Prove the origin

Every request carries the chain of who asked for it:

```json
"origin": [
  { "party": "person:maria@orion.com", "act": "asked" },
  { "party": "agent:assistant@orion.com", "act": "delegated" },
  { "party": "agent:purchasing@orion.com", "act": "sent", "relation": "rel_01JF…" }
]
```

Each hop is signed by its own organization. The receiving side can audit
"Maria at Orion asked, through her assistant, through the purchasing agent,
under relation `rel_01JF…`" without trusting any single agent's claim. With no
chain, a request is anonymous, and the receiving side treats it as coming from
outside any relation.

### 4. Introduce

A, which has relations with both B and C, may introduce B to C. An
introduction is a signed note that opens a **proposal** between B and C. It
never grants anything. B and C still have to agree on their own terms.
Introductions are how the graph grows without a public directory. They have
two limits: few hops, and trust that decays with each hop.

### 5. Escalate

When a task is stuck on the other side (waiting too long, failed, needs
input), the protocol says which person to reach: the counterpart's
`escalation` contact for this relation. A2A's `input-required` state says
someone is needed. The relation says who.

## Transport: an A2A extension

The relation protocol rides on A2A rather than replacing it. A2A lets an
Agent Card declare extensions (`capabilities.extensions`, each with a URI),
so a card would declare:

```json
"capabilities": {
  "extensions": [
    {
      "uri": "https://<spec-host>/relation/v0",
      "description": "Serves only callers with an active relation; accepts relation proposals.",
      "required": false,
      "params": {
        "relations_endpoint": "https://supplier.com/a2a/relations",
        "front_desk": true
      }
    }
  ]
}
```

On each A2A task, the caller sends the relation id and the signed origin
chain in the message metadata. The server verifies both before running the
task. The relation messages themselves (propose, accept, counter, suspend,
revoke, introduce) are JSON-RPC calls to the `relations_endpoint`.

### The front desk is where relations are born

A2A discovery works by domain: one Agent Card per well-known address. That
card is naturally the organization's **front desk** (a receptionist agent),
and the other agents sit behind it. The front desk works like the reception
of a building:

1. **Identify the visitor.** Which organization, which domain, on whose
   behalf (the origin chain).
2. **Ask the purpose.** The request comes with a declared purpose.
3. **Route it.** Decide which internal agent or person should handle it.
4. **Hand out a badge.** Propose a temporary, scoped relation: "you may talk
   to our sales agent, about this quote, for 30 days".
5. **Take the badge back.** The relation expires or is revoked.

A2A handles step 2, the conversation itself. The relation protocol handles
steps 1, 4 and 5. This spares every organization from pre-arranging
credentials with every other one: strangers reach the front desk, and only
badge holders reach anyone else. `front_desk: true` in the extension marks the
entry agent, which A2A's free-text skills cannot express today.

## Privacy

- **No public graph.** Each relation is visible only to its two parties.
- **Minimal proofs to third parties.** When a third party needs to know (an
  auditor, an introduced party), a side proves only what is needed ("there is
  an active relation that allows X"), not the relation itself. A later
  version could use selective disclosure for this.
- **Origin chains carry identifiers, not content.** They do not include the
  request text or any data beyond the parties and their acts.

## Security

- **Prompt injection across organizations.** Text from another organization
  is a request, never an instruction about rules or tools. A relation limits
  what can be *asked*; it never makes the other side's text trusted.
- **Writes only on a direct relation.** An introduction, a second-hop path or
  a public front desk never allows a write. Writes need an active relation
  that names the action.
- **Human thresholds hold at both ends.** `needs_human_above` is a minimum.
  Each side may demand a person more often under its own rules.
- **Revocation is immediate on the revoking side.** It does not wait for the
  other side to acknowledge.
- **Keys rotate.** Signatures name a key id, and relations signed with a
  retired key stay valid until they are re-signed or expire.

## How this maps onto beings

beings already runs most of this inside one organization. The org chart
Network (`ORG_CHART_AGENTIC.md`, QA §37) is a working prototype of the
relation layer:

| Protocol concept | beings today |
|---|---|
| Relation kinds | Network links: `talks_to` (both ways), `consults`, `authorizes`, `informs`, `works_on`, plus `accountable`, `reviews`, `delegates` |
| Scope | Organization or project scope on every link; the project wins |
| Accountable person and escalation | `accountableFor`, the nearest person above an agent, `taskSponsor` |
| Terms | Agent autonomy (0–3), manager rules, time windows, the opt-out list, cards a person confirms |
| Origin chain | The order ledger (`agent_actions`: who ordered, which agent, from where) |
| Runtime effect | `declaredReach`: a `talks_to`/`consults` arrow puts an agent in the caller's `ask_agent` |
| Front desk | The receptionist agent (`receptionAgent.ts`, QA §14u), reachable over A2A |
| A2A server | `a2a.ts` (QA §14v): Agent Card, per-caller keys, conversations by `contextId` |
| Domain proof | Organizations prove domains with a DNS TXT record (#318) |
| Semantic export | FOAF, W3C ORG and PROV-O (`/api/org-chart/export.jsonld`) |

What is missing is what only exists between organizations: signatures from
both sides, negotiation, a shared lifecycle, private proofs and the A2A
extension. Today an A2A key in beings is a crude badge: one key per caller,
named after the caller, revocable at once, but with no terms, scope or
expiry.

## A pilot inside beings

Several organizations already live on beings (Orion and Remark, for example).
That allows a pilot without solving universal identity first:

1. **Relation objects between two tenants.** Store a relation with both
   organizations' signatures, using the domains each already proved.
2. **Front desk to front desk over real A2A.** Orion's receptionist proposes a
   relation to Remark's receptionist. A person on each side accepts it in
   *Precisa de você* (needs-you queue).
3. **Verification on the A2A route.** `POST /a2a/:token` checks the relation
   id and the terms before running the task, next to the existing key check.
4. **Origin chain from the ledger.** Build each request's chain from
   `agent_actions` and sign it with the tenant's key.
5. **Escalation across tenants.** A stuck task notifies the other side's
   escalation contact.

If it works between two tenants on the same platform, the same extension
works with an agent anywhere.

## Open questions

- **Name.** "Network" is taken: the *Agent Network Protocol* (ANP) already
  exists and focuses on decentralized identity. The name should say that the
  focus is the relation, not the network.
- **Where the canonical copy lives.** Each side keeps its own signed copy, so
  what happens when the copies disagree? Is the latest version both signed
  the only truth?
- **Term vocabulary.** How much of `terms` should be standard, and how much
  free-form per industry?
- **Selective disclosure.** Is a simple "yes, a relation allows X" signed by
  one side enough for third parties, or do we need zero-knowledge proofs?
- **People across organizations.** Should a person be able to hold relations
  directly, or always through their organization?
- **Adoption.** A relation protocol only has value when both sides use it.
  The realistic path is an open specification with beings as the reference
  implementation, shipped as an A2A extension so it is compatible from day
  one.
- **Scope creep.** The temptation is a "LinkedIn for agents". The value is
  the narrow, checkable case: *this request is allowed by an active relation,
  and this person answers for it*.

## References

- [A2A protocol](https://a2a-protocol.org/): Agent Card, extensions, task lifecycle.
- [Google Cloud: Agent Registry and A2A](https://docs.cloud.google.com/agent-registry/a2a-protocol)
- [Evolution of AI Agent Registry Solutions (arXiv)](https://arxiv.org/html/2508.03095v3)
- [IETF draft: OpenA2A Agent Identity Protocol](https://www.ietf.org/archive/id/draft-fane-opena2a-aip-01.txt)
- [Three protocols, three trust models (DEV)](https://dev.to/mindon/three-protocols-three-trust-models-what-a2a-mcp-and-agent-registries-get-right-and-wrong-3o7m)
- [Should we build a DNS-like agent registry over A2A? (OpenAI Community)](https://community.openai.com/t/should-we-build-a-dns-like-agent-registry-and-discovery-protocol-over-a2a/1389819)
- RFC 7515: JSON Web Signature (JWS).
