# Governance

Entente is young. Until more organizations implement it, a small group of
maintainers decides, in the open, and writes down why.

## Maintainers

The maintainers are the owners of the
[beings-so](https://github.com/beings-so) GitHub organization. They review
pull requests, decide on Entente Enhancement Proposals, and cut versions.

## Entente Enhancement Proposals (EEPs)

An EEP proposes a change to what an implementation must do. It lives in
[`eeps/`](eeps/README.md) and moves through these states:

| State | Meaning |
|---|---|
| `draft` | Open for discussion in its pull request. |
| `accepted` | The maintainers agreed. It can be built. |
| `final` | The specification, the schema, both SDKs and the conformance suite carry it, and a hub (the [reference hub](reference/README.md) at least) implements it. |
| `rejected` or `withdrawn` | Closed, with the reason recorded in the EEP. |

A maintainer accepts or rejects an EEP after at least one week of discussion,
in a comment that gives the reasons. An EEP that changes a MUST also needs a
hub that implements it before it becomes `final`.

## Versions

The specification and the schema are versioned by date (`2027-01-15`). Work
happens in `draft`; a maintainer cuts a dated version when a set of `final`
EEPs is ready. [Chapter 10 of the specification](spec/draft/10-versioning.md)
says how clients and hubs agree on a version.

## Changes to this document

Through a pull request that the maintainers approve.
