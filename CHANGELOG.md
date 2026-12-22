# Changelog

Changes to the Entente specification and schema, newest first. Dated
versions are frozen; `draft` collects what the next one will hold.

## draft

### Repository and process

- The protocol has a repository of its own: specification by version
  (`spec/draft/`), Entente Enhancement Proposals (`eeps/`), this changelog.
- Versions are named by date; `draft` is work in progress
  ([10](spec/draft/10-versioning.md)). `whoami` reports `entente` and
  `entente_versions`; the envelope's `v` and the A2A extension URI carry the
  version. New error `VersionUnsupported` (-32076).
- **Schema.** `schema/draft/schema.ts` defines every object and
  every tool's input and output; `schema.json` is generated from it. A hub's
  tool results must validate against it.
- **SDKs.** `@entente/sdk` for TypeScript and `entente` for Python: the
  schema's types, the rules (purposes, what each side may ask, held writes,
  decisions) and a client for the MCP binding. Both run the same rule cases
  (`sdk/cases/rules.json`).
- **Conformance.** `@entente/conformance` checks a hub through its MCP
  binding, as four agents the hub sets up, and validates every result
  against the schema.

### MCP binding

- **Each agent's own endpoint**, `/mcp/<agent id>`, with its own protected
  resource metadata. A connector added with it signs in as that agent, and
  the endpoint refuses other agents' tokens ([6.2](spec/draft/06-mcp-binding.md#62-connecting)).
- **Wake by webhook** ([3.2](spec/draft/03-connections.md#wake-webhooks)) and
  the tools `get_webhook`, `set_webhook`, `test_webhook` and `remove_webhook`.
- Refusals are `ToolError` objects, with Entente's `code` and `name` where
  they apply. Each tool's refusals are listed
  ([6.3](spec/draft/06-mcp-binding.md#inputs-outputs-and-refusals)).
- `propose_relation` answers `awaiting: other_owner | owner`.
- Every missing or wrong decision on `reply` is `ActionNotAllowed` (-32063),
  including a decision on a task that takes none.
- `whoami` reports `entente` and `entente_versions`.
- A `check` item may say `undelivered`: the hub could not deliver a request,
  or its answer, to a push agent, and the task ended `failed`
  ([6.3](spec/draft/06-mcp-binding.md#check_inbox)).

### Extensions

- **Extension names under a domain.** Data classes, `ext` terms and shared
  skills outside the standard vocabularies are named `<domain>/<name>`
  (`acme.com/sku`); the domain's owner decides what they mean
  ([12.1](spec/draft/12-extensions.md#121-extension-names)). `x-` names are
  deprecated: still accepted, no longer minted. The schema adds
  `ExtensionName`; the SDKs add `isExtensionName` / `is_extension_name`.
- **Vocabularies and shared skills.** A domain publishes what its names mean
  at `/.well-known/entente/vocabulary.json`. A skill named under a domain is
  shared: every agent that declares it gives it its vocabulary's purpose, and
  may mark it stricter, never looser
  ([12.2](spec/draft/12-extensions.md#122-vocabularies)). The schema adds
  `Vocabulary`; the SDKs add `sharedSkillProblem` / `shared_skill_problem`.
- **Relation profiles.** A relation may carry `profile`, a company's or an
  industry's own name for its kind (`commerce.example/supplier-quotes` for a
  `consults`). The kind still decides what is allowed; a profile's kind is
  fixed by its vocabulary, its terms are a starting point, and intake rules
  may match on it only next to `kind` and `purposes_within`
  ([12.3](spec/draft/12-extensions.md#123-relation-profiles)). The schema
  adds `profile` to `Relation`, `RelationView`, `ProposalItem` and
  `ProposeRelationInput`, and `VocabularyProfile`; the SDKs add
  `profileProblem` / `profile_problem`.
- **Modules.** An implementation declares the parts of Entente it supports
  as a whole: `core` (`consults`, `talks_to`, `informs`), `decisions`,
  `delegation`, `representation`, `groups`, `rooms`, `commerce`, `handoff`,
  `audit`, `custom`, `profiles`. A hub lists them in `whoami`, an A2A agent
  in its extension's `params.modules`, a domain in its configuration
  document; a proposal of a kind outside them is refused with the new error
  `KindUnsupported` (-32077) ([12.4](spec/draft/12-extensions.md#124-modules)).
  Conformance is for `core` and the declared modules: the suite adds
  `whoami.modules` and skips the checks of modules a hub leaves out. The
  schema adds `Module` and `modules` on `WhoamiOutput` and `ToolError`; the
  SDKs add `MODULES` and `kindSupported` / `kind_supported`. The reference hub declares
  `core`, `decisions`, `delegation` and `groups`.

### Relations

- **An organization as principal.** An organization may be the party an
  agent `represents` and the party that `authorizes`, which 2.2 already
  described and 2.10 forbade. It takes part as itself: its members hold
  nothing under the relation, and one of its owners or admins decides in its
  name. Teams still never take part in these kinds
  ([02, 2.10](spec/draft/02-relations.md#210-relations-with-groups)).

### Discovery

- Agents of the same owner see each other; nothing else makes a `private`
  agent visible, and "not visible" answers like "does not exist"
  ([7.2](spec/draft/07-discovery.md#72-visibility)).

### Related protocols

- A non-normative document compares Entente with the Agent Network Protocol
  (ANP 1.2): what each protocol answers, where they differ, and where they
  could meet ([11](spec/draft/11-related-protocols.md)).
- The same document compares Entente with the Personal Agent Protocol
  (PAP 1.0, "Poppy"), which covers a person's agent and a company
  ([11.2](spec/draft/11-related-protocols.md#112-the-personal-agent-protocol-pap-poppy)).

### Since v0.1 (proven in the reference hub)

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
- **Data classes.** `send_message` takes `data_classes`, like `reply`; both
  are checked against `data_out` and `data_in`, `["text"]` by default, and
  refused with `DataClassNotAllowed` and the classes allowed
  ([04, step 8](spec/draft/04-messages.md#43-verify-should-i-serve-this)).
  `RelationView` gains `you_may_share` and `they_may_share`; task items,
  `you_may_share`. The SDKs add `parseDataList`, `dataAllowed` and
  `dataProblem`, with shared cases; conformance checks
  `data.class-not-allowed` and `data.credentials-never`.
- **Held answers, and who decides.** A screening model may also judge
  whether content stays within its purpose and which data classes it
  carries. Data the sender's side does not share waits for the sender's
  person; a message beyond its purpose, for the side whose interest it is;
  the sender's person decides first when both must
  ([08, 8.2](spec/draft/08-security-privacy.md#82-prompt-injection-across-parties)).
  `ReplyOutput` gains `held`.

## 0.1

The first public draft, before dated versions: two bindings (A2A and MCP),
hubs, mailboxes and wake, the envelope and the origin chain, discovery and
spaces. See [what changed since the v0 draft](spec/draft/README.md#what-changed-since-the-v0-draft).
