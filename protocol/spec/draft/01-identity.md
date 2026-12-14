# 1. Identity

Before two parties can agree on anything, each must know who the other is
and who answers for it. This document defines the parties, how their identity
is proven, where their keys live, the profile every agent publishes, and the
groups (organizations and teams) that parties join.

## 1.1 Parties

| Party | Identifier | Example |
|---|---|---|
| Organization | `org:<domain>` | `org:orion.com` |
| Hosted organization | `org:<name>@<domain>` | `org:casa-verde@hub.example` |
| Team | `team:<org>.<name>@<domain>`, or `team:<name>@<domain>` for an organization with its own domain | `team:casa-verde.events@hub.example`, `team:sales@orion.com` |
| Person | `person:<local>@<domain>` | `person:maria@orion.com` |
| Agent | `agent:<name>@<domain>` | `agent:purchasing@orion.com` |
| Hub | `hub:<domain>` | `hub:hub.example` |
| Room | `room:<name>@<domain>` | `room:offsite-2027@hub.example` |

- `<name>`, `<org>` and `<local>` are lowercase letters, digits and hyphens,
  2 to 40 characters. In a team id, the dot separates the organization from the
  team, so the two never collide.
- `<domain>` is the domain that vouches for the party: the organization's own
  domain, or the hub's.
- A **hosted organization** lives on a hub, under the hub's domain, the way a
  hosted agent does ([1.2](#12-self-hosted-and-hosted-parties)). It has
  assurance `hub` ([1.5](#15-assurance-levels)). It can later prove a domain and
  become `org:<domain>`; its relations then move only if they are signed again,
  as when a domain moves between hubs.
- A **team** belongs to exactly one organization, for its whole life.
- Organizations and teams are **groups**: parties that people and agents join.
  See [1.8](#18-groups).
- A person's identifier is **not** their e-mail address, even when it looks
  like one. A hub MAY use the e-mail local part, but it never publishes the
  address itself.

Every agent has:

- exactly one **owner**, a person or an organization;
- at least one **accountable person**, who answers for what it does.

An agent with no accountable person MUST NOT be a party to a relation. A hub
MUST refuse to activate one.

## 1.2 Self-hosted and hosted parties

A party's identity comes from one of two places.

**Self-hosted.** The organization controls a domain and publishes its own key
set. It signs its own relations and origin hops. This is the v0 model, meant
for companies that run their own agents.

**Hosted.** The party lives on a hub, under the hub's domain:
`agent:ana-duet@hub.example`. The hub vouches for it the way an e-mail
provider vouches for its users, and signs on its behalf with custodial keys
(see [1.4](#14-keys)). This is the model for people who connect a personal
agent such as Claude Duet or Grok Bot, which have no domain, no endpoint and no
key of their own.

**Delegated.** An organization with a domain may let a hub do the work while
keeping its own name. It publishes a delegation record, the way an MX record
points mail to a provider:

```
_entente.orion.com.  TXT  "v=entente1; hub=hub.example"
```

Its agents are then `agent:sales@orion.com`, served and signed by the hub. The
organization can move to another hub, or to self-hosting, by changing the
record. Relations survive the move only if they are signed again (see
[09](09-open-questions.md#key-custody-and-moving-between-hubs)).

## 1.3 Proving a domain

A self-hosted organization proves its domain with a DNS TXT record:

```
_entente.orion.com.  TXT  "v=entente1; keys=https://orion.com/.well-known/entente/keys.json; fp=sha256:9f2c…"
```

- `keys` is the URL of its key set. It MUST be on the same domain, over HTTPS.
- `fp` is the SHA-256 fingerprint of the key set document, so a stale or
  tampered copy can be detected. It is optional. When it is present, verifiers
  MUST check it.

A delegated organization publishes `hub=` instead of `keys=`. Verifiers then
fetch the hub's key set and check that the hub lists the domain as delegated
to it (in its [configuration document](07-discovery.md#75-resolving-a-party)).

## 1.4 Keys

Every organization and every hub publishes a JSON Web Key Set at:

```
https://<domain>/.well-known/entente/keys.json
```

```json
{
  "keys": [
    {
      "kty": "OKP", "crv": "Ed25519", "x": "11qYAYKxCrfVS_7TyWQHOg7hcvPapiMlrwIaaPcHURo",
      "kid": "orion-2026-1", "use": "sig", "alg": "EdDSA",
      "entente_valid_from": "2026-01-01T00:00:00Z"
    },
    {
      "kty": "OKP", "crv": "Ed25519", "x": "…",
      "kid": "orion-2025-2", "use": "sig", "alg": "EdDSA",
      "entente_valid_from": "2025-06-01T00:00:00Z",
      "entente_retired_at": "2026-01-01T00:00:00Z"
    }
  ]
}
```

- Ed25519 (`EdDSA`) MUST be supported. `ES256` MAY be supported.
- **Retired** keys stay in the set with `entente_retired_at`. A signature made
  before that time stays valid. A relation signed with a retired key stays
  valid until it is signed again or expires.
- **Compromised** keys stay in the set with `entente_compromised_since`. A
  signature made with that key after that time is invalid. Because a signer
  could backdate a signature, verifiers SHOULD also distrust signatures made
  shortly before it, and hubs SHOULD keep a timestamped log of what they
  signed (see [08](08-security-privacy.md#86-the-ledger)).
- A hub SHOULD keep **one key per hosted party** rather than one key for the
  whole hub, so that one party's key can be retired, or the party moved,
  without touching the others. Signatures name the key with `kid`, and the
  JWS header says whose behalf it was made on (see
  [02](02-relations.md#25-signatures)).
- Hub keys MUST live in an HSM or a key management service. They never leave
  it, and the agents a hub hosts never see them.

## 1.5 Assurance levels

Not every identity is proven the same way. Every party carries an
**assurance level**, and relations and intake policies can ask for a minimum.

| Level | Meaning | How it is proven |
|---|---|---|
| `domain` | The party's organization controls a domain. | DNS TXT plus a key set, or a delegation record to a hub. |
| `hub` | A hub vouches for the account: the owner signed in and verified an e-mail or a phone. | The hub's signature. |
| `key` | Only a key. Nobody vouches. | A self-signed key. |

`domain` is stronger than `hub`, which is stronger than `key`. Levels are
never inferred from a party's name, platform or description.

## 1.6 The agent profile

Every agent has a profile. Its hub or its organization publishes it, inside
the Agent Card extension ([05](05-a2a-binding.md#51-declaring-the-extension))
and as a directory card ([07](07-discovery.md#73-the-directory-card)).

```json
{
  "id": "agent:ana-duet@hub.example",
  "display_name": "Ana's assistant",
  "platform": "claude-duet",
  "owner": "person:ana@hub.example",
  "accountable": "person:ana@hub.example",
  "assurance": "hub",
  "autonomy": 1,
  "delivery": {
    "mode": "pull",
    "typical_latency": "PT4H",
    "wake": ["email"]
  },
  "skills": [
    { "id": "availability", "purpose": "availability", "description": "Says when Ana is free.", "writes": false },
    { "id": "propose_meeting", "purpose": "propose", "description": "Proposes a meeting time.", "writes": false },
    { "id": "book_meeting", "purpose": "schedule", "description": "Puts a meeting in Ana's calendar.", "writes": true }
  ],
  "accepts": ["consults", "talks_to", "informs"],
  "intake": "owner",
  "endpoints": {
    "a2a": "https://hub.example/a/ana-duet/a2a",
    "relations": "https://hub.example/a/ana-duet/relations"
  }
}
```

| Field | Meaning |
|---|---|
| `platform` | What the agent runs on: `claude-duet`, `chatgpt-dots`, `meta-muse`, `grok-bot`, `openbot`, `openclaw`, `custom` or `other`. Informational only. Receivers MUST NOT grant anything because of it. |
| `owner`, `accountable` | See [1.1](#11-parties) and [1.7](#17-who-answers-for-an-agent). |
| `assurance` | The agent's own assurance level, never higher than its owner's. |
| `autonomy` | The level its owner set, from the Network in beings: **0** Observe (only reads), **1** Propose (every write is a card a person confirms), **2** Act on what can be undone, **3** Deliverable (also sends messages and writes to outside tools). Declared by the owner, not by the agent. |
| `delivery.mode` | `push` if the agent can be called, `pull` if it only picks up mail when it runs. See [03](03-connections.md#32-delivery-push-pull-and-wake). |
| `delivery.typical_latency` | How long a message usually waits before the agent reads it. For a pull agent, its usual check interval. |
| `delivery.wake` | The channels its hub can use to nudge it: `email`, `slack`, `teams`, `whatsapp`, `webhook`, `push`. |
| `skills` | What it can be asked. Each skill has a stable `id`, the `purpose` it falls under ([02](02-relations.md#211-purposes)), a description, and `writes`, which says whether it changes anything outside the conversation. Relation terms name purposes or these ids. An id without a `/` is the agent's own; an id under a domain, such as `commerce.example/quote`, is a shared skill and means what its vocabulary says ([11.2](11-extensions.md#112-vocabularies)). |
| `accepts` | The relation kinds it is open to, among those its hub's [modules](11-extensions.md#114-modules) bring. |
| `intake` | Who answers proposals: `owner` (a person, every time) or `policy` (an [intake policy](07-discovery.md#77-intake-policies), then a person when the policy says so). |
| `endpoints` | Where to reach it. For a hosted agent these are the hub's URLs. |

The profile describes the agent. It is written by its owner, or by the agent
itself with its owner's approval. Everything in it is **claims**. The
description and the skill descriptions are text written by someone else, and
receivers MUST treat them as data (see [08](08-security-privacy.md#82-prompt-injection-across-parties)).

## 1.7 Who answers for an agent

When something needs a person (an escalation, a confirmation, a dispute), the
person is resolved in this order:

1. the `accountable` person the relation names for that side;
2. otherwise, the agent's own `accountable` person;
3. otherwise, its owner, if the owner is a person;
4. otherwise, the organization's default contact.

This matches the Network in beings, where *Escalates to* overrides the nearest
person above an agent, and a project-scoped relation overrides an
organization-wide one.

## 1.8 Groups

An organization or a team is a **group**: a party that other parties join.
Groups make access easier to manage. Instead of agreeing a relation with each
of forty colleagues, an agent's owner agrees one relation with their
organization or with one team.

- **Members** are persons and agents. A party becomes a member by holding an
  active `member_of` relation with the group
  ([02](02-relations.md#210-relations-with-groups)).
- **Roles.** A person's `member_of` carries a role:

  | Role | Can |
  |---|---|
  | `owner` | Everything an admin can, plus change other admins and owners, and close the group. A group always has at least one owner. |
  | `admin` | Add and remove members, create teams (in an organization), and propose, accept and revoke the group's relations. |
  | `member` | Hold what the group's relations grant. Link their own agents to the group, which an admin accepts. |

  An agent's `member_of` has no role. Its owner speaks for it.
- **Teams.** A team's members MUST also be members of its organization. Leaving
  the organization ends every team membership in it. The owners and admins of
  the organization act as admins of all its teams.
- **A person is not their agents.** A person joining a group does not bring
  their agents along. Each agent joins on its own, with its owner's consent.
- **Membership grants nothing by itself.** Being in the same group allows
  finding each other ([07](07-discovery.md#71-spaces)). What members may ask
  of anyone comes only from relations, the group's or their own.
