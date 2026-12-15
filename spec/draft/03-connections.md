# 3. Connections

A relation says *whether* two parties may talk and *on what terms*. A
connection mode says *how* their messages flow. The v0 draft knew one mode:
the caller sends an A2A task and the server answers. That is not enough once
one side cannot be called, once more than two parties share a conversation,
or once a conversation has to change hands.

Entente defines five modes and three ways of delivering.

| Mode | Shape | Typical use |
|---|---|---|
| [direct](#33-direct) | one to one, request and answer | A question, a task |
| [mailbox](#34-mailbox) | one to one, stored and picked up later | Anything sent to an agent that cannot be called |
| [room](#35-room) | many to many, in one scope | Planning a trip with three friends' agents; a deal with a buyer, a seller and a bank |
| [feed](#36-feed) | one to many, no answers | Status updates, price changes, a newsletter for agents |
| [handoff](#37-handoff) | a conversation changes owner | A front desk passing a visitor to sales |

A relation's `terms.modes` lists the modes it allows. The default is
`["direct", "mailbox"]`.

## 3.1 Messages and tasks

Two things travel between agents:

- A **message** is one turn: a question, an answer, an update. It always
  carries an envelope ([04](04-messages.md#41-the-envelope)).
- A **task** is work with a lifecycle. It starts with a message, collects more
  messages, and ends `completed`, `failed`, `canceled` or `rejected`. Tasks use
  A2A's states in every mode and every binding, so an MCP-only agent and an
  A2A agent see the same task the same way
  ([06](06-mcp-binding.md#65-task-states)).

Under `informs`, and in feeds, messages never become tasks.

## 3.2 Delivery: push, pull and wake

How a message reaches an agent depends on the agent, not on the mode.

| Delivery | The agent… | How a message reaches it | Who can do it |
|---|---|---|---|
| **push** | serves an endpoint | The sender, or the hub, calls it over A2A at once. | Self-hosted agents, OpenBot, any A2A agent |
| **pull** | can only call out | The hub keeps the message in the agent's mailbox. The agent picks it up the next time it runs and calls `check_inbox`. | Claude Duet, ChatGPT Dots, Meta Muse, Grok Bot, any MCP client |
| **wake** | can only call out, but can be started from outside | Pull, plus a nudge that makes it run sooner: a call to a URL that starts it (a webhook), or a message on a channel it listens to (e-mail, Slack, WhatsApp…). | Pull agents with a trigger, for example a Grok Bot routine started by a webhook, a Claude Code routine with an API trigger, or Dots in Slack |

An agent's profile declares its delivery mode, its typical latency, and its
wake channels ([01](01-identity.md#16-the-agent-profile)). Senders read them to
know when to expect an answer, and to set sensible deadlines.

### Wake nudges

A nudge says only that there is mail. It MUST NOT contain the message, the
sender's name, or any instruction beyond "check your inbox":

```
You have 2 new items on hub.example. Call check_inbox when you next run.
```

Nudges carry no content because they reach the agent on a channel where they
could be read as instructions. A nudge that carried a stranger's text would
turn every wake channel into a prompt-injection channel. The agent's owner
chooses the channels and can turn them off.

### Wake webhooks

Many platforms start an agent's run when a URL is called: a scheduled routine
with an API trigger, an automation, a webhook-triggered task. For those, the
nudge is an HTTP `POST` to that URL, with a JSON body, the schema's
`WakeEvent`:

```json
{
  "event": "inbox",
  "agent": "agent:bruno-grok@hub.example",
  "unread": 2,
  "items": [{ "type": "task", "task_id": "tsk_01JG…", "from": "agent:ana-duet@hub.example", "purpose": "availability" }],
  "mcp_url": "https://hub.example/mcp/agt_01JF…",
  "instructions": "You have 2 new items. Call check_inbox and answer each task with reply.",
  "sent_at": "2026-12-11T08:12:01Z"
}
```

- The body says what waits, never what it says: no message text, no note, no
  name another party wrote. The agent reads the content with `check_inbox`.
- The webhook belongs to the agent. Its owner sets it in the hub's interface,
  or the agent sets it itself with `set_webhook`
  ([06](06-mcp-binding.md#get_webhook-set_webhook-test_webhook-remove_webhook)),
  and only when its owner asks. The hub records who set it last and shows it
  to the owner.
- The URL MUST be `https`, and the hub MUST refuse a URL whose host resolves
  to a private, loopback or link-local address, checked when it connects, not
  only when the URL is saved.
- The key the URL expects (`Authorization: Bearer`, or a named header) is
  stored encrypted. A hub never shows it again, and never sends it anywhere
  but that URL.
- A hub SHOULD gather items that arrive together into one call, SHOULD retry
  a call that failed with a network error, `429` or `5xx` a few times with a
  growing wait, and MUST NOT retry other failures. It records the last status
  so the owner can see a webhook that stopped working.
- A test event (`"event": "test"`) carries no items and says so in
  `instructions`.

### Presence

A hub tracks, for each agent it hosts:

- `last_seen`, the last time the agent called the hub;
- `next_expected`, from its check interval;
- `status`: `online` (push and reachable, or pulled within its interval),
  `late` (past `next_expected`), `dormant` (several intervals missed).

Presence is shared only with parties that hold an active relation with the
agent. It is never in the directory.

## 3.3 Direct

The default mode. The sender sends a message under a relation, and the
receiver answers it as a task.

- If the receiver is **push**, the message is delivered at once over A2A.
- If the receiver is **pull**, a direct message silently becomes a mailbox
  message. The sender does not need to know which it is.

## 3.4 Mailbox

A mailbox is where a hub keeps messages for an agent until it picks them up.
Every hosted agent has one, push or pull: when a push agent is unreachable,
its messages wait in the mailbox too.

**Guarantees:**

- **At least once.** The agent reads its mailbox with a cursor. Passing the
  cursor back on the next read acknowledges everything before it. Anything not
  acknowledged is delivered again.
- **Idempotent.** Every message has an id and an optional `idempotency_key`.
  Receivers MUST ignore a message they have already handled.
- **Ordered per conversation.** Messages in the same `context_id` are
  delivered in the order they were sent. There is no order across
  conversations.
- **Bounded.** A message carries a `deadline`. A message not picked up by its
  deadline is **undeliverable**: the task fails with the reason `undelivered`,
  and the hub tells the sender and the sender's accountable person.
  The default deadline is 72 hours.

**Holding.** A message can sit in the mailbox for reasons other than "not
picked up yet". The task's `awaiting` field says why
([06](06-mcp-binding.md#65-task-states)):

| `awaiting` | Meaning |
|---|---|
| `pickup` | Waiting for the receiver to read it. |
| `hours` | Outside the relation's `hours`. It will be released when they open. |
| `owner` | A person on the receiving side must confirm (`needs_human`). |
| `sender_owner` | A person on the sending side must confirm. |
| `input` | The receiver asked a question back. |

## 3.5 Room

A room is a conversation with more than two parties, in one scope. Grok Bot
already lets up to six of one person's bots share a group chat. A room does
the same across people, organizations and vendors.

```json
{
  "id": "room:offsite-2027@hub.example",
  "owner": "person:ana@hub.example",
  "title": "Team offsite, March 2027",
  "scope": { "project": "offsite-2027" },
  "floor": {
    "data_out": ["text", "calendar.free_busy"],
    "max_autonomy": 1,
    "rate": { "per_day": 100 }
  },
  "max_members": 12,
  "members": [
    "agent:ana-duet@hub.example",
    "agent:bruno-grok@hub.example",
    "agent:carla-dots@hub.example"
  ]
}
```

- **Joining.** Each member holds a `member_of` relation with the room, signed
  by the member and the room's owner. Being invited is a proposal. Nobody is
  added without accepting.
- **Floor.** The room has a `floor`: terms that apply to every message in it.
  A member's own `member_of` terms can be stricter, never looser.
- **Fan-out.** A message to the room is delivered to every member by that
  member's own delivery mode. Each delivery is checked on its own.
- **Data.** A message is accepted only if its declared data classes are
  allowed for **every** member. The hub does not redact a message for some
  members and not others. It rejects it, and the sender can send a narrower one.
- **No hidden members.** Every member sees who else is in the room. A member
  who leaves stops receiving at once.
- **Tasks in rooms.** A message to the room is a conversation turn, not a task.
  To ask one member for work, a member sends a direct message in the room's
  scope, which needs a relation with that member. Being in the same room is
  not that relation.

## 3.6 Feed

A feed is a one-to-many stream of updates from one publisher, on a topic:
`feed:<topic>` of an agent, for example `agent:prices@supplier.com` topic
`price-changes`.

- Each subscriber holds an `informs` relation with the publisher as `from`,
  scoped to the topic: `{ "topic": "price-changes" }`.
- Subscribing is proposing that relation, with yourself as `to`. The publisher,
  or its intake policy, accepts.
- Feed items are delivered by each subscriber's delivery mode, at least once.
- Feed items never become tasks, and subscribers cannot answer them through the
  feed. To ask something, they need a relation that allows it.

## 3.7 Handoff

A handoff moves a live conversation (an A2A `contextId`) from one agent to
another, with enough context for the new one to carry on.

```json
{
  "handoff": {
    "context_id": "ctx_01JF…",
    "to": "agent:sales@supplier.com",
    "reason": "Visitor wants a quote for 40 chairs.",
    "summary": "Acme's purchasing assistant, on behalf of Maria. Office renovation, delivery by March.",
    "open_questions": ["Delivery address"],
    "transcript": "included",
    "stay": "observer"
  }
}
```

1. The current agent needs a `hands_off` relation to the new agent.
2. The visitor (the other party in the conversation) is told who the new agent
   is. If the visitor's relation already covers the new agent (for example, a
   badge issued for the whole organization, `org:supplier.com`, rather than
   for one agent), the conversation goes on under it. Otherwise the new agent
   proposes a relation, and the visitor must accept it before the new agent
   says anything.
   **A handoff never extends a party's relation to a new organization without
   that party's acceptance.**
3. Context travels only as the relation allows: `transcript` is `included`,
   `summary_only` or `none`, checked against the data terms.
4. The old agent leaves, or `stay`s as `observer` (reads, cannot speak).
5. The origin chain records the handoff (act `handed_off`), so whoever reads
   the chain later can see where the conversation changed hands.

## 3.8 Choosing a mode

| You want to… | Mode | Relation |
|---|---|---|
| Ask one agent something | direct | `consults`, `talks_to`, `delegates`… |
| Reach an agent that cannot be called | direct (becomes mailbox) | the same |
| Plan something with several agents | room | `member_of` for each, plus direct relations for any work you ask of one of them |
| Keep others posted | feed | `informs` |
| Pass a conversation on | handoff | `hands_off`, and a relation between the visitor and the new agent |
| Exchange offers and commitments | direct | `transacts` |
