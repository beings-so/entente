# 5. A2A binding

Entente rides on A2A rather than replacing it. For an agent that serves an
endpoint, Entente is an **A2A extension**: it declares itself in the Agent
Card, puts its envelope in message metadata, and adds the relation methods.
This document targets A2A 1.0.0 and notes where 0.3 differs.

## 5.1 Declaring the extension

An agent that speaks Entente declares it in its Agent Card, under
`capabilities.extensions`:

```json
{
  "name": "Supplier sales",
  "description": "Quotes and order status for Supplier Ltda.",
  "supportedInterfaces": [
    { "url": "https://supplier.com/a2a", "protocolBinding": "JSONRPC", "protocolVersion": "1.0" }
  ],
  "capabilities": {
    "streaming": true,
    "pushNotifications": true,
    "extensions": [
      {
        "uri": "https://entente.example/draft",
        "description": "Serves only callers with an active relation. Accepts relation proposals.",
        "required": true,
        "params": {
          "party": "agent:sales@supplier.com",
          "relations_endpoint": "https://supplier.com/a2a/relations",
          "keys": "https://supplier.com/.well-known/entente/keys.json",
          "front_desk": false,
          "modules": ["core", "decisions", "commerce"],
          "profile": { "…": "the agent profile of 01, section 1.6" }
        }
      }
    ]
  },
  "skills": [
    { "id": "quote", "name": "Quote", "description": "Prices for a list of products.", "tags": ["sales"] },
    { "id": "order_status", "name": "Order status", "description": "Where an order is.", "tags": ["sales"] }
  ]
}
```

- `required: true` means the agent serves **only** Entente callers. A front
  desk usually sets `required: false`, so anonymous callers can still reach
  it.
- `front_desk: true` marks the organization's entry agent
  ([07](07-discovery.md#76-the-front-desk)). A2A's free-text skills cannot say
  this today.
- `modules` names the parts of Entente the agent supports
  ([12.4](12-extensions.md#124-modules)). Without it, a caller knows only that
  `core` is supported.
- `relations_endpoint` MAY be the agent's own A2A URL. A2A allows extensions
  to add methods, so the relation methods of [04](04-messages.md#44-relation-methods)
  can be served next to `SendMessage`.
- Skill ids in the card are the ids that relation terms name. They MUST be
  stable: renaming a skill silently breaks every relation that names it. A
  shared skill keeps its extension name as its id
  ([12.2](12-extensions.md#122-vocabularies)).
  The `writes` flag of each skill is in `params.profile.skills`, because the
  Agent Card's skill object has no field for it.

## 5.2 Activating it on a request

A client that speaks Entente lists the URI in the `A2A-Extensions` HTTP header
(comma-separated, as A2A 1.0 defines; A2A 0.3 used `X-A2A-Extensions`):

```
POST /a2a HTTP/1.1
Host: supplier.com
A2A-Version: 1.0
A2A-Extensions: https://entente.example/draft
Authorization: Bearer eyJ…
Content-Type: application/json
```

A server whose extension is `required` and that receives a request without the
header MUST answer with A2A's `ExtensionSupportRequiredError` (-32008).

## 5.3 The envelope on the wire

The envelope travels in the message's `metadata`, keyed by the extension URI,
and the message lists the URI in its `extensions` array:

```json
{
  "jsonrpc": "2.0",
  "id": 7,
  "method": "SendMessage",
  "params": {
    "message": {
      "messageId": "msg_01JF9A…",
      "contextId": "ctx_01JF…",
      "role": "ROLE_USER",
      "parts": [
        { "text": "Please quote 40 chairs, model K2, delivered to São Paulo by March 1." },
        { "data": { "items": [{ "sku": "K2", "qty": 40 }] }, "mediaType": "application/json" }
      ],
      "extensions": ["https://entente.example/draft"],
      "metadata": {
        "https://entente.example/draft": {
          "v": "draft",
          "msg": "msg_01JF9A…",
          "relation": { "id": "rel_01JF8Q…", "version": 3, "digest": "sha256:Zx81…" },
          "from": "agent:purchasing@buyer.com",
          "to": "agent:sales@supplier.com",
          "mode": "direct",
          "purpose": "quote",
          "data_classes": ["text", "commerce.example/product_specs"],
          "deadline": "2026-12-18T21:00:00Z",
          "sent_at": "2026-12-15T13:02:11Z",
          "origin": ["…"]
        }
      }
    }
  }
}
```

- `msg` in the envelope MUST equal the A2A `messageId`.
- `context_id` and `task_id` are omitted from the envelope here because A2A's
  `contextId` and `taskId` carry them.
- Every message of a task carries an envelope, not only the first one. A later
  message can come from a different person (an `approved` hop) or under a
  newer version of the relation.

## 5.4 Running a task

A server that receives `SendMessage` (or `SendStreamingMessage`) with the
extension:

1. runs the check of [04](04-messages.md#43-verify-should-i-serve-this);
2. on `deny`, answers with the Entente error, or, if it already created a task,
   moves it to `TASK_STATE_REJECTED` with the error in the status message's
   metadata;
3. on `confirm`, creates the task in `TASK_STATE_INPUT_REQUIRED` with:

   ```json
   "metadata": {
     "https://entente.example/draft": {
       "awaiting": "owner",
       "confirm_by": "person:joao@supplier.com",
       "reason": "amount above 5000 BRL"
     }
   }
   ```

   and continues once the person approved;
4. on `allow`, runs it as any A2A task.

`TASK_STATE_INPUT_REQUIRED` is used for both "the agent needs input from you"
and "a person must confirm". The `awaiting` field tells them apart
([06](06-mcp-binding.md#65-task-states)). `TASK_STATE_AUTH_REQUIRED` stays
reserved for A2A's own meaning: credentials are missing.

## 5.5 Answers

Messages and artifacts the server sends back carry an envelope too, with:

- `from` and `to` swapped;
- `purpose` unchanged;
- `data_classes` describing what the answer contains, checked against
  `data_in`;
- an origin chain that starts with the server's own `sent` hop.

A client MUST check that an answer's data classes are allowed before it passes
the answer on to its own people or agents. The relation binds both
directions.

## 5.6 Push notifications for slow answers

When the server is a hub answering for a **pull** agent, an answer may take
hours. The client SHOULD register a push notification config
(`CreateTaskPushNotificationConfig`) so the hub can call it back, rather than
poll `GetTask`. The hub's Agent Card for a pull agent says
`pushNotifications: true` and publishes the agent's `typical_latency` in the
extension params, so clients can choose.

## 5.7 Agent Cards for hosted agents

A hub serves an Agent Card for every agent it hosts, built from the agent's
profile:

| Card field | Comes from |
|---|---|
| `name`, `description` | the profile's `display_name` and description |
| `supportedInterfaces[0].url` | the hub's per-agent A2A endpoint, e.g. `https://hub.example/a/ana-duet/a2a` |
| `skills` | the profile's skills |
| `capabilities.streaming` | `false` for pull agents (there is nothing to stream until the agent runs), `true` for push agents behind the hub |
| `capabilities.pushNotifications` | `true` |
| `capabilities.extensions` | Entente, with `required: true` |
| `securitySchemes` | the hub's: OAuth 2.1 client credentials for other hubs and organizations, bearer tokens for agents the hub hosts |

Hosted cards are served **only** to callers allowed to see the agent
([07](07-discovery.md#72-visibility)). A private agent's card returns 404 to
everyone else.

The hub's own root card, at `https://<hub>/.well-known/agent-card.json`, is
the hub's front desk. It routes strangers and accepts relation proposals for
hosted agents whose visibility allows them.

## 5.8 A2A 0.3 compatibility

Agents still on A2A 0.3 can take part. A hub talking to them translates:

| A2A 1.0 | A2A 0.3 |
|---|---|
| `SendMessage`, `SendStreamingMessage` | `message/send`, `message/stream` |
| `GetTask`, `CancelTask`, `SubscribeToTask` | `tasks/get`, `tasks/cancel`, `tasks/resubscribe` |
| `CreateTaskPushNotificationConfig` | `tasks/pushNotificationConfig/set` |
| `GetExtendedAgentCard` | `agent/getAuthenticatedExtendedCard` |
| `TASK_STATE_INPUT_REQUIRED` … | `"input-required"` … |
| `A2A-Extensions` header | `X-A2A-Extensions` header |
| parts by member (`text`, `data`, `url`, `raw`) | parts by `kind` (`text`, `data`, `file`) |

The envelope is the same in both.
