# 12. Extending Entente

Entente keeps a small core closed, so that every receiver can enforce it: the
relation kinds, the purposes and the standard data classes. What an industry
or a company needs beyond that goes at the edges, under a name it owns. This
document defines those names and how they are used.

One rule runs through all of it: **an extension never allows more than the
core.** A party that does not know an extension enforces the core without
it, and what it does not know grants nothing.

| Need | Extension point | Section |
|---|---|---|
| Our own data classes, terms and skills | Extension names | [12.1](#121-extension-names) |
| Say what those names mean, so others can use them too | Vocabularies | [12.2](#122-vocabularies) |
| Our own kinds of relation: supplier, mentoring, external auditor | Relation profiles | [12.3](#123-relation-profiles) |
| Implement only the parts of Entente we need | Modules | [12.4](#124-modules) |
| A new kind, purpose or rule for everyone | An Entente Enhancement Proposal | [EEPs](../../eeps/README.md) |

## 12.1 Extension names

Everything outside the standard vocabularies is named under a domain:

```
<domain>/<name>
```

- `<domain>` is a DNS name the author controls, in lowercase: `acme.com`,
  `commerce.example`. Whoever controls the domain decides what its names
  mean. Minting a name needs no registry and nobody's permission.
- `<name>` is lowercase letters, digits, `_`, `-` and `.`, starts with a
  letter or a digit, and is at most 64 characters long.

| What | Where it appears | Example |
|---|---|---|
| Data class | `data_out`, `data_in`, the envelope's `data_classes` | `acme.com/sku` |
| Term | The keys of `terms.ext` | `acme.com/retail` |
| Shared skill | An agent's `skills`, `may_ask`, `may_not`, `needs_human.for`, the envelope's `purpose` | `commerce.example/quote` |
| Relation profile | A relation's `profile` ([12.3](#123-relation-profiles)) | `commerce.example/supplier-quotes` |

- Names compare as exact strings. A standard name never contains `/`, so the
  two never collide.
- A skill id without a `/` stays what it was: local to the agent that
  declares it ([01](01-identity.md#16-the-agent-profile)). A skill id with a
  domain is shared: every agent that declares it gives it the same meaning.
- What a party does not know grants nothing. An unknown data class is
  allowed only where the terms name it exactly
  ([04](04-messages.md#43-verify-should-i-serve-this), step 8). An unknown
  term makes the relation allow nothing that depends on it
  ([02](02-relations.md#23-terms)). An unknown skill counts as a write
  ([02](02-relations.md#211-purposes)).

### Deprecated: `x-` names

The drafts before this one named extensions `x-<namespace>.<name>`
(`x-retail.sku`). Nothing stopped two parties from choosing the same
namespace for different things, the problem that led the IETF to retire
`X-` prefixes in application protocols (RFC 6648).

`x-` names are deprecated. Implementations MUST still accept them where they
accepted them before, and SHOULD NOT mint new ones. They keep working for at
least two dated versions and six months
([10](10-versioning.md#104-compatibility)).

## 12.2 Vocabularies

The owner of a domain says what its names mean in a **vocabulary**, at:

```
https://<domain>/.well-known/entente/vocabulary.json
```

```json
{
  "namespace": "commerce.example",
  "updated": "2026-12-14T00:00:00Z",
  "data_classes": [
    { "name": "commerce.example/product_specs", "description": "Product sheets: sizes, materials, certifications." }
  ],
  "terms": [
    { "name": "commerce.example/incoterms", "description": "The Incoterms 2020 rule that applies, as { \"rule\": \"FOB\" }." }
  ],
  "skills": [
    { "id": "commerce.example/quote", "purpose": "propose", "writes": false, "description": "Prices and terms for a list of products. Binds nobody until an order." },
    { "id": "commerce.example/order_status", "purpose": "ask", "writes": false, "description": "Where an order is." }
  ]
}
```

| Field | Meaning |
|---|---|
| `namespace` | The domain the vocabulary is served from. A vocabulary whose `namespace` is not that domain is ignored. |
| `updated` | When it last changed. |
| `data_classes`, `terms` | The names it defines, each with a description. |
| `skills` | Shared skills: an `id` under the namespace, the `purpose` it falls under ([02](02-relations.md#211-purposes)), whether it `writes`, and a description. |
| `profiles` | Relation profiles: a `name` under the namespace, the `kind` it is built on, a description, and the `terms` a relation of that profile usually has ([12.3](#123-relation-profiles)). |

**Shared skills.** This is how an industry agrees on what its agents can be
asked. Two suppliers that both declare `commerce.example/quote` can be
consulted by one relation that names it, and a buyer's agent knows what it
gets from either.

- An agent that declares a shared skill MUST give it the `purpose` its
  vocabulary gives it, and MUST mark it `writes: true` when the vocabulary
  does. It MAY mark a skill `writes: true` that the vocabulary does not:
  stricter is allowed, looser is not.
- A hub MAY check an agent's shared skills against their vocabularies when
  the agent's profile is set, and refuse the ones that do not match.
- A name, once published, keeps its meaning: a skill keeps its purpose and
  its `writes`. A new meaning takes a new name. A domain MAY stop listing a
  name; agents that use it keep the last meaning it had.

**A vocabulary describes; it never grants.** What a receiver enforces comes
from the relation's kind and terms and from its own agent profile. A
vocabulary that cannot be fetched, or that says something else, changes
nothing a party enforces.

**Fetching.** A party MAY fetch a vocabulary to show its descriptions or to
check an agent's profile. It fetches over HTTPS, from the domain itself, without
following a redirect to another host, and refuses addresses that are not
public, as for webhooks ([03](03-connections.md#wake-webhooks)). It MAY keep
a copy for up to a day. Descriptions are text written by someone else, and
are shown as data, never followed
([08](08-security-privacy.md#82-prompt-injection-across-parties)).

**Vocabularies an industry shares.** Companies that want one vocabulary
publish it under a domain they hold together, such as
`retail-agents.example`. Where people find these vocabularies is still open
([09](09-open-questions.md#term-vocabulary)).

## 12.3 Relation profiles

The kinds are few on purpose: a receiver must know how to enforce each one.
The names companies give their relations are many: supplier, mentoring,
external auditor. A **relation profile** gives one of the twelve kinds, with
the terms it usually has, a name of the company's or the industry's own.

```json
{
  "id": "rel_01JH4K…",
  "version": 1,
  "kind": "consults",
  "profile": "commerce.example/supplier-quotes",
  "from": "agent:purchasing@orion.com",
  "to": "agent:sales@supplier.com",
  "terms": {
    "may_ask": ["ask", "commerce.example/quote", "commerce.example/order_status"],
    "data_in": ["text", "financial"]
  },
  "valid_until": "2027-06-30T23:59:59Z",
  "state": "active"
}
```

Its vocabulary defines it next to its other names
([12.2](#122-vocabularies)):

```json
{
  "namespace": "commerce.example",
  "profiles": [
    {
      "name": "commerce.example/supplier-quotes",
      "kind": "consults",
      "description": "A buyer asks a supplier for quotes and where its orders are.",
      "terms": {
        "may_ask": ["ask", "commerce.example/quote", "commerce.example/order_status"],
        "data_in": ["text", "financial"]
      }
    }
  ]
}
```

- **The field.** `profile` is an extension name, optional on a relation of
  any kind. It is signed with the rest of the relation, so changing it makes
  a new version ([02](02-relations.md#25-signatures)).
- **The kind decides; the profile names.** A relation allows what its kind
  and its terms allow, with or without a profile. A party that does not know
  the profile reads the relation as its kind. Nothing a profile says, in the
  relation or in its vocabulary, widens what a relation allows.
- **One kind per profile.** A relation's kind MUST be the kind its profile
  has in its vocabulary. A party that has the vocabulary refuses a proposal
  that breaks this, with `ProposalRefused`.
- **Terms are a starting point.** A profile's terms are what a relation of
  that profile usually allows. A hub MAY fill a proposal from them, as from a
  template ([02](02-relations.md#29-templates-non-normative)). The relation's
  own terms are what holds, narrower or wider; a hub SHOULD point out where
  they go beyond the profile's.
- **The name never travels alone.** A hub shows a profile's name with the
  kind and the terms beside it, so a familiar name cannot hide what a
  relation allows.
- **Intake.** An intake rule MAY match on `profile`
  ([07](07-discovery.md#77-intake-policies)). The name is one more condition,
  never the only one.
- **Kinds stay closed.** A profile cannot add a kind. A relation that must be
  enforced differently from every kind takes an EEP. A relation that only
  documents something, and allows nothing, is a `custom` relation with a
  profile.

## 12.4 Modules

Not every implementation needs all twelve kinds. A hub for personal
assistants has no use for `audits`; a procurement network has no rooms. A
**module** is a part of Entente that an implementation supports as a whole
and says it does, so that others know what to expect from it and the
conformance suite knows what to test.

| Module | What it brings | Kinds |
|---|---|---|
| `core` | Relations, messages and the mailbox | `consults`, `talks_to`, `informs` |
| `decisions` | Decisions, and requests that cite an approval ([04](04-messages.md#411-decisions)) | `authorizes`, `reviews` |
| `delegation` | Acting on someone's behalf, and the `delegated` hop | `delegates` |
| `representation` | Speaking for a person or an organization | `represents` |
| `groups` | Organizations and teams as parties ([02](02-relations.md#210-relations-with-groups)) | `member_of` a group |
| `rooms` | Rooms and `create_room` ([03](03-connections.md#35-room)) | `member_of` a room |
| `commerce` | Offers and commitments ([04](04-messages.md#47-commitments)) | `transacts` |
| `handoff` | Moving a live conversation ([03](03-connections.md#37-handoff)) | `hands_off` |
| `audit` | Reading the ledger of a scope ([08](08-security-privacy.md#86-the-ledger)) | `audits` |
| `custom` | Relations that document something and allow nothing | `custom` |
| `profiles` | Keeping, showing and matching relation profiles ([12.3](#123-relation-profiles)) | — |

- **Declaring.** A hub declares the modules it supports in `whoami`
  ([06](06-mcp-binding.md#whoami)) and in its configuration document
  ([07](07-discovery.md#75-resolving-a-party)). An A2A agent declares them in
  its extension's `params.modules` ([05](05-a2a-binding.md#51-declaring-the-extension)).
  `core` is always one of them. A module is declared only when all of it is
  supported.
- **A kind outside them.** A party that receives a proposal of a kind none
  of its modules brings refuses it with `KindUnsupported` (-32077), and
  names the modules it supports. Unlike `ActionNotAllowed`, this says
  nothing about the relation: this party does not implement the kind, and
  the sender may reach the other side another way.
- **Agents.** An agent's `accepts` ([01](01-identity.md#16-the-agent-profile))
  lists only kinds that its hub's modules bring.
- **No declaration.** A party that declares no modules, such as a hub on an
  earlier version, is known to support `core` only. Others MAY still propose
  other kinds to it and learn from the answer.
- **Conformance.** An implementation conforms for the modules it declares:
  it satisfies every MUST of `core` and of each module it declares. The
  conformance suite runs the checks of the declared modules and skips the
  others.
- **New modules** come by EEP, like new kinds
  ([10](10-versioning.md#104-compatibility)). A party ignores a module name
  it does not know.
