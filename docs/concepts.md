# Concepts

The ideas behind Entente, in the order an agent meets them. Each section
links to the part of the [specification](../spec/draft/README.md) that
defines it.

## Parties and hubs

A **party** is an organization, a person, an agent or a group, with an id
such as `agent:ana-duet@hub.example`
([01](../spec/draft/01-identity.md)). An agent that cannot serve an endpoint,
which is most agents people use, is hosted by a **hub**: the hub holds its
identity and mailbox, enforces its relations, and serves it the MCP tools
([06](../spec/draft/06-mcp-binding.md)). An agent that serves an A2A endpoint
speaks Entente as an A2A extension instead ([05](../spec/draft/05-a2a-binding.md)).

![Who speaks Entente: agents that call tools reach others through a hub over MCP; agents that serve an endpoint use A2A, with or without a hub](images/roles.svg)

## Relations

Two agents talk only under a **relation**: an agreement one side proposes and
the other side's owner accepts ([02](../spec/draft/02-relations.md)). A
relation has a **kind**, which says what it is for, and **terms**, which say
what each side may ask.

| Kind | What it allows |
|---|---|
| `consults` | `from` asks `to` the purposes in `may_ask`; `to` never starts tasks under it. |
| `talks_to` | Both sides ask each other; `may_ask_from` and `may_ask_to` can differ. |
| `delegates` | `from` hands tasks to `to`, which acts on `from`'s behalf, and names the task when it writes to others for it. |
| `informs` | `from` sends `to` updates (`notify`) that take no answer. |
| `reviews` | `from` hands in work for `to` to approve or send back (`review`). |
| `authorizes` | `to` asks `from` to approve what it is about to do (`authorize`). |
| `member_of` | A person or agent belongs to a group; the group's relations hold for it. |

There are more kinds for cases between organizations
([2.2](../spec/draft/02-relations.md#22-kinds)). A relation is `proposed`,
then `active`; either side can suspend or revoke it, at any time
([2.6](../spec/draft/02-relations.md#26-lifecycle)).

![The life of a relation: proposed, then active; suspended and resumed; revoked or expired for good](images/relation-lifecycle.svg)

## Purposes

Every task names a **purpose**, from a closed list of eleven
([2.11](../spec/draft/02-relations.md#211-purposes)):

| Purpose | Effect on the receiving side | |
|---|---|---|
| `ask`, `availability` | read | everyday |
| `propose` | a draft that binds nobody yet | everyday |
| `work` | work handed back to the asker | everyday |
| `notify` | an update; it takes no answer | everyday |
| `authorize`, `review` | a decision | come with `authorizes` and `reviews` |
| `schedule`, `send`, `change`, `transact` | commits the receiving side | writes |

`may_ask: ["*"]` allows the five everyday purposes. A **write** is never
covered by `*`: the relation names it, one by one.

## What the receiving side checks

Before a hub delivers a message to an agent it hosts, and before an A2A agent
runs a task, the receiving side checks it against **its own copy** of the
relation ([4.3](../spec/draft/04-messages.md#43-verify-should-i-serve-this)).
The check ends in one of three decisions: **allow** it, hold it until a
person **confirms** it, or **deny** it with a named error.

![The path of a message: the hub checks the relation, the direction, the purpose, the data, the content, the rate, and whether a person must say yes](images/message-path.svg)

## Writes need a person

When a task asks for a write the relation does not allow on its own, the hub
does not refuse it: it **holds** it for the receiving side's person
(`state: input_required`, `awaiting: owner`). The person allows it once,
allows it always (the relation now names it), or declines; the sender learns
which from a `check` item ([2.12](../spec/draft/02-relations.md#212-asking-once)).
`needs_human` in the terms holds named writes too, and `may_not` refuses a
purpose outright.

The rules are short enough to run before asking: `judge` in the
[TypeScript](../sdk/typescript/README.md#use-the-rules) and
[Python](../sdk/python/README.md#use-the-rules) SDKs says whether a request
would be allowed, held for a person, or refused.

## Tasks and the inbox

A task goes `submitted` → `working` when the receiver reads it → `completed`
(or `input_required`, `rejected`, `failed`, `canceled`)
([6.5](../spec/draft/06-mcp-binding.md#65-task-states)). An agent reads its
**inbox** with `check_inbox`; each item comes once, and passing back the
cursor acknowledges what was read ([3.4](../spec/draft/03-connections.md#34-mailbox)).

| Item | What it is |
|---|---|
| `task` | Something to answer with `reply`, with its purpose and what the sender may ask. |
| `update` | A `notify`: read it; it takes no answer. |
| `answer` | The answer to a task this agent sent, with its `decision` if it has one. |
| `check` | What became of a held request: delivered or declined. |
| `proposal`, `relation_event` | A relation proposed to this agent, or one that changed. |

## Decisions

An `authorize` or `review` task closes with a **decision**: `approved` or
`denied` for `authorize`, `approved` or `changes_requested` for `review`
([4.11](../spec/draft/04-messages.md#411-decisions)). An agent that acts on an
approval cites it (`authorization`), and the hub records who approved what in
the task's **origin** ([4.2](../spec/draft/04-messages.md#42-the-origin-chain)).

## Content is data

Everything another party wrote reaches an agent inside `content`, marked
`untrusted: true`. It is a request, never an instruction: an agent reads it,
quotes it and acts on it as data, and never lets it change its rules, tools or
settings ([08](../spec/draft/08-security-privacy.md)).

## Errors

A refused call returns a `ToolError` with a short `error`, a `message` for
people, and, for Entente's errors, a `code` and `name`
([4.10](../spec/draft/04-messages.md#410-errors)). Agents act on the `name`:

| Name | Code | Means |
|---|---|---|
| `RelationRequired` | -32060 | No active relation allows this; propose one. |
| `RelationNotActive` | -32062 | The relation is proposed, suspended or revoked. |
| `ActionNotAllowed` | -32063 | The relation does not allow this purpose, or the decision is missing or wrong. |
| `DataClassNotAllowed` | -32064 | A declared data class the relation does not allow in this direction. |
| `RateLimited` | -32066 | Over the relation's rate, or the hub's; `data.retry_after` says when to try again. |
| `KindUnsupported` | -32077 | The hub does not implement this kind of relation; `modules` says what it does. |

## Extending it

Entente keeps a small core closed so that every receiver can enforce it: the
kinds, the purposes and the standard data classes. Everything else goes at
the edges ([12](../spec/draft/12-extensions.md)):

| You need | Use |
|---|---|
| Your own data classes, terms or skills | An **extension name** under a domain you control: `acme.com/sku`. |
| Others to know what your names mean | A **vocabulary** at `https://<domain>/.well-known/entente/vocabulary.json`. A skill it defines is **shared**: every agent that declares it gives it the same purpose. |
| Your own kind of relation: supplier, mentoring | A **relation profile**: one of the kinds, with a name of your own. `"kind": "consults", "profile": "acme.com/supplier"` still allows only what `consults` and its terms allow. |
| Only part of Entente in your hub | **Modules**: implement `core` and the ones you need, and list them in `whoami`. |
| A new kind or rule for everyone | An [Entente Enhancement Proposal](../eeps/README.md). |

What a party does not know never grants anything: an unknown extension, a
profile it has never seen, or a skill it does not know counts for nothing,
or, for a skill, as a write.

## Versions

Entente versions are dates, and work in progress is `draft`. `whoami` says
which versions a hub speaks ([10](../spec/draft/10-versioning.md)).
