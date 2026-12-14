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
