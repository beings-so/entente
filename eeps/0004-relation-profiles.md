# EEP-0004: Relation profiles

| | |
|---|---|
| State | draft |
| Author | Lucas Democh |
| Created | 2026-12-14 |
| Discussion | The pull request that adds this file |
| Version | Not yet known |

## Problem

A company that adopts Entente has its own words for its relations:
supplier, mentoring, external auditor, on-call partner. Entente has twelve
kinds, closed on purpose, because a receiver must know how to enforce each
one. Today a company has two ways to say "this is a supplier relation", and
neither works:

- `custom` with a `label` names it, but grants nothing, so the relation
  cannot carry the work it names.
- A template ([02 2.9](../spec/draft/02-relations.md#29-templates-non-normative))
  fills the terms, but is non-normative and leaves no trace: once made, the
  relation is a plain `consults`, and nobody can tell it apart from any
  other.

So people see "consults" where they think "supplier", an intake policy
cannot accept supplier proposals as such, and reports cannot group them.
The temptation is to ask for a new kind, which every receiver would then
have to learn before it could enforce it.

## Proposal

### 1. The `profile` field ([02 2.1](../spec/draft/02-relations.md#21-the-relation-object), [12](../spec/draft/12-extensions.md), new section 12.3)

A relation of any kind MAY carry `profile`, an extension name
([EEP-0002](0002-extension-names.md)). It is signed with the rest.

- The kind decides; the profile names. Nothing a profile says widens what
  a relation allows. A party that does not know it reads the kind.
- A relation's kind MUST be the kind its profile has in its vocabulary
  ([EEP-0003](0003-vocabularies.md)). A party that has the vocabulary
  refuses a proposal that breaks this, with `ProposalRefused`.
- A profile's terms are a starting point. The relation's own terms hold.
- A hub shows the name with the kind and the terms beside it.

### 2. Profiles in vocabularies ([12 12.2](../spec/draft/12-extensions.md#122-vocabularies))

A vocabulary lists `profiles`: a name, the kind, a description, the usual
terms.

### 3. Intake rules ([07 7.7](../spec/draft/07-discovery.md#77-intake-policies))

A rule MAY match on `profile`. A rule that names `profile` and accepts MUST
also name `kind` and `purposes_within`.

### 4. The MCP binding ([06](../spec/draft/06-mcp-binding.md#propose_relation))

`propose_relation` takes `profile`; `list_relations` and proposal items
return it.

### Schema and SDKs

- `profile` on `Relation`, `RelationView`, `ProposalItem` and
  `ProposeRelationInput`; `VocabularyProfile` and `Vocabulary.profiles`.
- `profileProblem` (TypeScript) and `profile_problem` (Python), with shared
  cases.

## Example

```json
{
  "kind": "consults",
  "profile": "commerce.example/supplier-quotes",
  "from": "agent:purchasing@buyer.com",
  "to": "agent:sales@supplier.com",
  "terms": { "may_ask": ["ask", "commerce.example/quote"] }
}
```

A party that knows the profile shows "Supplier quotes (consults: ask,
quote)". One that does not shows "consults: ask, quote". Both enforce the
same thing.

## Compatibility

An addition: an optional field that older parties ignore
([10.4](../spec/draft/10-versioning.md#104-compatibility)). A hub that does
not keep profiles drops the name and keeps the relation, which still holds
as its kind, and does not declare the `profiles` module
([EEP-0005](0005-modules.md)).

## Security and privacy

A familiar name could make a broad relation look harmless: "Supplier
quotes" on a relation that also allows `send`. Three rules limit that: the
name never travels alone, a hub points out terms beyond the profile's, and
an intake rule cannot accept on the name alone. A profile reveals what kind
of business two parties do together only to the parties and their hubs,
like the rest of the relation
([08 8.7](../spec/draft/08-security-privacy.md#87-privacy)).

## Alternatives

- **Custom kinds with their own runtime meaning.** A receiver cannot
  enforce a kind it does not know, and enforcement by the receiver is the
  point of Entente. A kind for everyone still comes by EEP.
- **Making templates normative.** A template fills terms once and is gone;
  the relation does not remember it. A profile is the template's name kept
  on the relation.
- **Using `custom` with a label next to the real relation.** Two relations
  to keep in step, and the label still grants nothing.

## Implementation

Not in the reference hub yet. The schema, the SDK function and its cases are ready for
the hub that does.
