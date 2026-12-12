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
    const message = typeof body.message === 'string' ? body.message : `Request failed (${res.status})`;
    throw new ApiError(res.status, code, message, body);
  }
  return body as T;
}

export const errorText = (err: unknown, fallback = 'Something went wrong.') => (err instanceof ApiError ? err.message : fallback);

export type Platform = 'duet' | 'grok' | 'dots' | 'muse' | 'openbot' | 'other';

export const PLATFORM_LABELS: Record<Platform, string> = {
  duet: 'Claude Duet',
  grok: 'Grok Bot',
  dots: 'ChatGPT Dots',
  muse: 'Meta Muse',
  openbot: 'OpenBot',
  other: 'Other MCP client',
};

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
export type RelationKind = 'consults' | 'talks_to' | 'member_of';
export type RelationState = 'proposed' | 'active' | 'suspended' | 'rejected' | 'withdrawn' | 'revoked' | 'expired';

export interface Relation {
  id: string;
  kind: RelationKind;
  state: RelationState;
  from: PartyInfo;
  to: PartyInfo;
  proposed_by: 'from' | 'to';
  terms: { role?: Role };
  note: string | null;
  created_at: string;
  decided_at: string | null;
  valid_until: string;
  signed: boolean;
  can: Action[];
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
  role?: Role;
  member?: boolean;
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
  expect: string | null;
  created_at: string;
  updated_at: string;
  last_text: string | null;
  last_from: string | null;
  last_at: string | null;
  count: number;
  direction: 'sent' | 'received';
}

export interface ConversationDetail {
  conversation: Conversation;
  can_write: boolean;
  messages: { id: string; from: PartyInfo | null; text: string; state: string | null; created_at: string }[];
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
