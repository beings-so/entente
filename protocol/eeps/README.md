# Entente Enhancement Proposals

An Entente Enhancement Proposal (EEP) proposes a change to what an
implementation of Entente must do: a new tool, field, kind, purpose or error,
or a changed rule. Fixes that change no rule do not need one.

## How to write one

1. Copy [`0000-template.md`](0000-template.md) to `NNNN-short-title.md`, with
   the next free number.
2. Fill it in. Say what problem it solves before what it changes, and what an
   existing implementation must do differently.
3. Open a pull request with only the EEP. Discussion happens there.
4. A maintainer accepts or rejects it ([GOVERNANCE](../../GOVERNANCE.md#entente-enhancement-proposals-eeps)).
5. Once accepted, a second pull request changes the specification, the schema,
   both SDKs and the conformance suite, and sets the EEP to `final`.

## Index

| EEP | Title | State |
|---|---|---|
| [0001](0001-organization-directory.md) | Organization directory: a profile and a visibility for organizations, and `find_orgs` and `get_org` | draft |
| [0002](0002-extension-names.md) | Extension names under a domain, for data classes, terms and shared skills; `x-` names deprecated | draft |
| [0003](0003-vocabularies.md) | Vocabularies: what a domain's names mean, and shared skills that every agent gives the same purpose | draft |
| [0004](0004-relation-profiles.md) | Relation profiles: a company's own name for a kind of relation, which never allows more than the kind | draft |
| [0005](0005-modules.md) | Modules: the parts of Entente an implementation declares, conformance for them, and `KindUnsupported` | draft |

The changes made before this process are in the [CHANGELOG](../CHANGELOG.md).
