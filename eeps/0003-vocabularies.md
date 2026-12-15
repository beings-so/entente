# EEP-0003: Vocabularies and shared skills

| | |
|---|---|
| State | draft |
| Author | Lucas Democh |
| Created | 2026-12-14 |
| Discussion | The pull request that adds this file |
| Version | Not yet known |

## Problem

[EEP-0002](0002-extension-names.md) gives every extension name an owner, the
domain in it. It does not say where the owner explains what a name means.
`commerce.example/product_specs` is unique, but a person setting up a
relation, or a hub showing one, has nothing to read about it.

Skills need more than an explanation. Every agent names its own skills, so
two suppliers that both offer quotes call them `quote` and `get_price`, and
mean different things by them: one is read-only, the other places a hold on
stock. A buyer cannot write one relation, or one routine, that works with
both. An industry has no way to agree on what its agents can be asked.

## Proposal

### 1. The vocabulary ([12](../spec/draft/12-extensions.md), new section 12.2)

A domain publishes `https://<domain>/.well-known/entente/vocabulary.json`:
its data classes and terms with descriptions, and its shared skills, each
with the purpose it falls under and whether it writes.

- A vocabulary describes and never grants. Receivers enforce their own
  profile and the relation's terms, whatever a vocabulary says.
- A published name keeps its meaning. A new meaning takes a new name.
- Fetching follows the webhook rules: HTTPS, the domain itself, no redirect
  to another host, no address that is not public. Descriptions are data.

### 2. Shared skills ([01 1.6](../spec/draft/01-identity.md#16-the-agent-profile), [02 2.11](../spec/draft/02-relations.md#211-purposes), [05 5.1](../spec/draft/05-a2a-binding.md#51-declaring-the-extension))

A skill id under a domain is a shared skill. An agent that declares one MUST
give it the purpose its vocabulary gives it, and MUST mark it `writes: true`
when the vocabulary does. It MAY be stricter. A hub MAY refuse a profile
whose shared skills do not match.

### Schema and SDKs

- `Vocabulary`, `VocabularySkill`, `VocabularyName`, with examples.
- `sharedSkillProblem` (TypeScript) and `shared_skill_problem` (Python),
  with shared cases.

## Example

Two suppliers declare the same skill:

```json
{ "skills": [{ "id": "commerce.example/quote", "purpose": "propose", "writes": false, "description": "Quotes for office furniture." }] }
```

One relation from the buyer names it, and works with either:

```json
{ "kind": "consults", "terms": { "may_ask": ["ask", "commerce.example/quote"] } }
```

## Compatibility

An addition. Local skill ids are unchanged. A hub that does not know
vocabularies treats a shared skill like any skill of the receiver's profile.

## Security and privacy

A vocabulary could describe a write as harmless. It cannot make it so:
purposes and `writes` come from the receiver's own profile, an agent may not
mark a shared skill looser than its vocabulary, and an unknown skill counts
as a write ([08 8.1](../spec/draft/08-security-privacy.md#81-threats-and-mitigations)).
Fetching a vocabulary tells the domain that someone looked; hubs MAY keep a
copy for a day so it learns little.

## Alternatives

- **A central skill catalog in the protocol.** Every industry would wait on
  Entente's maintainers. Domains let them move on their own.
- **Skill meaning in each Agent Card only.** That is what exists today, and
  it is why two suppliers cannot be asked the same thing.

## Implementation

No hub serves agent profiles with skills yet: `update_profile` is not
implemented in the reference hub. The SDK functions and their cases are ready for the
hub that does.
