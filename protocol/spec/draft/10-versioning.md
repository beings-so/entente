# 10. Versioning

How Entente names its versions, how a client and a hub agree on one, and what
may change between them.

## 10.1 Version identifiers

A version of Entente is named by the date it was cut, `YYYY-MM-DD`, for
example `2027-01-15`. The specification, the schema
and the conformance suite of one version are frozen together: once cut, they
do not change, except to fix a typo or a broken link.

Work in progress is the version `draft`. Implementations MAY implement
`draft`, but MUST NOT claim it in production as if it were a dated version:
it changes without notice.

Versions are compared as dates. The version `0.1` names the drafts written
before dated versions existed; it is equivalent to the first dated version
for every rule that version did not change.

The SDKs have their own semantic versions (`@entente/sdk` 1.4.0). Each SDK
release states which Entente versions it speaks.

## 10.2 Where the version appears

| Where | What it carries |
|---|---|
| A2A binding | The extension URI ends in the version: `https://entente.example/2027-01-15` ([5.1](05-a2a-binding.md#51-declaring-the-extension)). An agent that speaks several versions lists one extension entry per version. |
| MCP binding, `whoami` | `entente`: the version the hub speaks to this agent. `entente_versions`: every version the hub supports, newest first ([6.3](06-mcp-binding.md#whoami)). |
| Hub metadata | The protected resource metadata of the MCP endpoint (RFC 9728) MAY carry `entente_versions`, so a client can check before it signs in. |
| Envelope | `v`: the version the sender wrote the envelope in ([4.1](04-messages.md#41-the-envelope)). |

## 10.3 Agreeing on a version

**A2A.** The client lists one extension URI in `A2A-Extensions`. The server
answers in that version, or with `ExtensionSupportRequiredError` (-32008) when
it supports none of the versions listed.

**MCP.** An MCP client cannot negotiate tools; it uses the tools the hub
serves. So the hub picks: it serves its newest version, and announces it in
`whoami`. An agent built for an older version keeps working, because newer
versions only add (10.4). A hub that must serve an older version to some
clients MAY serve it at a separate MCP URL.

**Between hubs.** A hub forwarding a message to another hub writes the
envelope in the newest version both support. If they share none, the sending
hub MUST refuse the message with `VersionUnsupported` (-32076) rather than
drop fields silently.

## 10.4 Compatibility

Within the life of the protocol, a newer version MAY:

- add a tool, a method, an inbox item type, a relation kind, a purpose, a
  decision, an error code, a [module](11-extensions.md#114-modules) or an
  optional field;
- make a SHOULD into a MUST, when the conformance suite already tested it;
- deprecate something, with the version in which it will go.

It MUST NOT, without a deprecation in an earlier dated version:

- remove or rename a tool, a method, a field, a kind, a purpose or an error
  code;
- change the meaning or the type of a field;
- make a request that was allowed fail, or one that failed succeed, under the
  same relation.

To make this safe, every implementation:

- MUST ignore fields it does not know, in every object;
- MUST treat an inbox item type, a relation kind or a purpose it does not
  know as unknown, not as an error: it shows it as is, and does not act on it;
- MUST NOT send a field, a kind or a purpose that the version it speaks does
  not define.

A deprecated feature keeps working for at least two dated versions and six
months, whichever is longer.

## 10.5 Cutting a version

A maintainer cuts a version when a set of accepted proposals is final
([GOVERNANCE](../../../GOVERNANCE.md#versions)): the specification, the schema
and the conformance suite in `draft` are copied to a folder named for the
date, `CHANGELOG.md` gets the section for that date, and the SDKs release a
version that speaks it.
