import type { NextFunction, Request, Response } from 'express';
import type { Store } from './store.js';
import { CLIENT_INFO_META_KEY, PROTOCOL_VERSION_META_KEY } from '@modelcontextprotocol/server';

/**
 * Records every request to the MCP endpoint, the OAuth endpoints and the
 * discovery documents. It shows, per platform, which discovery it does, how
 * it authenticates, which protocol version it speaks, and whether it calls
 * tools in background runs: what an owner needs to see why an agent does not
 * connect.
 *
 * Never logged: IP addresses, tokens, codes, secrets, PKCE verifiers.
 */
const MAX_DETAIL = 2000;

function truncate(value: unknown): unknown {
  const text = JSON.stringify(value);
  if (text === undefined || text.length <= MAX_DETAIL) return value;
  return `${text.slice(0, MAX_DETAIL)}… (${text.length} chars)`;
}

interface RpcSummary {
  method: string | null;
  tool: string | null;
  protocolVersion: string | null;
  clientName: string | null;
  clientVersion: string | null;
  detail: unknown;
}

function summarizeRpc(body: unknown): RpcSummary {
  const messages = Array.isArray(body) ? body : body && typeof body === 'object' ? [body] : [];
  const first = messages[0] as { method?: string; params?: Record<string, unknown>; id?: unknown } | undefined;
  const params = first?.params ?? {};
  const meta = (params._meta ?? {}) as Record<string, unknown>;
  const clientInfo = (params.clientInfo ?? meta[CLIENT_INFO_META_KEY]) as { name?: string; version?: string } | undefined;
  const version = (params.protocolVersion ?? meta[PROTOCOL_VERSION_META_KEY]) as string | undefined;
  return {
    method: messages.map((m) => (m as { method?: string }).method ?? 'response').join(',') || null,
    tool: first?.method === 'tools/call' && typeof params.name === 'string' ? params.name : null,
    protocolVersion: version ?? null,
    clientName: clientInfo?.name ?? null,
    clientVersion: clientInfo?.version ?? null,
    detail: messages.map((m) => {
      const msg = m as { id?: unknown; method?: string; params?: Record<string, unknown> };
      const p = msg.params ?? {};
      return {
        id: msg.id ?? null,
        method: msg.method ?? null,
        ...(msg.method === 'tools/call' ? { tool: p.name, arguments: truncate(p.arguments) } : {}),
        ...(p.capabilities ? { capabilities: p.capabilities } : {}),
        ...(p._meta ? { meta_keys: Object.keys(p._meta as object) } : {}),
      };
    }),
  };
}

/** Query and body fields that are safe to keep for OAuth requests. Everything else is dropped. */
const OAUTH_SAFE_FIELDS = [
  'response_type', 'client_id', 'redirect_uri', 'code_challenge_method', 'scope', 'resource', 'grant_type',
  'token_endpoint_auth_method', 'client_name', 'grant_types', 'response_types', 'redirect_uris', 'decision',
];

function pick(source: unknown): Record<string, unknown> {
  if (!source || typeof source !== 'object') return {};
  const out: Record<string, unknown> = {};
  for (const key of OAUTH_SAFE_FIELDS) {
    const v = (source as Record<string, unknown>)[key];
    if (v !== undefined) out[key] = truncate(v);
  }
  return out;
}

export function callLog(store: Store) {
  return (req: Request, res: Response, next: NextFunction) => {
    const started = performance.now();
    res.on('finish', () => {
      // req.path is relative to the mount point; the original URL is not.
      const rawPath = req.originalUrl.split('?')[0] ?? req.originalUrl;
      // The consent request id is a one-time secret: keep the route, not the id.
      const pathname = rawPath.replace(/^\/api\/consent\/[^/]+/, '/api/consent/:id');
      const isMcp = pathname === '/mcp';
      // An A2A call to a hosted agent: never its body, which carries the message.
      const isA2a = pathname.startsWith('/a/');
      const rpc = isMcp ? summarizeRpc(req.body) : null;
      const authHeader = req.headers.authorization ?? '';
      const authInfo = (req as Request & { auth?: { extra?: Record<string, unknown> } }).auth;
      const auth = authInfo?.extra?.authKind
        ? String(authInfo.extra.authKind)
        : /^bearer\s/i.test(authHeader)
          ? 'invalid'
          : /^basic\s/i.test(authHeader)
            ? 'basic'
            : 'none';
      const agentId = (authInfo?.extra?.agentId as string | undefined) ?? (res.locals.agentId as string | undefined) ?? null;

      const detail = isMcp
        ? {
            rpc: rpc?.detail,
            accept: req.headers.accept ?? null,
            session_header: Boolean(req.headers['mcp-session-id']),
            ...(res.statusCode === 401 ? { www_authenticate: res.getHeader('www-authenticate') ?? null } : {}),
          }
        : isA2a
          ? {
              a2a_version: (req.headers['a2a-version'] as string | undefined) ?? null,
              entente: res.locals.entente ?? null,
              rpc_error: res.locals.rpcError ?? null,
            }
          : {
              query: pick(req.query),
              body: pick(req.body),
              client_name: res.locals.clientName ?? null,
              oauth_error: res.locals.oauthError ?? null,
              redirect: res.statusCode >= 300 && res.statusCode < 400 ? redirectSummary(res.getHeader('location')) : null,
            };

      store
        .logCall({
          agent_id: agentId,
          http_method: req.method,
          path: pathname,
          status: res.statusCode,
          duration_ms: Math.round(performance.now() - started),
          auth,
          protocol_version: (req.headers['mcp-protocol-version'] as string | undefined) ?? rpc?.protocolVersion ?? null,
          rpc_method: rpc?.method ?? (res.locals.rpcMethod as string | undefined) ?? null,
          tool: rpc?.tool ?? null,
          client_name: rpc?.clientName ?? (res.locals.clientName as string | undefined) ?? null,
          client_version: rpc?.clientVersion ?? null,
          user_agent: req.headers['user-agent']?.slice(0, 300) ?? null,
          origin: (req.headers.origin as string | undefined) ?? null,
          detail,
        })
        .catch((err) => console.error('call log failed', err));

      if (agentId && (isMcp || isA2a) && res.statusCode < 400) store.touchAgent(agentId).catch(() => {});
    });
    next();
  };
}

/** Keeps where a redirect goes, without its code or state. */
function redirectSummary(location: unknown): string | null {
  if (typeof location !== 'string') return null;
  try {
    const url = new URL(location, 'http://local');
    const keys = [...url.searchParams.keys()];
    const error = url.searchParams.get('error');
    return `${url.origin === 'http://local' ? '' : url.origin}${url.pathname}${keys.length ? ` (${keys.join(', ')})` : ''}${error ? ` error=${error}` : ''}`;
  } catch {
    return null;
  }
}
