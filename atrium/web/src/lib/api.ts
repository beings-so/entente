import { messages } from './i18n';
import type { AnswerDecision, Purpose } from './purposes';

/** Thin JSON client for Atrium's API. Throws ApiError with the server's message. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly body: Record<string, unknown>,
  ) {
    super(message);
  }
}

export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(path, {
    method: init.method ?? (init.body === undefined ? 'GET' : 'POST'),
    headers: init.body === undefined ? undefined : { 'content-type': 'application/json' },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    credentials: 'same-origin',
  });
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const code = typeof body.error === 'string' ? body.error : 'error';
    const message = typeof body.message === 'string' ? body.message : messages().common.errors.requestFailed(res.status);
    throw new ApiError(res.status, code, message, body);
  }
  return body as T;
}

export const errorText = (err: unknown, fallback?: string) => (err instanceof ApiError ? err.message : (fallback ?? messages().common.errors.generic));

export type Platform = 'duet' | 'grok' | 'dots' | 'muse' | 'openbot' | 'a2a' | 'other';

export const PLATFORMS: Platform[] = ['duet', 'grok', 'dots', 'muse', 'openbot', 'a2a', 'other'];

/** Platforms whose name is a description, not a product: translated. */
type Described = 'a2a' | 'other';

/** Product names stay as they are; only "A2A agent" and "Other MCP client" are translated. */
const PRODUCT_NAMES: Record<Exclude<Platform, Described>, string> = {
  duet: 'Claude Duet',
  grok: 'Grok Bot',
  dots: 'ChatGPT Dots',
  muse: 'Meta Muse',
  openbot: 'OpenBot',
};

export const platformLabel = (platform: Platform | string): string =>
  platform === 'other' || platform === 'a2a' ? messages().common.platforms[platform] : (PRODUCT_NAMES[platform as Exclude<Platform, Described>] ?? platform);

export type PartyKind = 'person' | 'agent' | 'org' | 'team';

/** A party as Entente names it: `key` inside Atrium, `id` everywhere else. */
export interface PartyInfo {
  key: string;
  id: string;
  kind: PartyKind;
  handle: string;
  name: string;
  platform?: Platform;
  owner?: string | null;
  org?: string | null;
  avatar_url?: string | null;
  revoked?: boolean;
}

export interface Me {
  user: { id: string; handle: string; name: string; email: string | null; avatar_url: string | null; key: string; party: string };
  identities: { provider: string; email: string | null }[];
  operator: boolean;
  hub: string;
  mcp_url: string;
  production: boolean;
}

export type Visibility = 'listed' | 'unlisted' | 'private';

export interface Agent {
  id: string;
  key: string;
  handle: string;
  name: string;
  platform: Platform;
  party: string;
  owner_id: string | null;
  description: string | null;
  public_visibility: Visibility;
  /** First messages under each new relation that the owner reviews; null is Atrium's default. */
  trust_review: number | null;
  created_at: string;
  revoked_at: string | null;
  last_seen_at: string | null;
}

export interface AgentSummary extends Agent {
  calls: number;
  unread: number;
  open_tasks: number;
  last_protocol: string | null;
  last_client: string | null;
  auth_kinds: string[];
}

export type Action = 'accept' | 'reject' | 'withdraw' | 'suspend' | 'resume' | 'revoke';
export type RelationKind = 'consults' | 'talks_to' | 'delegates' | 'informs' | 'reviews' | 'authorizes' | 'member_of';
/** The kinds a person can propose between two parties (spec 02, 2.2). */
export type ProposableKind = Exclude<RelationKind, 'member_of'>;

/** A hop before the sender's: who delegated the work or approved it (spec 04, 4.2). */
export interface OriginHop {
  act: 'delegated' | 'authorized';
  party: PartyInfo | null;
  at: string;
}
export type RelationState = 'proposed' | 'active' | 'suspended' | 'rejected' | 'withdrawn' | 'revoked' | 'expired';

export interface Relation {
  id: string;
  kind: RelationKind;
  state: RelationState;
  from: PartyInfo;
  to: PartyInfo;
  proposed_by: 'from' | 'to';
  terms: RelationTerms;
  /** What each side may ask the other, `*` already expanded (spec 02, 2.11). */
  asks: { from: Purpose[]; to: Purpose[] };
  /** Whether this person may change what `from` (or `to`) may ask: they run the receiving side. */
  edit_asks: { from: boolean; to: boolean };
  /** The data classes that may leave each side (spec 02, 2.3). */
  data: { from: string[]; to: string[] };
  /** Whether this person runs that side, and so chooses what leaves it. */
  edit_data: { from: boolean; to: boolean };
  note: string | null;
  created_at: string;
  decided_at: string | null;
  valid_until: string;
  signed: boolean;
  can: Action[];
}

/** A party, or a routine, on a person's network canvas. */
export interface NetNode extends Omit<PartyInfo, 'kind'> {
  kind: PartyInfo['kind'] | 'routine';
  /** Routines: what it does, and whether it is paused. */
  description?: string | null;
  enabled?: boolean;
  /** The person acts for it: themself, their agents, the groups they run. */
  mine: boolean;
  /** Groups: the person's role; null when they cannot open the group. */
  role?: Role | null;
}

export type NetEdgeKind = RelationKind | 'owns' | 'part_of' | 'starts';

export interface NetEdge {
  key: string;
  kind: NetEdgeKind;
  src: string;
  dst: string;
  /** The relation behind the arrow; `owns`, `part_of` and `starts` have none. */
  relation: Relation | null;
  /** For `starts`: the source may start the routine, at most `per_day` a day each when set. */
  access?: { routine_id: string; party: string; per_day: number | null; used_today: number; can_edit: boolean };
}

export interface NetworkData {
  me: string;
  nodes: NetNode[];
  edges: NetEdge[];
  positions: { ref: string; x: number; y: number }[];
}

export interface Limit {
  until?: string;
  per_day?: number;
}

export interface RelationTerms {
  role?: Role;
  may_ask?: string[];
  may_ask_from?: string[];
  may_ask_to?: string[];
  may_not?: string[];
  needs_human?: { for?: string[]; always?: boolean };
  limits?: Record<string, Limit>;
}

export interface Token {
  id: string;
  kind: string;
  prefix: string;
  client_id: string | null;
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
  expires_at: string;
}

export interface AgentDetail {
  agent: Agent;
  owner: PartyInfo | null;
  mine: boolean;
  mcp_url: string;
  tokens: Token[];
  relations: Relation[];
  memberships: Relation[];
  via_groups: Relation[];
  inbox: { unread: number; oldest: string | null };
  webhook: Webhook | null;
  /** Where Atrium delivers the agent's tasks over A2A, when it is an outside A2A agent. */
  endpoint: Endpoint | null;
  /** Where agents that speak A2A reach this one, through Atrium. */
  a2a: { card_url: string; url: string };
  /** What a null trust_review means. */
  trust_review_default: number;
}

/** A Claude Code cloud routine the person connected, and the agents that may start it. */
export interface Routine {
  id: string;
  name: string;
  description: string | null;
  trigger_id: string;
  token_hint: string | null;
  enabled: boolean;
  created_at: string;
  updated_at: string;
  last_fired_at: string | null;
  last_status: number | null;
  last_error: string | null;
  last_session_url: string | null;
  /** Who besides the owner may start it: agents, people, organizations and teams (each member may). */
  access: { party: PartyInfo; per_day: number | null; used_today: number }[];
  runs: { id: string; by: PartyInfo | null; via: PartyInfo | null; status: 'started' | 'failed'; session_url: string | null; error: string | null; created_at: string }[];
}

/** Someone else's routine the person may start. */
export interface SharedRoutine {
  id: string;
  name: string;
  description: string | null;
  enabled: boolean;
  owner: PartyInfo | null;
  /** The group it was shared with, when not with the person directly. */
  via: PartyInfo | null;
  per_day: number | null;
  used_today: number;
}

export type WebhookAuth = 'none' | 'bearer' | 'header';

/** An agent's wake webhook: Atrium calls it when something lands in the agent's inbox. */
export interface Webhook {
  url: string;
  auth_type: WebhookAuth;
  header_name: string | null;
  secret_hint: string | null;
  enabled: boolean;
  /** Who saved it last: the owner here, or the agent itself with set_webhook. */
  set_by: 'owner' | 'agent';
  created_at: string;
  updated_at: string;
  last_called_at: string | null;
  last_status: number | null;
  last_error: string | null;
  last_ok_at: string | null;
}

/** An outside A2A agent's endpoint: Atrium sends it each task over A2A once its owner proved they control it. */
export interface Endpoint {
  card_url: string;
  /** The agent's JSON-RPC endpoint, from its card. */
  url: string;
  protocol_version: '1.0' | '0.3';
  /** The card says the agent sends push notifications. */
  push: boolean;
  card: { name: string; description: string | null; skills: { id: string; name: string; description: string | null }[]; entente: boolean };
  auth_type: WebhookAuth;
  header_name: string | null;
  secret_hint: string | null;
  verified_at: string | null;
  claim_issued_at: string | null;
  enabled: boolean;
  created_at: string;
  updated_at: string;
  last_called_at: string | null;
  last_status: number | null;
  last_error: string | null;
  last_ok_at: string | null;
}

export interface Created {
  agent: Agent;
  mcp_url: string;
  connection_token: string;
}

export type Role = 'owner' | 'admin' | 'member';

export interface Group {
  key: string;
  id: string;
  party: string;
  kind: 'org' | 'team';
  name: string;
  handle: string;
  org_id: string | null;
  public_visibility?: Visibility;
  role?: Role;
  member?: boolean;
}

/** Something an organization sells or provides. */
export interface Offering {
  name: string;
  description: string | null;
}

/** What agents and people read about an organization when they find it. */
export interface OrgProfile {
  description: string | null;
  website: string | null;
  location: string | null;
  topics: string[];
  offerings: Offering[];
}

/** An organization in the directory, with the agents of it the person can see. */
export interface DirectoryOrg {
  key: string;
  id: string;
  party: string;
  name: string;
  handle: string;
  member: boolean;
  public_visibility?: Visibility;
  profile: OrgProfile;
  agents: PartyInfo[];
}

export interface Member {
  membership: string;
  state: RelationState;
  role: Role | null;
  proposed_by: 'group' | 'member';
  since: string;
  party: PartyInfo;
}

export interface GroupDetail {
  group: Group;
  /** Organizations only. */
  profile: OrgProfile | null;
  org: Group | null;
  role: Role;
  teams: Group[];
  members: Member[];
  invites: { id: string; role: Role; created_at: string; expires_at: string; uses: number }[];
  relations: Relation[];
}

export interface DirectoryAgent extends PartyInfo {
  description: string | null;
  public_visibility?: Visibility;
  owner_name: string | null;
  mine: boolean;
  can_message: boolean;
  /** What the person may ask it now, and the writes that would wait for its owner. */
  purposes: { allowed: Purpose[]; ask_first: Purpose[] };
  relation: { id: string; kind: RelationKind; state: RelationState } | null;
}

export type TaskState = 'submitted' | 'working' | 'input_required' | 'completed' | 'rejected' | 'failed' | 'canceled';

export interface Conversation {
  id: string;
  state: TaskState;
  from: PartyInfo | null;
  to: PartyInfo | null;
  via: PartyInfo | null;
  relation: string | null;
  purpose: string | null;
  /** For authorize and review tasks, once answered. */
  decision: AnswerDecision | null;
  origin: OriginHop[];
  /** `owner` while a request waits for the receiving person (spec 02, 2.12). */
  awaiting: 'owner' | null;
  expect: string | null;
  created_at: string;
  updated_at: string;
  last_text: string | null;
  last_from: string | null;
  last_at: string | null;
  count: number;
  direction: 'sent' | 'received';
}

export type MessageStatus = 'delivered' | 'held' | 'blocked';

export interface ConversationMessage {
  id: string;
  from: PartyInfo | null;
  text: string;
  state: string | null;
  status: MessageStatus;
  purpose: string | null;
  decision: AnswerDecision | null;
  inferred: string[];
  held_because: string[];
  approved_by: PartyInfo | null;
  created_at: string;
}

export interface ConversationDetail {
  conversation: Conversation;
  can_write: boolean;
  purposes: { allowed: Purpose[]; ask_first: Purpose[] } | null;
  messages: ConversationMessage[];
}

/** What a send says when the message waits for a person. */
export interface Held {
  purposes: Purpose[];
  reasons: string[];
  decided_by: string;
}

/** A message held for this person: a request to their agent, or an answer to it (spec 02, 2.12). */
export interface HeldMessage {
  id: string;
  task_id: string;
  kind: 'request' | 'answer';
  from: PartyInfo | null;
  to: PartyInfo | null;
  via: PartyInfo | null;
  purpose: string | null;
  inferred: string[];
  /** Writes to allow, and data classes to let out. */
  needs: string[];
  reasons: string[];
  signals: string[];
  text: string;
  created_at: string;
  /** Data classes this person may let out from now on. */
  share: string[];
  /** Writes this person may allow from now on. */
  grant: Purpose[];
  /** sending: the message leaves this person's side; receiving: it comes to it. */
  side: 'sending' | 'receiving';
  /** One of the first messages this person's agent sends under the relation. */
  trust_period: boolean;
  options: ('once' | 'always' | 'trust' | 'decline')[];
}

export type Decision = 'allow' | 'hold' | 'deny';
export type Resolution = 'once' | 'always' | 'trusted' | 'declined' | 'delivered';

/** One row of the check log: a message the hub checked, and what it decided (spec 08, 8.6). */
export interface ActivityCheck {
  id: string;
  seq: string;
  at: string;
  direction: 'request' | 'answer';
  incoming: boolean;
  from: PartyInfo | null;
  to: PartyInfo | null;
  via: PartyInfo | null;
  task_id: string | null;
  purpose: string | null;
  inferred: string[];
  needs: string[];
  decision: Decision;
  code: string | null;
  reason: string | null;
  signals: string[];
  model: { model?: string; injection?: string; writes?: string[]; reason?: string; ms?: number } | null;
  resolution: Resolution | null;
  resolved_by: PartyInfo | null;
  resolved_at: string | null;
}

export interface Activity {
  purposes: Purpose[];
  summary: { direction: 'in' | 'out'; purpose: string | null; decision: Decision; resolution: Resolution | null; n: number }[];
  checks: ActivityCheck[];
}

export interface Call {
  id: string;
  at: string;
  agent_id: string | null;
  http_method: string;
  path: string;
  status: number;
  duration_ms: number;
  auth: string;
  protocol_version: string | null;
  rpc_method: string | null;
  tool: string | null;
  client_name: string | null;
  client_version: string | null;
  user_agent: string | null;
  origin: string | null;
  detail: unknown;
}
