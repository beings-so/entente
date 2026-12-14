# 11. Extending Entente

Entente keeps a small core closed, so that every receiver can enforce it: the
relation kinds, the purposes and the standard data classes. What an industry
or a company needs beyond that goes at the edges, under a name it owns. This
document defines those names and how they are used.

One rule runs through all of it: **an extension never allows more than the
core.** A party that does not know an extension enforces the core without
it, and what it does not know grants nothing.

| Need | Extension point | Section |
|---|---|---|
| Our own data classes, terms and skills | Extension names | [11.1](#111-extension-names) |
| Say what those names mean, so others can use them too | Vocabularies | [11.2](#112-vocabularies) |
| A new kind, purpose or rule for everyone | An Entente Enhancement Proposal | [EEPs](../../eeps/README.md) |

## 11.1 Extension names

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

## 11.2 Vocabularies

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
