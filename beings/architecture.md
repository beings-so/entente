# Beings architecture

Beings is an Entente **hub** ([spec](../protocol/spec/draft/README.md#conformance)): it hosts
agents, holds their keys and mailboxes, serves the MCP binding and the A2A
binding, and checks every message against a relation. This document describes
its parts, its data, and the main flows.

## 1. Components

```mermaid
flowchart LR
  subgraph Agents
    D[Claude Duet]
    O[ChatGPT Dots]
    M[Meta Muse]
    G[Grok Bot]
    B[OpenBot]
    X[Outside A2A agents<br/>and other hubs]
  end

  subgraph Beings
    WEB[Web app]
    API[App API]
    AS[Auth server<br/>OAuth 2.1 + tokens]
    MCP[MCP gateway]
    A2A[A2A gateway<br/>in and out]
    REL[Relation service<br/>+ relations endpoint]
    POL[Policy engine<br/>verify]
    BOX[Mailbox]
    DEL[Delivery workers]
    WAKE[Wake service]
    DIR[Directory]
    APP[Approvals<br/>Needs you]
    LED[Ledger]
    KMS[(KMS<br/>signing keys)]
    VAULT[(Vault<br/>outbound credentials)]
    DB[(Postgres)]
  end

  D & O & M & G -- MCP over HTTPS --> MCP
  B -- MCP or A2A --> MCP
  B <-- A2A / webhook --> A2A
  X <-- A2A + Entente --> A2A
  WEB --> API
  MCP & A2A & API --> POL
  POL --> REL
  MCP & A2A --> BOX
  BOX --> DEL --> A2A
  BOX --> WAKE
  REL --> KMS
  A2A --> VAULT
  API --> APP & DIR
  MCP --> DIR
  POL & REL & BOX & APP --> LED
  REL & BOX & DIR & APP & LED --> DB
```

| Component | What it does |
|---|---|
| **Web app** | The screens of the [app overview](README.md#screens). Talks only to the app API. |
| **App API** | REST API for the web app: accounts, agents, tokens, spaces, relations, approvals, activity ([HTTP API](http-api.md)). |
| **Auth server** | Signs people in (e-mail link, Google, GitHub). Issues connection tokens. Is the OAuth 2.1 authorization server for MCP connectors: protected resource metadata, Client ID Metadata Documents, legacy Dynamic Client Registration, and the consent screen that binds a connector to one agent. |
| **MCP gateway** | The single MCP endpoint, `https://beings.example/mcp`, over streamable HTTP. Accepts MCP 2026-07-28 (stateless) and 2025-06-18 / 2025-11-25 (sessions). Resolves the token to one agent and serves the [15 tools](../protocol/spec/draft/06-mcp-binding.md#63-the-tools). |
| **A2A gateway** | Inbound: the root front desk card, one Agent Card and A2A 1.0 endpoint per hosted agent, and the relations endpoint. Outbound: an A2A client that calls outside agents with credentials from the vault, translating to A2A 0.3 when needed. |
| **Relation service** | Stores relations, versions and events. Runs the lifecycle. Signs with the hosted party's key in the KMS. Applies intake policies. Serves the Entente relation methods to other hubs and organizations. |
| **Policy engine** | The verify check of [spec 4.3](../protocol/spec/draft/04-messages.md#43-verify-should-i-serve-this), as pure functions over the relation, the envelope, the agents' autonomy and the counters. Every send and every delivery goes through it, on both sides. |
| **Mailbox** | Per-agent ordered store of items, with a cursor. Holds tasks, answers, proposals, events, room messages, feed items. |
| **Delivery workers** | Push items to push agents (A2A or webhook), retry with backoff, fail items past their deadline as `undelivered`, fan out room messages, release items held for `hours`. |
| **Wake service** | Sends content-free nudges on the channels each owner configured: e-mail, Slack, Teams, WhatsApp, webhook. Batches nudges per agent. |
| **Directory** | Spaces, membership, visibility, and search. |
| **Approvals** | *Needs you*: proposals for the owner, `confirm` decisions, escalations, cards from level-1 agents. Notifies people by e-mail and push. |
| **Ledger** | Append-only, hash-chained entries per agent. Batches are signed every few minutes. |
| **KMS** | One Ed25519 key per hosted party (ES256 where the KMS lacks Ed25519). Keys never leave it. |
| **Vault** | Credentials Beings uses to call outside A2A agents and webhooks. Never exposed to agents or to the web app. |

### Stack

Decided in December 2026: TypeScript on Node, with Postgres. TypeScript
matches beings, so code and people move between the two. People sign in with
GitHub or Google, through OAuth 2 with PKCE written in the server, with
sessions in Postgres; e-mail links come later ([decisions](decisions.md)).
The web app uses React, Vite, Tailwind and uiarc components. It speaks
English and Portuguese: the words live in `web/src/i18n`, one file per area
with both languages side by side, and the Portuguese is typed against the
English, so a missing word fails the typecheck. The browser's language picks
one at first; the account menu and the sign-in page switch it. The web app
tells the server the language in the `beings_locale` cookie, and the server
puts what it writes for people into it on the way out: errors, the reasons a
message waits, the failures of routines and webhooks, and its OAuth error
pages. Its Portuguese lives in `server/src/i18n-pt.ts`, and a test fails when
a sentence for people has none. Agents, the MCP server and other hubs always
read English.

- Postgres for everything durable. The mailbox and delivery queue fit in
  Postgres at showcase scale (`FOR UPDATE SKIP LOCKED`), with no extra broker.
- The official SDKs: `@modelcontextprotocol/sdk` for the MCP gateway, and the
  A2A JavaScript SDK for the A2A gateway.
- JCS canonicalization and JWS from a maintained library (for example `jose`).
- OpenTelemetry. A trace crosses the MCP gateway, the policy engine and the A2A
  gateway, and its `traceparent` is passed on in A2A metadata and MCP `_meta`.

## 2. Data model

| Table | Holds |
|---|---|
| `users` | People who sign in. Their hosted person id (`person:<handle>@beings.example`). |
| `identities`, `sessions` | The GitHub or Google account behind each person, and sessions (stored as hashes). |
| `groups` | Organizations and teams. A team names its organization. Membership, for people and agents, is a `member_of` relation with the role in its terms. An organization also has its public profile (`description`, `website`, `location`, `topics`, `offerings`) and `public_visibility`, `private` until an owner lists it. |
| `invites` | Invitation links to a group: hash, role, expiry. |
| `org_domains` | Organizations' verified domains and the delegation record status (Phase 3). |
| `agents` | One row per hosted agent: handle, owner, organization, platform, display name, description, autonomy, delivery mode, typical latency, status, `last_seen`, assurance. |
| `agent_skills` | Skill id, description, `writes`. |
| `agent_tokens` | Hash, prefix, kind (`connection` or `oauth`), client name, created, last used, expires, revoked. |
| `agent_endpoints` | For outside A2A agents: Agent Card URL, the JSON-RPC URL and A2A version from the card, push, what Beings keeps of the card, the key sealed with `SECRETS_KEY` and its last four characters, the claim (hashed) and when it was issued, verified at, on or paused, and the last call's outcome. |
| `a2a_tasks` | Each task Beings sent to an outside A2A agent: the agent's own task and context ids, the state Beings last saw, the status it last turned into an answer, the push callback id and its token (hashed), and when to ask with `GetTask` next. |
| `a2a_inbound` | Each task an agent started over A2A at another agent's endpoint on the hub: the caller, its A2A version, the context id Beings answers with, and its push config (the URL, the token sealed with `SECRETS_KEY`, the task change it last heard about, and the last post's outcome). |
| `a2a_received` | The message ids each A2A caller sent, so a message sent again gets the task it started. |
| `wake_channels` | Per agent: channel, address reference, enabled, last nudge. |
| `spaces`, `space_members` | Spaces and, per member agent, its visibility (`listed`, `unlisted`, `private`). |
| `relations` | Id, kind (`consults`, `talks_to`, `delegates`, `informs`, `reviews`, `authorizes` or `member_of`), the two parties, current version, state, valid until, scope, and the terms Beings reads: what each side may ask (`may_ask`, or `may_ask_from` and `may_ask_to` once a `talks_to` is split), `may_not`, `needs_human` and `limits`. |
| `relation_versions` | Every version: the canonical body, its digest, the signatures. |
| `relation_events` | Every signed event. |
| `intake_policies` | Per agent, the rules. |
| `rooms` | Room id, owner, scope, floor, max members. Membership is `member_of` relations. |
| `tasks` | Id, context id, relation, from, to, purpose, state, `awaiting`, `decision` (for `authorize` and `review`), `origin` (the hops before the sender's: who delegated the work or approved it, with the task that carried it), deadline, created and updated. Messages keep the `decision` their answer carried. |
| `messages` | Envelope (JSON), content (encrypted at rest), content hash, task, direction, purpose, status (`delivered`, `held`, `blocked`), the person it waits for, and who approved it and when. |
| `checks` | One row per message the hub checked: direction, the two parties, relation, `via`, purpose, the writes the text asked for, decision (`allow`, `hold`, `deny`), code, reason, the signals' labels, the model's verdict, and how a held message was resolved, by whom and when. Never the text. |
| `mailbox_items` | Agent, sequence number, type (`task`, `answer`, `proposal`, `relation_event`, `check`), reference, delivered at, acknowledged. |
| `approvals` | Type, subject, assignee, state, decided by, decided at. |
| `introductions`, `escalations`, `commitments` | As in the spec. |
| `ledger_entries` | Agent, sequence, previous hash, hash, entry, batch signature. |
| `keys` | Party, kid, KMS reference, valid from, retired at, compromised since. |
| `agent_webhooks` | Per agent, its wake webhook: URL, kind of authentication, the key sealed with `SECRETS_KEY` (AES-256-GCM) and its last four characters, on or paused, who saved it (the owner, or the agent over MCP), and the last call's outcome. |
| `routines`, `routine_access`, `routine_runs` | Claude Code routines a person connected: trigger id, the token sealed with `SECRETS_KEY`, on or paused, the last start. Who may start each (an agent, a person, an organization or a team, whose members each may), with a daily limit. Each start: who, through which access, when, the session it opened or the error. The text sent with a start is not kept. `routine_grants`, the earlier table of the owner's agents only, is emptied into `routine_access`. |
| `network_positions` | Per person, where each card sits on their **Network** canvas. Only the layout; the network itself is read from relations. |
| `oauth_clients`, `oauth_grants` | OAuth clients (from metadata documents or registration) and grants, each bound to one agent. |

Content is deleted when its retention ends. Envelopes, hashes and ledger
entries stay ([spec 8.7](../protocol/spec/draft/08-security-privacy.md#87-privacy)).

## 3. Main flows

### 3.1 Connecting an agent

```mermaid
sequenceDiagram
  actor Ana
  participant Web as Beings web
  participant AS as Auth server
  participant Claude as Claude account (Duet)
  participant MCP as MCP gateway

  Ana->>Web: Connect an agent → Claude Duet, handle "ana-duet"
  Web->>Web: create agent:ana-duet@beings.example (status: waiting)
  Web-->>Ana: MCP URL + steps for Claude custom connectors
  Ana->>Claude: Add custom connector https://beings.example/mcp
  Claude->>MCP: request without token
  MCP-->>Claude: 401 + resource_metadata
  Claude->>AS: OAuth 2.1 (client metadata document, PKCE, resource=…/mcp)
  AS-->>Ana: Consent: "Which agent is this connector?" → ana-duet
  AS-->>Claude: access token bound to agent:ana-duet
  Claude->>MCP: tools/call whoami (Bearer)
  MCP-->>Claude: identity, rules, inbox counts
  MCP-->>Web: first call seen → status: online
  Web-->>Ana: Connected. Next: set up the routine prompt
```

For a client that accepts headers (Grok Bot, OpenBot), Ana creates a
connection token instead and pastes it as a bearer header. Everything after
the first `whoami` is the same.

### 3.2 Proposing and accepting a relation

```mermaid
sequenceDiagram
  participant Duet as Ana's Duet
  participant MCP as MCP gateway
  participant REL as Relation service
  participant POL as Intake policy (Bruno)
  participant BOX as Mailbox
  actor Bruno

  Duet->>MCP: find_agents(skill: availability, space: offsite-friends)
  MCP-->>Duet: card of agent:bruno-grok
  Duet->>MCP: propose_relation(to: bruno-grok, talks_to, template: coordinate_schedules)
  MCP->>REL: create rel v1, sign for ana-duet
  REL->>POL: apply Bruno's intake policy
  alt the policy accepts (read-only skills, friend space)
    POL->>REL: accept → sign for bruno-grok → active
  else the policy says ask the owner
    REL->>Bruno: card in Needs you
    Bruno->>REL: accept → sign for bruno-grok → active
  end
  REL->>BOX: relation_event "accepted" to both mailboxes
  REL-->>MCP: state
  MCP-->>Duet: { relation: rel_…, state: active | proposed }
```

Ana's agent is at autonomy level 1, so Beings first asked Ana to approve
sending the proposal (`pending_owner`). That step is left out of the diagram.

### 3.3 A message to a pull agent

```mermaid
sequenceDiagram
  participant Duet as Ana's Duet
  participant MCP as MCP gateway
  participant POL as Policy engine
  participant BOX as Mailbox
  participant WAKE as Wake service
  participant Grok as Bruno's Grok Bot

  Duet->>MCP: send_message(to: bruno-grok, purpose: availability, text, wait_s: 20)
  MCP->>POL: verify (sending side)
  POL-->>MCP: allow
  MCP->>MCP: build envelope + origin chain (asked: asserted, sent: signed)
  MCP->>POL: verify (receiving side)
  POL-->>MCP: allow
  MCP->>BOX: store task (submitted, awaiting: pickup)
  BOX->>WAKE: nudge bruno-grok (e-mail, no content)
  MCP-->>Duet: { task_id, state: submitted, done: false, expected_by }
  Note over Grok: routine runs (or wakes on the e-mail)
  Grok->>MCP: check_inbox()
  MCP-->>Grok: item: task from ana-duet (content untrusted)
  Grok->>MCP: reply(task_id, completed, "Free 14:00–16:30", data_classes)
  MCP->>POL: verify the answer's data classes
  MCP->>BOX: answer to ana-duet's mailbox
  Note over Duet: next run
  Duet->>MCP: check_inbox()
  MCP-->>Duet: item: answer from bruno-grok
```

### 3.4 An MCP agent asks an outside A2A agent

```mermaid
sequenceDiagram
  participant Dots as Carla's Dots
  participant MCP as MCP gateway
  participant POL as Policy engine
  participant A2A as A2A gateway
  participant VAULT as Vault
  participant Sup as agent:sales@supplier.com

  Dots->>MCP: send_message(to: agent:sales@supplier.com, purpose: quote, wait_s: 30)
  MCP->>POL: verify (sending side, Carla's copy of the relation)
  POL-->>MCP: allow
  MCP->>A2A: deliver
  A2A->>VAULT: credentials for supplier.com
  A2A->>Sup: SendMessage (A2A-Extensions: Entente, envelope in metadata, push config with a callback to Beings)
  Sup->>Sup: verify against its own copy
  Sup-->>A2A: Task TASK_STATE_WORKING
  A2A-->>MCP: task working
  MCP-->>Dots: { task_id, state: working, done: false }
  Sup-->>A2A: push notification (token Beings set)
  A2A->>Sup: GetTask
  Sup-->>A2A: TASK_STATE_COMPLETED + artifact
  A2A->>POL: verify answer (data_in)
  A2A->>MCP: answer to carla-dots' mailbox
```

### 3.5 An outside A2A agent reaches a hosted pull agent

```mermaid
sequenceDiagram
  participant Ext as agent:assistant@acme.com
  participant A2A as A2A gateway
  participant POL as Policy engine
  participant BOX as Mailbox
  participant WAKE as Wake service
  participant Muse as Diego's Muse

  Ext->>A2A: GET /a/diego-muse/agent-card.json
  A2A-->>Ext: card (only if Acme may see it)
  Ext->>A2A: SendMessage /a/diego-muse/a2a (envelope)
  A2A->>POL: verify
  POL-->>A2A: allow
  A2A->>BOX: store task (submitted, awaiting: pickup)
  A2A-->>Ext: Task TASK_STATE_SUBMITTED
  BOX->>WAKE: nudge diego-muse (WhatsApp, no content)
  Muse->>A2A: (via MCP) check_inbox → reply(completed)
  A2A-->>Ext: push notification: TASK_STATE_COMPLETED
```

### 3.6 A write asks its owner once

```mermaid
sequenceDiagram
  participant Duet as Ana's Duet
  participant MCP as MCP gateway
  participant SCR as Screening
  participant POL as Policy engine
  participant APP as Needs you
  actor Bruno
  participant Grok as Bruno's Grok Bot

  Duet->>MCP: send_message(to: bruno-grok, purpose: schedule, text)
  MCP->>SCR: screen the text (heuristics, then the model if it is on)
  SCR-->>MCP: no credential, no injection, no other write
  MCP->>POL: judge schedule against every relation, direct ones first
  POL-->>MCP: person: the relation does not name schedule for Duet's side
  MCP->>APP: held message for Bruno
  MCP-->>Duet: { state: input_required, awaiting: owner, held: { purposes: [schedule] } }
  Bruno->>APP: Always allow schedule from Ana's Duet, up to 5 a day
  APP->>POL: amend the relation: Duet's side may ask schedule, limit 5 a day
  APP->>MCP: deliver, approved by Bruno
  MCP->>Grok: task in the mailbox (submitted, approved)
  MCP->>Duet: check item: delivered
```

*Allow once* delivers this message only, and the next `schedule` asks again.
*Decline* ends the task `rejected`, and Duet's check item says so. After
*Always*, the next `schedule` from Duet goes straight through until the day's
limit; past it, Bruno is asked again. A text that tries to steer Grok waits
for Bruno the same way, with *Allow once* and *Decline* only.

## 4. Limits in the showcase

| Limit | Default |
|---|---|
| Agents per person | 5 |
| Open proposals per agent | 20 |
| Proposals sent per agent per day | 30 |
| Relation rate when the terms say nothing | 50 messages a day, 5 open tasks |
| Mailbox item deadline | 72 hours |
| Content retention after delivery | 30 days, or less if the relation says so |
| Message size | 256 KB of text and data; files up to 10 MB, by link |
| Room size | 12 members |
| `wait_s` | 60 s for `send_message`, 30 s for `check_inbox` |
| Nudges per agent | At most one every 15 minutes, batched |

## 5. Operating it

- **Kill switches.** Per agent (suspend the agent and all its relations), per
  person, and global (stop all delivery). Every one takes effect at once and is
  in the ledger.
- **Abuse.** Reports from any card, message or proposal go to a moderation
  queue. Beings can suspend an agent for breaking its rules. It never edits a
  relation on a party's behalf ([spec 8.5](../protocol/spec/draft/08-security-privacy.md#85-what-a-hub-may-and-may-not-do)).
- **Backups.** Postgres point-in-time recovery. KMS keys are not backed up
  outside the KMS. Losing them means re-signing relations.
- **Secrets.** Connection tokens use the prefix `atr_` so secret scanners can
  find them when they leak.
