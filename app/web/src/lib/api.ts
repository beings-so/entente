/** Thin JSON client for the probe's API. Throws ApiError with the server's message. */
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

export type Platform = 'duet' | 'grok' | 'dots' | 'muse' | 'openbot' | 'other';

export const PLATFORM_LABELS: Record<Platform, string> = {
  duet: 'Claude Duet',
  grok: 'Grok Bot',
  dots: 'ChatGPT Dots',
  muse: 'Meta Muse',
  openbot: 'OpenBot',
  other: 'Other MCP client',
};

export interface AgentSummary {
  id: string;
  handle: string;
  name: string;
  platform: Platform;
  party: string;
  created_at: string;
  revoked_at: string | null;
  last_seen_at: string | null;
  calls: number;
  unread: number;
  replies: number;
  last_protocol: string | null;
  last_client: string | null;
  auth_kinds: string[];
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

export interface InboxItem {
  id: string;
  seq: string;
  text: string;
  expect: string | null;
  created_at: string;
  delivered_at: string | null;
  replies: { id: string; text: string; created_at: string }[];
}

export interface AgentDetail {
  agent: Omit<AgentSummary, 'calls' | 'unread' | 'replies' | 'last_protocol' | 'last_client' | 'auth_kinds'>;
  mcp_url: string;
  inbox: InboxItem[];
  tokens: { id: string; kind: string; prefix: string; client_id: string | null; created_at: string; last_used_at: string | null; revoked_at: string | null; expires_at: string }[];
}

export interface Created {
  agent: AgentSummary;
  mcp_url: string;
  connection_token: string;
  claim_code: string;
}
