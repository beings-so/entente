# EEP-0002: Extension names under a domain

| | |
|---|---|
| State | draft |
| Author | Lucas Democh |
| Created | 2026-12-14 |
| Discussion | The pull request that adds this file |
| Version | Not yet known |

## Problem

Entente lets an industry add its own data classes and terms under a
namespace: `x-retail.sku`, `{"x-retail": {…}}`. Nothing says who owns a
namespace. Two retailers can both use `x-retail.sku`, one for a stock code
and one for a supplier's catalog number, and a filter written for one quietly
lets the other's data through. Their agents cannot tell the two apart.

This is the problem that led the IETF to retire `X-` prefixes in application
protocols (RFC 6648): a prefix marks a name as unofficial, but it does not
make it unique. Skills have the same gap. An agent's skill ids are local, so
two suppliers that both offer `quote` mean whatever each one says, and a
buyer's agent cannot write one relation that works with both.

## Proposal

### 1. Extension names ([12](../spec/draft/12-extensions.md), new section 12.1)

Everything outside the standard vocabularies is named `<domain>/<name>`. The
domain's owner decides what its names mean, the way a domain's owner decides
its e-mail addresses. No registry is needed to mint a name.

Extension names are used for:

- data classes, in `data_out`, `data_in` and the envelope's `data_classes`;
- the keys of `terms.ext`;
- shared skills: a skill id with a domain means the same for every agent
  that declares it. A skill id without a `/` stays local to its agent.

Unknown names grant nothing, as before.

### 2. `x-` names are deprecated

Implementations MUST still accept `x-` names where they accepted them, and
SHOULD NOT mint new ones. They keep working for two dated versions and six
months ([10.4](../spec/draft/10-versioning.md#104-compatibility)).

### Schema and SDKs

- `ExtensionName`, with its pattern. `NamespacedDataClass` accepts both
  forms.
- `isExtensionName` (TypeScript) and `is_extension_name` (Python), with
  shared cases in `sdk/cases/rules.json`.

## Example

Before:

```json
{ "data_out": ["text", "x-commerce.product_specs"], "ext": { "x-retail": { "incoterm": "FOB" } } }
```

After:

```json
{ "data_out": ["text", "commerce.example/product_specs"], "ext": { "commerce.example/incoterms": { "rule": "FOB" } } }
```

## Compatibility

An addition: every name that was valid stays valid. A hub that validates
data classes with the old pattern refuses the new names until it updates;
the SDKs do it for hubs that use them.

## Security and privacy

A party cannot use a name to gain anything: names compare as exact strings,
and an unknown one grants nothing. Anyone can write a name under a domain
they do not own. That does not let them change what the name means to
others; it only makes their own claim wrong, as a mislabeled data class is
today ([02 2.3](../spec/draft/02-relations.md#data-classes): the declaration
is a statement the sender answers for).

## Alternatives

- **A central registry for every name.** Slow to add to, and a gate an open
  protocol does not need. A registry can still list the vocabularies of an
  industry ([09](../spec/draft/09-open-questions.md#term-vocabulary)).
- **Reverse DNS (`com.acme.sku`).** Unique too, but reads backwards and
  collides visually with the standard dotted classes (`calendar.free_busy`).
  The `/` keeps the two apart at a glance.
- **URIs.** Unique, but long in every list of terms people read.

## Implementation

The SDKs accept the names, so the reference hub does too. The shared rule cases test
the pattern in both SDKs.
