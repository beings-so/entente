# Contributing

Thank you for helping with Entente and Atrium. This repository holds two
things that change at different speeds:

- **The protocol** ([`protocol/`](protocol/README.md)): the specification, the
  schema, the SDKs and the conformance suite. Other people build on it, so a
  change here goes through a proposal.
- **Atrium** ([`beings/`](beings/README.md)): the reference hub. Ordinary
  issues and pull requests.

## Before you start

You need Node 22, pnpm 11 and [uv](https://docs.astral.sh/uv/) (for the
Python SDK).

```bash
pnpm install
pnpm check
```

`pnpm check` runs everything CI runs: the link check, the schema and the two
SDKs' generated copies of it, the typecheck, the TypeScript tests (the SDK,
Atrium, and the conformance suite against Atrium) and the Python SDK's tests.
It must pass before a pull request is merged.

## Changing the protocol

1. **Small fixes** (a typo, a broken link, a clearer sentence that changes no
   rule): open a pull request.
2. **Anything that changes what an implementation must do** (a new tool, a new
   field, a new error, a changed MUST): write an Entente Enhancement Proposal
   (EEP) first. Copy [`protocol/eeps/0000-template.md`](protocol/eeps/0000-template.md),
   open a pull request with it, and discuss it there. [GOVERNANCE.md](GOVERNANCE.md)
   says who decides.
3. Once an EEP is accepted, change the specification in
   `protocol/spec/draft/`, the schema in `protocol/schema/draft/schema.ts`
   (then run `pnpm schema:generate && pnpm sdk:generate`), the rules and
   their cases in `protocol/sdk/cases/rules.json` if a rule changed, both
   SDKs, and the conformance suite, in
   one pull request. Add a line to [`protocol/CHANGELOG.md`](protocol/CHANGELOG.md).

Dated versions (`protocol/spec/2027-01-15/`, for example) are frozen. Only
`draft` changes.

## Writing style

- Documentation is in English, in plain, short sentences.
- The specification uses MUST, SHOULD and MAY as in RFC 2119, and only for
  rules an implementation can be tested against.
- Examples use `.example` hosts (RFC 2606), never real people or companies.

## Commits

Small commits, one coherent change each, with a message that says what changed
and why.
