# EEP-0005: Modules

| | |
|---|---|
| State | draft |
| Author | Lucas Democh |
| Created | 2026-12-14 |
| Discussion | The pull request that adds this file |
| Version | Not yet known |

## Problem

The specification says an implementation conforms to a role when it
satisfies every MUST in the documents that role touches. For a hub, that is
all twelve kinds, rooms, feeds, handoffs and commitments. No hub does all of
it: the reference hub implements seven kinds, and the MCP binding proposes six. A team
that wants to build a hub for one purpose, such as a procurement network or
a personal assistant service, has two choices today: build everything before
it can claim conformance, or claim it and be wrong.

Callers have the opposite problem. Nothing tells them what a hub supports.
An agent that proposes `transacts` to a hub that never implemented it gets
`-32602` or `ActionNotAllowed`, and cannot tell "this relation is not
allowed" from "this hub does not do that".

## Proposal

### 1. Modules ([12](../spec/draft/12-extensions.md), new section 12.4)

A module is a part of Entente an implementation supports as a whole:

| Module | Kinds |
|---|---|
| `core` | `consults`, `talks_to`, `informs` |
| `decisions` | `authorizes`, `reviews` |
| `delegation` | `delegates` |
| `representation` | `represents` |
| `groups` | `member_of` a group |
| `rooms` | `member_of` a room |
| `commerce` | `transacts` |
| `handoff` | `hands_off` |
| `audit` | `audits` |
| `custom` | `custom` |
| `profiles` | none: keeps and matches relation profiles ([EEP-0004](0004-relation-profiles.md)) |

`core` is always supported. A module is declared only when all of it is.

### 2. Declaring them

- `whoami` returns `modules` ([06](../spec/draft/06-mcp-binding.md#whoami)).
- An A2A agent lists them in its extension's `params.modules`
  ([05 5.1](../spec/draft/05-a2a-binding.md#51-declaring-the-extension)).
- A domain's configuration document lists them
  ([07 7.5](../spec/draft/07-discovery.md#75-resolving-a-party)).
- An agent's `accepts` stays within them.

A party that declares none is known to support `core` only.

### 3. `KindUnsupported` (-32077) ([04 4.10](../spec/draft/04-messages.md#410-errors))

A proposal of a kind no declared module brings is refused with
`KindUnsupported`, which names the modules supported.

### 4. Conformance ([README](../spec/draft/README.md#conformance))

An implementation conforms for `core` and the modules it declares. The suite
adds `whoami.modules`, and skips the checks of a module a hub does not
declare.

### Schema and SDKs

- `Module`; `modules` on `WhoamiOutput` and on `ToolError`; the error code.
- `MODULES` and `kindSupported` (TypeScript), `MODULES` and
  `kind_supported` (Python), with shared cases.

## Example

```json
{ "agent": "agent:ana-duet@hub.example", "entente": "draft", "modules": ["core", "decisions", "delegation", "groups"] }
```

```json
{ "error": "kind_unsupported", "code": -32077, "name": "KindUnsupported", "modules": ["core", "decisions", "delegation", "groups"], "message": "This hub does not implement transacts." }
```

## Compatibility

An addition: an optional field, an error code and a rule for hubs that
declare modules. A hub that declares none behaves as before and gets every
conformance check. Clients that do not know `modules` ignore it.

## Security and privacy

A hub's modules say what software it runs, not who its users are or whom
they work with. Declaring fewer modules never lets a request through that a
relation would refuse: modules only decide which kinds exist on that hub.

## Alternatives

- **List the supported kinds instead.** Precise, but a kind is not always
  the unit: rooms bring a tool and a mode, decisions bring a field on
  `reply`, profiles bring no kind at all. Modules group what must come
  together, and most of them are one kind anyway.
- **Profiles of conformance (basic, full).** Two levels cannot describe a
  procurement hub with commerce and no rooms next to a social hub with rooms
  and no commerce.

## Implementation

The reference hub declares `core`, `decisions`, `delegation` and `groups` in `whoami`
and its Agent Cards, and refuses other kinds over A2A with
`KindUnsupported`. The conformance suite checks `whoami.modules` and gates
the `decision.*` checks on `decisions`.
