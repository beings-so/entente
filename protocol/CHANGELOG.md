# Changelog

Changes to the Entente specification and schema, newest first. Dated
versions are frozen; `draft` collects what the next one will hold.

## draft

### Repository and process

- The protocol lives in `protocol/`: specification by version
  (`spec/draft/`), Entente Enhancement Proposals (`eeps/`), this changelog.
- Versions are named by date; `draft` is work in progress
  ([10](spec/draft/10-versioning.md)). `whoami` reports `entente` and
  `entente_versions`; the envelope's `v` and the A2A extension URI carry the
  version. New error `VersionUnsupported` (-32076).

### Since v0.1 (proven in Atrium)

- **Relation kinds** that change what agents do at runtime: `delegates`,
  `informs`, `reviews` and `authorizes`, next to `consults`, `talks_to` and
  `member_of` ([02, 2.2](spec/draft/02-relations.md#22-kinds)).
- **Purposes.** Every task names one of eleven purposes; a relation's
  `may_ask` lists the ones each side may ask, and writes the relation does not
  allow wait for the receiving owner, who may allow them once or always
  ([02, 2.11](spec/draft/02-relations.md#211-purposes) and
  [2.12](spec/draft/02-relations.md#212-asking-once)).
- **Decisions.** `authorize` and `review` tasks are answered with a decision
  (`approved`, `denied`, `changes_requested`) that closes the task
  ([04, 4.11](spec/draft/04-messages.md#411-decisions)).
- **Origin.** A request can cite the approval (`authorization`) or the
  delegated task (`delegated_task`) behind it; the hub checks it and records
  it in the origin chain ([04, 4.2](spec/draft/04-messages.md#42-the-origin-chain)).
- **Updates.** `notify` tasks are delivered as `update` inbox items that take
  no answer.
- **Groups.** Hosted organizations and teams as parties, `member_of` for
  people and agents, and relations with a group that hold for each active
  member ([02, 2.10](spec/draft/02-relations.md#210-relations-with-groups)).

## 0.1

The first public draft, before dated versions: two bindings (A2A and MCP),
hubs, mailboxes and wake, the envelope and the origin chain, discovery and
spaces. See [what changed since the v0 draft](spec/draft/README.md#what-changed-since-the-v0-draft).
