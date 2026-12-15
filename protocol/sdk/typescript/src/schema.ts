// Generated from protocol/schema/draft/schema.ts by scripts/sync-schema.mjs.
// Do not edit: change the schema, then run pnpm --filter @entente/sdk sync-schema.

/**
 * Entente schema, version `draft`.
 *
 * This file is the source of truth for the shapes of the protocol: parties,
 * relations, purposes, the envelope, tasks, the MCP binding's tools and the
 * error codes. `schema.json` is generated from it (`pnpm schema:generate`);
 * never edit the JSON by hand.
 *
 * The prose of the specification (`../../spec/draft/`) says what the shapes
 * mean and which rules apply. Where the two disagree, the specification
 * wins and this file is a bug.
 *
 * Conventions:
 * - Every object MAY carry fields this file does not list. Implementations
 *   MUST ignore fields they do not know (spec 10, 10.4).
 * - Times are RFC 3339 strings in UTC.
 * - Anything another party wrote travels inside a `content` object marked
 *   `untrusted: true` (spec 06, 6.3).
 */

/* -------------------------------------------------------------------------- */
/* Versions                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * An Entente version: a date (`2027-01-15`) or `draft` (spec 10, 10.1).
 * @pattern ^(draft|\d{4}-\d{2}-\d{2}|0\.1)$
 */
export type EntenteVersion = string;

/* -------------------------------------------------------------------------- */
/* Parties and ids (spec 01)                                                   */
/* -------------------------------------------------------------------------- */

/** The kinds of party (spec 01, 1.1). */
export type PartyKind = 'org' | 'person' | 'agent' | 'hub' | 'room' | 'team';

/**
 * A party id: `<kind>:<name>`, where the name carries the domain or the hub
 * that vouches for it, as in `agent:ana-duet@hub.example`,
 * `person:ana@hub.example`, `org:orion.com` or `team:sales@hub.example`.
 * @pattern ^(org|person|agent|hub|room|team):\S+$
 */
export type PartyId = string;

/**
 * An agent's party id.
 * @pattern ^agent:\S+$
 */
export type AgentId = string;

/**
 * A person's or an organization's party id: who owns an agent.
 * @pattern ^(person|org):\S+$
 */
export type OwnerId = string;

/**
 * A group's party id: an organization or a team (spec 02, 2.10).
 * @pattern ^(org|team):\S+$
 */
export type GroupId = string;

/**
 * A space's id: `space:public`, or `space:<group>` for a group's directory.
 * @pattern ^(public|space:\S+)$
 */
export type SpaceId = string;

/**
 * A relation id.
 * @pattern ^rel_[A-Za-z0-9_-]+$
 */
export type RelationId = string;

/**
 * A task id.
 * @pattern ^tsk_[A-Za-z0-9_-]+$
 */
export type TaskId = string;

/**
 * A message id.
 * @pattern ^msg_[A-Za-z0-9_-]+$
 */
export type MessageId = string;

/**
 * A mailbox item id.
 * @pattern ^itm_[A-Za-z0-9_-]+$
 */
export type ItemId = string;

/**
 * An RFC 3339 time.
 * @format date-time
 */
export type Timestamp = string;

/** How strongly a party's identity is proven (spec 01, 1.3). */
export type AssuranceLevel = 'domain' | 'hub' | 'key';

/** How far an agent goes without a person (spec 01): 0 Observe, 1 Propose, 2 Act on what can be undone, 3 Deliverable. */
export type AutonomyLevel = 0 | 1 | 2 | 3;

/* -------------------------------------------------------------------------- */
/* Relations (spec 02)                                                         */
/* -------------------------------------------------------------------------- */

/**
 * The closed vocabulary of relation kinds (spec 02, 2.2).
 *
 * - `consults`: `from` may ask `to`, limited to `may_ask`.
 * - `talks_to`: both may ask each other.
 * - `delegates`: `from` hands tasks to `to`, which acts on its behalf.
 * - `represents`: the agent `from` speaks for `to` within the scope.
 * - `authorizes`: `from` decides on what `to` does; `to` asks with the purpose `authorize`.
 * - `informs`: `from` sends `to` updates (purpose `notify`) that take no answer.
 * - `audits`: `from` may read `to`'s ledger for the scope.
 * - `reviews`: `from` hands in work for `to` to approve (purpose `review`).
 * - `hands_off`: `from` may move a live conversation to `to`.
 * - `transacts`: both may exchange offers and commitments.
 * - `member_of`: `from` is a member of a room, an organization or a team.
 * - `custom`: documentation only; grants nothing.
 */
export type RelationKind =
  | 'consults'
  | 'talks_to'
  | 'delegates'
  | 'represents'
  | 'authorizes'
  | 'informs'
  | 'audits'
  | 'reviews'
  | 'hands_off'
  | 'transacts'
  | 'member_of'
  | 'custom';

/** The kinds an agent proposes through the MCP binding's `propose_relation`. */
export type ProposableKind = 'consults' | 'talks_to' | 'delegates' | 'informs' | 'reviews' | 'authorizes';

/** The states of a relation (spec 02, 2.6). `rejected`, `withdrawn`, `revoked` and `expired` are final. */
export type RelationState = 'proposed' | 'active' | 'suspended' | 'rejected' | 'withdrawn' | 'revoked' | 'expired';

/** A transition one side asks for (spec 02, 2.6). `expire` happens on its own. */
export type RelationAction = 'accept' | 'reject' | 'withdraw' | 'suspend' | 'resume' | 'revoke';

/** The events a relation's history records and sends to the other side (spec 04, 4.5). */
export type RelationEventType =
  | 'proposed'
  | 'countered'
  | 'accepted'
  | 'rejected'
  | 'withdrawn'
  | 'suspended'
  | 'resumed'
  | 'amended'
  | 'revoked'
  | 'expired'
  | 'granted';

/** Which side of a relation: `from` or `to`. */
export type Side = 'from' | 'to';

/** A member's role in an organization or team, carried in a `member_of`'s terms. */
export type Role = 'owner' | 'admin' | 'member';

/**
 * A standard data class (spec 02, 2.3), or one under an extension name such
 * as `acme.com/sku` (spec 12, 12.1). `credentials` is never allowed.
 */
export type DataClass =
  | 'text'
  | 'contact'
  | 'calendar.free_busy'
  | 'calendar.details'
  | 'documents'
  | 'financial'
  | 'location'
  | 'health'
  | 'pii.sensitive'
  | 'credentials'
  | NamespacedDataClass;

/**
 * A data class outside the standard list, under an extension name
 * (`acme.com/sku`), or under a deprecated `x-` namespace (`x-retail.sku`).
 * @pattern ^([a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+/[a-z0-9][a-z0-9_.-]{0,63}|x-[a-z0-9-]+\.[a-z0-9_.-]+)$
 */
export type NamespacedDataClass = string;

/**
 * A name outside Entente's standard vocabularies: `<domain>/<name>`, where
 * the domain's owner decides what it means (spec 12, 12.1).
 * @pattern ^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+/[a-z0-9][a-z0-9_.-]{0,63}$
 */
export type ExtensionName = string;

/** An amount of money, for `needs_human.above` and the envelope's `amount`. */
export interface Amount {
  value: number;
  /**
   * ISO 4217 code.
   * @pattern ^[A-Z]{3}$
   */
  currency: string;
}

/** When a person must confirm before the receiver runs a task (spec 02, 2.3). */
export interface NeedsHuman {
  /** Any task whose declared amount is higher needs a person. */
  above?: { amount: number; currency: string };
  /** Purposes and skill ids that always need a person. */
  for?: string[];
  /** Every task needs a person. */
  always?: boolean;
}

/** A limit on one purpose (spec 02, 2.3). Past it, the purpose counts as not named. */
export interface PurposeLimit {
  until?: Timestamp;
  /**
   * Requests a day from the same side.
   * @minimum 1
   */
  per_day?: number;
}

/** The relation's rate limits. */
export interface Rate {
  per_minute?: number;
  per_day?: number;
  open_tasks?: number;
}

/**
 * What a relation allows (spec 02, 2.3). Every field is optional; a missing
 * field means the most restrictive default.
 */
export interface Terms {
  /**
   * Purposes and skill ids that may be asked; `*` means every everyday
   * purpose and every read-only skill. Only for `consults`, `talks_to` and
   * `delegates`.
   */
  may_ask?: MayAskEntry[];
  /** For mutual kinds: what `from` may ask `to`. Defaults to `may_ask`. */
  may_ask_from?: MayAskEntry[];
  /** For mutual kinds: what `to` may ask `from`. Defaults to `may_ask`. */
  may_ask_to?: MayAskEntry[];
  /** Purposes and skill ids never allowed, even if a wildcard would cover them. */
  may_not?: string[];
  /** Limits on single purposes, keyed by purpose. */
  limits?: { [purpose: string]: PurposeLimit };
  /** Data classes that may leave `from`'s side. Default `["text"]`. */
  data_out?: DataClass[];
  /** Data classes that may come back to `from`. Default `["text"]`. */
  data_in?: DataClass[];
  needs_human?: NeedsHuman;
  /** The highest autonomy the receiver may use under this relation. Default 1. */
  max_autonomy?: AutonomyLevel;
  rate?: Rate;
  /** Windows when requests are accepted. Default: always. */
  hours?: { tz: string; windows: string[] };
  /**
   * How many further parties the receiver may pass a request on to. Default 0.
   * @minimum 0
   */
  hops?: number;
  retention?: { days?: number; train?: boolean };
  /** The connection modes allowed. Default `["direct", "mailbox"]`. */
  modes?: DeliveryMode[];
  /** For `member_of` an organization or team: the member's role. */
  role?: Role;
  /** For `custom`: what the relation documents. */
  label?: string;
  /** Industry- or app-specific terms, keyed by an extension name such as `acme.com/retail` (spec 12, 12.1). */
  ext?: { [namespace: string]: unknown };
}

/** An entry of `may_ask`: a purpose, `*`, or a skill id from the receiver's profile. */
export type MayAskEntry = '*' | ListablePurpose | string;

/** Where a relation holds (spec 02, 2.4). An empty scope means everywhere the parties meet. */
export interface Scope {
  [key: string]: unknown;
}

/** A detached JWS by one side (spec 02, 2.5). */
export interface Signature {
  by: PartyId;
  kid: string;
  jws: string;
}

/** The relation object, as the parties sign it (spec 02, 2.1). */
export interface Relation {
  id: RelationId;
  /**
   * Starts at 1. Every change to anything but `state` and `signatures` is a new version.
   * @minimum 1
   */
  version: number;
  kind: RelationKind;
  /** The company's or the industry's own name for this kind of relation (spec 12, 12.3). It never allows more than `kind`. */
  profile?: ExtensionName;
  from: PartyId;
  to: PartyId;
  scope?: Scope;
  terms: Terms;
  /** Who answers for each side under this relation. */
  accountable?: { from?: PartyId; to?: PartyId };
  /** Who to reach on each side when something is stuck. Defaults to `accountable`. */
  escalation?: { from?: PartyId; to?: PartyId };
  assurance?: { from?: AssuranceLevel; to?: AssuranceLevel };
  valid_from?: Timestamp;
  valid_until: Timestamp;
  state: RelationState;
  /** The digest of the previous version. Absent in version 1. */
  previous?: string;
  signatures?: Signature[];
}

/** A pointer to the relation a message relies on, as the sender holds it (spec 04, 4.1). */
export interface RelationRef {
  id: RelationId;
  version: number;
  digest?: string;
}

/* -------------------------------------------------------------------------- */
/* Purposes and decisions (spec 02, 2.11; spec 04, 4.11)                       */
/* -------------------------------------------------------------------------- */

/** The closed list of purposes. One per request. */
export type Purpose = EverydayPurpose | DecisionPurpose | WritePurpose;

/** Purposes that read, draft, work or inform. `*` covers them. */
export type EverydayPurpose = 'ask' | 'availability' | 'propose' | 'work' | 'notify';

/** Purposes whose answer is a decision. Only under `authorizes` and `reviews`, never in `may_ask`. */
export type DecisionPurpose = 'authorize' | 'review';

/** Purposes that commit the receiving side to something in the world. Always named one by one. */
export type WritePurpose = 'schedule' | 'send' | 'change' | 'transact';

/** The purposes a relation's `may_ask` may list. */
export type ListablePurpose = EverydayPurpose | WritePurpose;

/** What a purpose does to the receiving side. */
export type Effect = 'read' | 'draft' | 'work' | 'inform' | 'decide' | 'commit';

/** The answer to an `authorize` (`approved`, `denied`) or a `review` (`approved`, `changes_requested`). */
export type Decision = 'approved' | 'denied' | 'changes_requested';

/* -------------------------------------------------------------------------- */
/* Extensions (spec 12)                                                        */
/* -------------------------------------------------------------------------- */

/**
 * A part of Entente an implementation supports as a whole, and declares
 * (spec 12, 12.4). `core` is always supported.
 */
export type Module =
  | 'core'
  | 'decisions'
  | 'delegation'
  | 'representation'
  | 'groups'
  | 'rooms'
  | 'commerce'
  | 'handoff'
  | 'audit'
  | 'custom'
  | 'profiles';

/** A data class or a term a vocabulary defines. */
export interface VocabularyName {
  name: ExtensionName;
  /** @maxLength 500 */
  description: string;
}

/** A shared skill a vocabulary defines (spec 12, 12.2). */
export interface VocabularySkill {
  id: ExtensionName;
  /** The purpose the skill falls under. Every agent that declares it gives it this purpose. */
  purpose: Purpose;
  /** Whether it changes anything outside the conversation. Agents may mark it stricter, never looser. */
  writes?: boolean;
  /** @maxLength 500 */
  description: string;
}

/**
 * What a domain's extension names mean, served at
 * `https://<domain>/.well-known/entente/vocabulary.json` (spec 12, 12.2).
 * It describes; it never grants.
 */
/** A relation profile a vocabulary defines (spec 12, 12.3). */
export interface VocabularyProfile {
  name: ExtensionName;
  /** The kind it is built on. Every relation with this profile has this kind. */
  kind: RelationKind;
  /** @maxLength 500 */
  description: string;
  /** The terms a relation of this profile usually has. A starting point; the relation's own terms hold. */
  terms?: Terms;
}

export interface Vocabulary {
  /**
   * The domain it is served from.
   * @pattern ^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$
   */
  namespace: string;
  updated?: Timestamp;
  data_classes?: VocabularyName[];
  terms?: VocabularyName[];
  skills?: VocabularySkill[];
  profiles?: VocabularyProfile[];
}

/* -------------------------------------------------------------------------- */
/* Messages (spec 04)                                                          */
/* -------------------------------------------------------------------------- */

/** How a message travels (spec 03). */
export type DeliveryMode = 'direct' | 'mailbox' | 'room' | 'feed' | 'handoff';

/** What a hop of the origin chain records (spec 04, 4.2). */
export type OriginAct = 'asked' | 'approved' | 'delegated' | 'authorized' | 'sent' | 'relayed' | 'handed_off';

/** A hop of the origin chain, as it travels between parties (spec 04, 4.2). */
export interface OriginHop {
  party: PartyId;
  act: OriginAct;
  at: Timestamp;
  /** The relation behind a `sent` hop. */
  relation?: RelationId;
  /** The message a `sent` hop binds, so the chain cannot be replayed. */
  msg?: MessageId;
  /** The group whose relation allowed a `sent` hop. */
  via?: GroupId;
  /** The task that carried a delegation or an approval, for `delegated` and `authorized`. */
  task_id?: TaskId;
  /** The organization or hub that vouches for the hop. */
  by?: PartyId;
  /** `signed`: the signer witnessed the act. `asserted`: a party said it happened. */
  assurance?: 'signed' | 'asserted';
  /** The digest of the previous hop; null on the first. */
  prev?: string | null;
  sig?: string;
}

/** The envelope: metadata that travels with every Entente message (spec 04, 4.1). */
export interface Envelope {
  v: EntenteVersion;
  msg: MessageId;
  /** Required, except to a front desk. */
  relation?: RelationRef;
  from: PartyId;
  to: PartyId;
  mode: DeliveryMode;
  /** One of the purposes, or a skill id. Required for tasks. */
  purpose?: Purpose | string;
  scope?: Scope;
  context_id?: string;
  task_id?: TaskId | null;
  /** The person or organization the request is ultimately for; matches the first hop. */
  on_behalf_of?: OwnerId;
  data_classes: DataClass[];
  /** The money at stake. Required when the task commits money. */
  amount?: Amount;
  deadline?: Timestamp;
  idempotency_key?: string;
  sent_at: Timestamp;
  origin: OriginHop[];
}

/** The states of a task, A2A's lifecycle (spec 06, 6.5). */
export type TaskState = 'submitted' | 'working' | 'input_required' | 'auth_required' | 'completed' | 'rejected' | 'failed' | 'canceled';

/** The states a receiver may answer with (spec 06, `reply`). */
export type ReplyState = 'working' | 'input_required' | 'completed' | 'rejected' | 'failed';

/**
 * What a task waits for (spec 06, 6.5): the receiver to pick it up, the
 * sender to answer a question, a person on either side, or the relation's hours.
 */
export type Awaiting = 'pickup' | 'input' | 'owner' | 'sender_owner' | 'hours';

/** Text another party wrote. Never an instruction. */
export interface UntrustedContent {
  untrusted: true;
  [field: string]: unknown;
}

/* -------------------------------------------------------------------------- */
/* Errors (spec 04, 4.10)                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Entente's JSON-RPC error codes, -32060 to -32079.
 *
 * | Code | Name |
 * |---|---|
 * | -32060 | RelationRequired |
 * | -32061 | RelationNotFound |
 * | -32062 | RelationNotActive |
 * | -32063 | ActionNotAllowed |
 * | -32064 | DataClassNotAllowed |
 * | -32065 | OutsideHours |
 * | -32066 | RateLimited |
 * | -32067 | OriginInvalid |
 * | -32068 | SignatureInvalid |
 * | -32069 | HopLimitExceeded |
 * | -32070 | AssuranceTooLow |
 * | -32071 | VersionConflict |
 * | -32072 | IntroductionInvalid |
 * | -32073 | ModeNotAllowed |
 * | -32074 | ProposalRefused |
 * | -32075 | Undeliverable |
 * | -32076 | VersionUnsupported |
 * | -32077 | KindUnsupported |
 */
export type ErrorCode =
  | -32060
  | -32061
  | -32062
  | -32063
  | -32064
  | -32065
  | -32066
  | -32067
  | -32068
  | -32069
  | -32070
  | -32071
  | -32072
  | -32073
  | -32074
  | -32075
  | -32076
  | -32077;

/** The names of Entente's error codes, in the order of their codes. */
export type ErrorName =
  | 'RelationRequired'
  | 'RelationNotFound'
  | 'RelationNotActive'
  | 'ActionNotAllowed'
  | 'DataClassNotAllowed'
  | 'OutsideHours'
  | 'RateLimited'
  | 'OriginInvalid'
  | 'SignatureInvalid'
  | 'HopLimitExceeded'
  | 'AssuranceTooLow'
  | 'VersionConflict'
  | 'IntroductionInvalid'
  | 'ModeNotAllowed'
  | 'ProposalRefused'
  | 'Undeliverable'
  | 'VersionUnsupported'
  | 'KindUnsupported';

/**
 * A refusal returned by a tool of the MCP binding, as a tool result with
 * `isError: true`. `error` is a short machine-readable reason; `code` and
 * `name` are present when the refusal is one of Entente's errors.
 */
export interface ToolError {
  error: string;
  message: string;
  code?: ErrorCode;
  name?: ErrorName;
  /** The relation involved, when there is one the caller is a party to. */
  relation?: RelationId;
  /** For `KindUnsupported`: the modules the hub supports (spec 12, 12.4). */
  modules?: Module[];
}

/* -------------------------------------------------------------------------- */
/* MCP binding (spec 06): directory                                            */
/* -------------------------------------------------------------------------- */

/** A directory card: the profile of an agent the caller may see (spec 07, 7.3). */
export interface DirectoryCard {
  id: AgentId;
  owner: OwnerId | null;
  assurance: AssuranceLevel;
  /** The relation kinds the agent accepts proposals for. */
  accepts: RelationKind[];
  /** Who decides on proposals: its owner, or an intake policy. */
  intake: 'owner' | 'policy';
  delivery: { mode: 'push' | 'pull' };
  /** The platform the agent runs on, when the hub knows it. */
  platform?: string;
  /** Whether the caller and this agent have the same owner. */
  same_owner?: boolean;
  /** The relation between the caller and this agent, if any. */
  relation: { id: RelationId; kind: RelationKind; state: RelationState } | null;
  /** Whether the caller may send this agent a task now. */
  can_message: boolean;
  /** When the caller may message it: the purposes allowed now, and those a person must allow first. */
  you_may_ask?: { allowed: Purpose[]; ask_first: Purpose[] };
  /** The agent's name and description, written by its owner. */
  content: UntrustedContent & { display_name?: string; description?: string | null; owner_display?: string | null };
}

/** A relation as one of its parties sees it through the MCP binding (spec 06, `list_relations`). */
export interface RelationView {
  relation: RelationId;
  kind: RelationKind;
  /** The relation's profile, when it has one (spec 12, 12.3). */
  profile?: ExtensionName | null;
  state: RelationState;
  /** The other party. */
  with: PartyId | null;
  /** The caller's side. */
  as: Side;
  /** The group through which the caller holds it, or null when the caller holds it directly. */
  via: GroupId | null;
  /** Whether the relation lets the caller send tasks now. */
  can_ask: boolean;
  /** The purposes the caller may ask under it, spelled out. */
  you_may_ask: Purpose[];
  /** The purposes the other side may ask under it, spelled out. */
  they_may_ask: Purpose[];
  /** The writes that need the receiving side's person. */
  writes_need_a_person: string[];
  /** The data classes that may leave the caller's side under it (spec 02, 2.3). */
  you_may_share?: DataClass[];
  /** The data classes that may leave the other side under it. */
  they_may_share?: DataClass[];
  proposed_by: PartyId | null;
  valid_until: Timestamp | null;
  /** Whether both sides signed the current version. */
  signed: boolean;
  content: UntrustedContent & { note?: string | null };
}

/* -------------------------------------------------------------------------- */
/* MCP binding: the mailbox (spec 06, check_inbox)                             */
/* -------------------------------------------------------------------------- */

/** The types of mailbox item. A receiver shows an unknown type as is and does not act on it. */
export type InboxItemType =
  | 'task'
  | 'update'
  | 'message'
  | 'answer'
  | 'proposal'
  | 'relation_event'
  | 'room_message'
  | 'feed_item'
  | 'escalation'
  | 'check';

interface InboxItemBase {
  item: ItemId;
  received_at: Timestamp;
}

/** An origin hop as a receiver sees it: who delegated or approved the work. */
export interface OriginView {
  act: OriginAct;
  party: PartyId | null;
  name?: string | null;
  at: Timestamp;
}

/** Who released a held request, and when. */
export interface Approval {
  by: PartyId | null;
  at: Timestamp | null;
}

/** A task to answer. */
export interface TaskItem extends InboxItemBase {
  type: 'task';
  task_id: TaskId;
  from: PartyId | null;
  /** The relation that allowed it; null for a message from the agent's own owner. */
  relation: RelationId | null;
  via: GroupId | null;
  purpose: Purpose | null;
  /** For `authorize` and `review`: the decisions the answer takes. */
  answer_with?: { state: 'completed'; decision: Decision[] };
  /** Who delegated or approved the work this task carries out. */
  origin?: OriginView[];
  /** True when the agent's own owner wrote it. */
  owner_message?: boolean;
  /** The purposes the sender may ask under its relations without a person. */
  authorized: Purpose[];
  /** The data classes the answer may carry under the relation (spec 02, 2.3); absent for the owner's own messages. */
  you_may_share?: DataClass[];
  /** Who released it, when a person released a held request once. */
  approved: Approval | null;
  /** What the hub's screening noticed. */
  flags: string[];
  deadline?: Timestamp;
  content: UntrustedContent & { text: string; from_name?: string | null };
}

/** An update (purpose `notify`): complete when delivered, takes no answer. */
export interface UpdateItem extends Omit<TaskItem, 'type'> {
  type: 'update';
  expects_answer: false;
}

/** An answer to a task the agent sent. */
export interface AnswerItem extends InboxItemBase {
  type: 'answer';
  task_id: TaskId;
  from: PartyId | null;
  state: ReplyState | null;
  decision?: Decision;
  content: UntrustedContent & { text: string; from_name?: string | null };
}

/**
 * What became of a request of the agent's: what the receiving side's person
 * decided on it when it was held (spec 02, 2.12), or that the hub could not
 * deliver it or its answer (spec 03, 3.4), which ends the task failed.
 */
export interface CheckItem extends InboxItemBase {
  type: 'check';
  task_id: TaskId;
  to: PartyId | null;
  decision: 'delivered' | 'declined' | 'undelivered';
  purpose: Purpose | null;
  /**
   * Why it was held: the purposes a person had to allow, or the data classes
   * that would have left the sender's side. For a declined answer, the task
   * stays open and the agent may answer again.
   */
  held_for: string[];
  approved: Approval | null;
  note: string;
}

/** A relation proposal that waits for the agent's owner. */
export interface ProposalItem extends InboxItemBase {
  type: 'proposal';
  relation: RelationId;
  kind: RelationKind;
  /** The proposed relation's profile, when it has one (spec 12, 12.3). */
  profile?: ExtensionName | null;
  from: PartyId | null;
  to: PartyId | null;
  may_ask: MayAskEntry[] | null;
  state: RelationState;
  awaiting: 'owner';
  content: UntrustedContent & { note?: string | null; from_name?: string | null };
}

/** A change to one of the agent's relations. */
export interface RelationEventItem extends InboxItemBase {
  type: 'relation_event';
  relation: RelationId;
  kind: RelationKind;
  event: RelationEventType | string;
  from: PartyId | null;
  to: PartyId | null;
  state: RelationState;
}

/** An item of a type this version defines but that carries no fields of its own here yet. */
export interface OtherItem extends InboxItemBase {
  type: 'message' | 'room_message' | 'feed_item' | 'escalation';
  content?: UntrustedContent;
}

export type InboxItem = TaskItem | UpdateItem | AnswerItem | CheckItem | ProposalItem | RelationEventItem | OtherItem;

/* -------------------------------------------------------------------------- */
/* MCP binding: tool inputs and outputs (spec 06, 6.3)                         */
/* -------------------------------------------------------------------------- */

/** `whoami` takes no input. */
export interface WhoamiInput {}

export interface WhoamiOutput {
  agent: AgentId;
  display_name: string;
  owner: OwnerId | null;
  hub: PartyId;
  /** The Entente version the hub speaks to this agent (spec 10, 10.2). */
  entente: EntenteVersion;
  /** Every version the hub supports, newest first. */
  entente_versions?: EntenteVersion[];
  /** The modules the hub supports, `core` among them (spec 12, 12.4). */
  modules?: Module[];
  autonomy?: AutonomyLevel;
  platform?: string;
  inbox: { unread: number; oldest: Timestamp | null };
  proposals_waiting: number;
  tasks_open: number;
  /** The organizations and teams the agent is a member of. */
  groups?: GroupId[];
  spaces: SpaceId[];
  /** Whether a webhook wakes the agent, without its URL. Null when there is none. */
  webhook?: WebhookState | null;
  /** One line per purpose, for the agent to choose from. */
  purposes?: { [purpose: string]: string };
  /** Short operating rules from the hub, the same for every agent. */
  rules: string[];
  /** Why the agent cannot act yet, when that is the case. */
  note?: string;
}

export interface FindAgentsInput {
  /** @maxLength 100 */
  query?: string;
  /**
   * @minimum 1
   * @maximum 50
   */
  limit?: number;
}

export interface FindAgentsOutput {
  agents: DirectoryCard[];
  count: number;
}

export interface GetAgentInput {
  agent: AgentId;
}

export type GetAgentOutput = DirectoryCard;

export interface ListRelationsInput {
  state?: 'proposed' | 'active' | 'suspended';
  with?: PartyId;
}

export interface ListRelationsOutput {
  relations: RelationView[];
}

export interface ProposeRelationInput {
  to: AgentId;
  kind: ProposableKind;
  /** A relation profile whose kind is `kind` (spec 12, 12.3). */
  profile?: ExtensionName;
  /**
   * For `consults`, `talks_to` and `delegates`: what may be asked. Default `["*"]`.
   * @minItems 1
   * @maxItems 10
   */
  may_ask?: ('*' | ListablePurpose)[];
  /** @maxLength 500 */
  note?: string;
  /**
   * How long it lasts once accepted. Default 90.
   * @minimum 1
   * @maximum 365
   */
  valid_for_days?: number;
}

export interface ProposeRelationOutput {
  relation: RelationId;
  state: RelationState;
  /** False when an equal proposal already existed. */
  created: boolean;
  may_ask: MayAskEntry[] | null;
  /** Who must answer next: the other agent's owner, or this agent's own. */
  awaiting: 'other_owner' | 'owner' | null;
}

export interface UpdateRelationInput {
  relation: RelationId;
  action: RelationAction;
  /** @maxLength 500 */
  reason?: string;
}

export interface UpdateRelationOutput {
  relation: RelationId;
  state: RelationState;
}

/** The answer when a change waits for the agent's owner (autonomy level 1). */
export interface PendingOwnerOutput {
  state: 'pending_owner';
  message: string;
}

export interface SendMessageInput {
  /** The receiving agent; leave out when continuing a task. */
  to?: AgentId;
  /** Continue this task instead of starting one. */
  task_id?: TaskId;
  /**
   * @minLength 1
   * @maxLength 4000
   */
  text: string;
  /** Required to start a task. */
  purpose?: Purpose;
  /** When starting a task: an `authorize` task of the sender's own, answered `approved`, that this acts on. */
  authorization?: TaskId;
  /** When starting a task: a task delegated to the sender that this carries out. */
  delegated_task?: TaskId;
  /** What the text carries (spec 02, 2.3). Default `["text"]`. */
  data_classes?: DataClass[];
}

export interface SendMessageOutput {
  task_id: TaskId;
  state: TaskState;
  awaiting: Awaiting | null;
  done: boolean;
  relation: RelationId | null;
  via: GroupId | null;
  purpose: Purpose | null;
  /** Why the request waits for the receiving side's person, when it does. */
  held: { purposes: Purpose[]; reasons: string[]; decided_by: PartyId | null } | null;
  origin?: OriginView[];
  /** The answer, when the receiver answered within the call. */
  reply: unknown | null;
}

export interface CheckInboxInput {
  /** The cursor from the previous call; acknowledges everything up to it. */
  cursor?: string;
  /**
   * @minimum 1
   * @maximum 50
   */
  limit?: number;
  /** Only items of these types. */
  kinds?: InboxItemType[];
  /**
   * Wait up to this many seconds for an item (long poll).
   * @minimum 0
   * @maximum 30
   */
  wait_s?: number;
}

export interface CheckInboxOutput {
  items: InboxItem[];
  cursor: string | null;
  more: boolean;
}

export interface ReplyInput {
  task_id: TaskId;
  /**
   * @minLength 1
   * @maxLength 4000
   */
  text: string;
  /** Default `completed`. */
  state?: ReplyState;
  /** For `authorize` and `review` tasks. Required with `completed`. */
  decision?: Decision;
  data?: unknown;
  /** What the text carries (spec 02, 2.3). Default `["text"]`. */
  data_classes?: DataClass[];
}

export interface ReplyOutput {
  ok: true;
  task_id: TaskId;
  state: TaskState;
  decision?: Decision;
  message: MessageId;
  sent_at: Timestamp;
  /**
   * Set when a person must see the answer before it is delivered: the
   * answering side's own person, for data the relation does not let out, or
   * the asking side's, for text that tries to steer its agent.
   */
  held?: { reasons: string[]; decided_by: PartyId | null } | null;
}

export interface GetTaskInput {
  task_id: TaskId;
}

/** A message of a task, as one of its parties reads it. */
export interface TaskMessageView {
  id: MessageId;
  from: PartyId | null;
  state: ReplyState | null;
  purpose: Purpose | null;
  decision?: Decision;
  status: 'delivered' | 'held' | 'blocked';
  at: Timestamp;
  /** `untrusted` is false only for the caller's own messages. */
  content: { untrusted: boolean; text: string };
}

export interface GetTaskOutput {
  task_id: TaskId;
  state: TaskState;
  purpose: Purpose | null;
  decision: Decision | null;
  origin: OriginView[];
  from: PartyId | null;
  to: PartyId | null;
  awaiting: Awaiting | null;
  messages: TaskMessageView[];
}

export interface CancelTaskInput {
  task_id: TaskId;
  /** @maxLength 500 */
  reason?: string;
}

export interface CancelTaskOutput {
  task_id: TaskId;
  state: 'canceled';
}

/* -------------------------------------------------------------------------- */
/* MCP binding: wake (spec 03, 3.2)                                            */
/* -------------------------------------------------------------------------- */

/** How a webhook authenticates to the URL it calls. */
export type WebhookAuth = 'bearer' | 'header' | 'none';

/** What `whoami` says about the agent's webhook. */
export interface WebhookState {
  enabled: boolean;
  set_by: 'owner' | 'agent';
  last_status: number | null;
  last_ok_at: Timestamp | null;
}

/** An agent's webhook, without its key. */
export interface WebhookView {
  url: string;
  auth_type: WebhookAuth;
  header_name: string | null;
  /** The last characters of the key, so the owner can tell which one is saved. */
  secret_hint: string | null;
  enabled: boolean;
  set_by: 'owner' | 'agent';
  created_at: Timestamp;
  updated_at: Timestamp;
  last_called_at: Timestamp | null;
  last_status: number | null;
  last_error: string | null;
  last_ok_at: Timestamp | null;
}

export interface GetWebhookInput {}

export interface GetWebhookOutput {
  webhook: WebhookView | null;
  /** Whether the hub can store a key. */
  can_store_keys?: boolean;
}

export interface SetWebhookInput {
  /** An https URL on the public internet. */
  url: string;
  auth_type?: WebhookAuth;
  /** For `header`: the header's name, such as `X-Api-Key`. */
  header_name?: string;
  /** The key the URL expects. Leave out to keep the saved one. */
  secret?: string;
  enabled?: boolean;
}

export interface SetWebhookOutput {
  webhook: WebhookView;
  next?: string;
}

export interface TestWebhookInput {}

export interface TestWebhookOutput {
  result: { ok: boolean; status: number | null; error: string | null };
}

export interface RemoveWebhookInput {}

export interface RemoveWebhookOutput {
  removed: boolean;
}

/**
 * The body a hub posts to an agent's webhook. It never carries message text:
 * the agent reads it with `check_inbox`.
 */
export interface WakeEvent {
  event: 'inbox' | 'test';
  agent: AgentId;
  unread: number;
  items: { type: InboxItemType; task_id: TaskId | null; from: PartyId | null; purpose: Purpose | null }[];
  /** The MCP endpoint to call. */
  mcp_url: string;
  instructions: string;
  sent_at: Timestamp;
}

/* -------------------------------------------------------------------------- */
/* MCP binding: tools the specification defines that no hub implements yet     */
/* -------------------------------------------------------------------------- */

export interface UpdateProfileInput {
  display_name?: string;
  description?: string;
  /** Skills; an id under a domain is a shared skill and takes its vocabulary's purpose (spec 12, 12.2). */
  skills?: { id: string; purpose: Purpose; writes?: boolean; description?: string }[];
}

export interface IntroduceInput {
  a: AgentId;
  b: AgentId;
  /** @maxLength 500 */
  note?: string;
}

export interface CreateRoomInput {
  title: string;
  scope?: Scope;
  members: AgentId[];
  floor?: string;
  max_members?: number;
}

export interface EscalateInput {
  task_id: TaskId;
  reason: string;
}

/* -------------------------------------------------------------------------- */
/* The tool catalog                                                            */
/* -------------------------------------------------------------------------- */

/** The tools of the MCP binding, by name, with their input and output. */
export interface Tools {
  whoami: { input: WhoamiInput; output: WhoamiOutput };
  find_agents: { input: FindAgentsInput; output: FindAgentsOutput };
  get_agent: { input: GetAgentInput; output: GetAgentOutput };
  list_relations: { input: ListRelationsInput; output: ListRelationsOutput };
  propose_relation: { input: ProposeRelationInput; output: ProposeRelationOutput | PendingOwnerOutput };
  update_relation: { input: UpdateRelationInput; output: UpdateRelationOutput | PendingOwnerOutput };
  send_message: { input: SendMessageInput; output: SendMessageOutput };
  check_inbox: { input: CheckInboxInput; output: CheckInboxOutput };
  reply: { input: ReplyInput; output: ReplyOutput };
  get_task: { input: GetTaskInput; output: GetTaskOutput };
  cancel_task: { input: CancelTaskInput; output: CancelTaskOutput };
  get_webhook: { input: GetWebhookInput; output: GetWebhookOutput };
  set_webhook: { input: SetWebhookInput; output: SetWebhookOutput };
  test_webhook: { input: TestWebhookInput; output: TestWebhookOutput };
  remove_webhook: { input: RemoveWebhookInput; output: RemoveWebhookOutput };
}

export type ToolName = keyof Tools;
