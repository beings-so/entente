# Governance

Entente is young. Until more organizations implement it, a small group of
maintainers decides, in the open, and writes down why.

## Maintainers

| Name | GitHub | Affiliation |
|---|---|---|
| Lucas Democh | [@Empreiteiro](https://github.com/Empreiteiro) | Orion Technologies |

Maintainers review and merge pull requests, decide on Entente Enhancement
Proposals, and cut versions. Only the people in this table do.

### Becoming a maintainer

Anyone can become a maintainer, whoever they work for. The project wants
maintainers from other organizations, above all from those that implement the
protocol.

A candidate has:

- contributed for at least three months, with several merged pull requests of
  substance. Specification text, conformance checks, SDK work, documentation
  and reviews all count;
- taken part in the discussion of at least one Entente Enhancement Proposal;
- followed the [code of conduct](CODE_OF_CONDUCT.md).

A maintainer nominates the candidate, or candidates nominate themselves:

1. Open a pull request that adds the person to the table above, with their
   affiliation and links to their work.
2. It stays open for at least one week, for anyone to comment.
3. The maintainers decide, and write the reasons in the pull request. A
   refusal says what is missing. The person may ask again at any time.
4. Once it is merged, the person gets write access to the repository.

### Leaving

A maintainer may step down at any time. One who has not been active for six
months is asked, and moves out of the table if they do not come back; they
may return without a new nomination. The other maintainers may remove one who
breaks the code of conduct or misuses their access.

A maintainer who changes employer updates their affiliation.

## Decisions

Maintainers look for agreement first. When they do not reach it, they vote:
each has one vote, and more than half of them must agree. Once
maintainers come from more than one organization, the majority must include
maintainers of at least two, so that no organization decides alone.

A pull request needs passing checks and the approval of a maintainer other
than its author. While there is only one maintainer, that person may merge
their own.

## Entente Enhancement Proposals (EEPs)

An EEP proposes a change to what an implementation must do. It lives in
[`eeps/`](eeps/README.md) and moves through these states:

| State | Meaning |
|---|---|
| `draft` | Open for discussion in its pull request. |
| `accepted` | The maintainers agreed. It can be built. |
| `final` | The specification, the schema, both SDKs and the conformance suite carry it, and a hub (the [reference hub](reference/README.md) at least) implements it. |
| `rejected` or `withdrawn` | Closed, with the reason recorded in the EEP. |

The maintainers accept or reject an EEP after at least one week of discussion,
in a comment that gives the reasons. An EEP that changes a MUST also needs a
hub that implements it before it becomes `final`.

## Versions

The specification and the schema are versioned by date (`2027-01-15`). Work
happens in `draft`; a maintainer cuts a dated version when a set of `final`
EEPs is ready. [Chapter 10 of the specification](spec/draft/10-versioning.md)
says how clients and hubs agree on a version.

## Changes to this document

Through a pull request that stays open for at least one week and that the
maintainers approve.
