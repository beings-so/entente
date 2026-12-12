import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createHash, randomBytes } from 'node:crypto';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { loadConfig } from '../src/config.js';
import { openDb, type Db } from '../src/db.js';
import { createApp } from '../src/app.js';

/**
 * End to end, over real HTTP: an admin creates an agent, the agent connects
 * with a connection token and with OAuth, reads its inbox and replies, and
 * every step shows up in the call log.
 */
let server: Server;
let db: Db;
let base: string;
let cookie = '';
let closeApp: () => Promise<void>;
const CIMD_URL = 'https://client.example/atrium-test.json';

async function freePort(): Promise<number> {
  const s = createServer();
  await new Promise<void>((r) => s.listen(0, '127.0.0.1', r));
  const { port } = s.address() as AddressInfo;
  await new Promise((r) => s.close(r));
  return port;
}

beforeAll(async () => {
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  const config = loadConfig({ PORT: String(port), PUBLIC_URL: base, ADMIN_KEY: 'test-admin-key', SESSION_SECRET: 'test-session-secret-test-session-secret' });
  db = await openDb({});
  const built = createApp(config, db, {
    fetchMetadata: async (url) => {
      if (url.href !== CIMD_URL) throw new Error('unexpected metadata fetch');
      return { client_id: CIMD_URL, client_name: 'CIMD Test Client', redirect_uris: ['https://client.example/callback'], token_endpoint_auth_method: 'none' };
    },
  });
  closeApp = built.close;
  server = built.app.listen(port, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));

  const login = await fetch(`${base}/api/admin/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key: 'test-admin-key' }) });
  expect(login.status).toBe(200);
  cookie = login.headers.get('set-cookie')!.split(';')[0]!;
});

afterAll(async () => {
  await new Promise((r) => server.close(r));
  await closeApp();
  await db.close();
});

const admin = (path: string, init: RequestInit = {}) =>
  fetch(`${base}${path}`, { ...init, headers: { 'content-type': 'application/json', cookie, ...(init.headers ?? {}) } });

async function createAgent(name: string, platform: string) {
  const res = await admin('/api/agents', { method: 'POST', body: JSON.stringify({ name, platform }) });
  expect(res.status).toBe(201);
  return (await res.json()) as { agent: { id: string; handle: string; party: string }; connection_token: string; claim_code: string; mcp_url: string };
}

async function mcpClient(token: string) {
  const client = new Client({ name: 'probe-test', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
  return client;
}

function structured(result: unknown) {
  return (result as { structuredContent: Record<string, any> }).structuredContent;
}

describe('admin', () => {
  it('refuses without a session and with a wrong key', async () => {
    expect((await fetch(`${base}/api/agents`)).status).toBe(401);
    const wrong = await fetch(`${base}/api/admin/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key: 'nope' }) });
    expect(wrong.status).toBe(401);
  });

  it('creates agents with unique handles', async () => {
    const a = await createAgent('Ana Duet', 'duet');
    const b = await createAgent('Ana Duet', 'duet');
    expect(a.agent.handle).toBe('ana-duet');
    expect(b.agent.handle).toBe('ana-duet-2');
    expect(a.connection_token).toMatch(/^atr_[0-9A-Za-z]{32}$/);
    expect(a.claim_code).toMatch(/^[2-9A-Z]{4}-[2-9A-Z]{4}$/);
    expect(a.agent.party).toBe(`agent:ana-duet@127.0.0.1:${new URL(base).port}`);
  });
});

describe('MCP with a connection token', () => {
  it('answers 401 with a pointer to the resource metadata', async () => {
    const res = await fetch(`${base}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: '{}' });
    expect(res.status).toBe(401);
    expect(res.headers.get('www-authenticate')).toContain(`resource_metadata="${base}/.well-known/oauth-protected-resource/mcp"`);
  });

  it('runs whoami, check_inbox and reply, and logs them', async () => {
    const { agent, connection_token } = await createAgent('Bruno Grok', 'grok');
    const client = await mcpClient(connection_token);

    const tools = await client.listTools();
    expect(tools.tools.map((t) => t.name).sort()).toEqual(['check_inbox', 'reply', 'whoami']);

    const who = structured(await client.callTool({ name: 'whoami', arguments: {} }));
    expect(who.agent.id).toBe(agent.party);
    expect(who.inbox.unread).toBe(0);

    const queued = await admin(`/api/agents/${agent.id}/inbox`, { method: 'POST', body: '{}' });
    const { item } = (await queued.json()) as { item: { id: string; expect: string } };

    const inbox = structured(await client.callTool({ name: 'check_inbox', arguments: {} }));
    expect(inbox.items).toHaveLength(1);
    expect(inbox.items[0].untrusted).toBe(true);
    expect(inbox.items[0].content.text).toContain(item.expect);

    const again = structured(await client.callTool({ name: 'check_inbox', arguments: { cursor: inbox.next_cursor } }));
    expect(again.items).toHaveLength(0);

    const replied = structured(await client.callTool({ name: 'reply', arguments: { item_id: item.id, text: item.expect } }));
    expect(replied.ok).toBe(true);

    const wrong = await client.callTool({ name: 'reply', arguments: { item_id: 'msg_nope', text: 'x' } });
    expect(wrong.isError).toBe(true);
    await client.close();

    const detail = (await (await admin(`/api/agents/${agent.id}`)).json()) as { inbox: { replies: { text: string }[] }[] };
    expect(detail.inbox[0]!.replies[0]!.text).toBe(item.expect);

    const { calls } = (await (await admin(`/api/calls?agent_id=${agent.id}`)).json()) as { calls: { tool: string | null; auth: string }[] };
    expect(calls.filter((c) => c.tool).map((c) => c.tool)).toEqual(expect.arrayContaining(['whoami', 'check_inbox', 'reply']));
    expect(new Set(calls.map((c) => c.auth))).toEqual(new Set(['token']));
  });

  it('serves 2026-07-28 clients (server/discover, per-request _meta)', async () => {
    const { agent, connection_token } = await createAgent('Modern', 'other');
    const client = new Client({ name: 'modern-client', version: '2.0.0' }, { versionNegotiation: { mode: { pin: '2026-07-28' } } });
    await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${connection_token}` } } }));
    const who = structured(await client.callTool({ name: 'whoami', arguments: {} }));
    expect(who.agent.id).toBe(agent.party);
    await client.close();

    const { calls } = (await (await admin(`/api/calls?agent_id=${agent.id}`)).json()) as { calls: { rpc_method: string | null; protocol_version: string | null; client_name: string | null }[] };
    expect(calls.some((c) => c.rpc_method === 'server/discover')).toBe(true);
    const toolCall = calls.find((c) => c.rpc_method === 'tools/call')!;
    expect(toolCall.protocol_version).toBe('2026-07-28');
    expect(toolCall.client_name).toBe('modern-client');
  });

  it('serves 2025-era clients without sessions', async () => {
    const { connection_token } = await createAgent('Legacy', 'other');
    const post = (body: object, version?: string) =>
      fetch(`${base}/mcp`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${connection_token}`,
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
          ...(version ? { 'mcp-protocol-version': version } : {}),
        },
        body: JSON.stringify(body),
      });
    const init = await post({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'legacy-client', version: '9' } } });
    expect(init.status).toBe(200);
    expect(await init.text()).toContain('2025-06-18');
    const call = await post({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'whoami', arguments: {} } }, '2025-06-18');
    expect(call.status).toBe(200);
    expect(await call.text()).toContain('agent:legacy@');

    const { calls } = (await (await admin('/api/calls?limit=5')).json()) as { calls: { client_name: string | null; protocol_version: string | null }[] };
    expect(calls.some((c) => c.client_name === 'legacy-client' && c.protocol_version === '2025-06-18')).toBe(true);
  });

  it('stops working when the agent is revoked', async () => {
    const { agent, connection_token } = await createAgent('Revoked', 'other');
    await admin(`/api/agents/${agent.id}/revoke`, { method: 'POST' });
    const res = await fetch(`${base}/mcp`, { method: 'POST', headers: { authorization: `Bearer ${connection_token}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: '{}' });
    expect(res.status).toBe(401);
  });
});

describe('OAuth for connectors', () => {
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');

  it('publishes discovery documents', async () => {
    const prm = (await (await fetch(`${base}/.well-known/oauth-protected-resource/mcp`)).json()) as Record<string, unknown>;
    expect(prm.resource).toBe(`${base}/mcp`);
    expect(prm.authorization_servers).toEqual([base]);
    const as = (await (await fetch(`${base}/.well-known/oauth-authorization-server`)).json()) as Record<string, unknown>;
    expect(as.code_challenge_methods_supported).toEqual(['S256']);
    expect(as.client_id_metadata_document_supported).toBe(true);
  });

  async function authorize(clientId: string, redirectUri: string) {
    const url = new URL(`${base}/oauth/authorize`);
    for (const [k, v] of Object.entries({ response_type: 'code', client_id: clientId, redirect_uri: redirectUri, code_challenge: challenge, code_challenge_method: 'S256', state: 'xyz', resource: `${base}/mcp`, scope: 'atrium' })) {
      url.searchParams.set(k, v);
    }
    const res = await fetch(url, { redirect: 'manual' });
    expect(res.status).toBe(302);
    const location = new URL(res.headers.get('location')!, base);
    expect(location.pathname).toBe('/consent');
    return location.searchParams.get('request')!;
  }

  const token = (body: Record<string, string>) =>
    fetch(`${base}/oauth/token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body) });

  it('registers, asks for consent, exchanges the code and refreshes', async () => {
    const { agent, claim_code } = await createAgent('Carla Dots', 'dots');
    const reg = await fetch(`${base}/oauth/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client_name: 'Test Connector', redirect_uris: ['http://127.0.0.1:9999/callback'], token_endpoint_auth_method: 'none' }) });
    expect(reg.status).toBe(201);
    const client = (await reg.json()) as { client_id: string };

    // Loopback redirects may change port (RFC 8252).
    const requestId = await authorize(client.client_id, 'http://127.0.0.1:5555/callback');
    const info = (await (await fetch(`${base}/api/consent/${requestId}`)).json()) as { client: { name: string }; attempts_left: number };
    expect(info.client.name).toBe('Test Connector');

    const consent = (body: object) => fetch(`${base}/api/consent/${requestId}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const bad = await consent({ decision: 'approve', claim_code: 'AAAA-AAAA' });
    expect(bad.status).toBe(400);
    expect(((await bad.json()) as { attempts_left: number }).attempts_left).toBe(4);

    const ok = await consent({ decision: 'approve', claim_code: claim_code.toLowerCase().replace('-', '') });
    expect(ok.status).toBe(200);
    const redirect = new URL(((await ok.json()) as { redirect: string }).redirect);
    expect(redirect.origin).toBe('http://127.0.0.1:5555');
    expect(redirect.searchParams.get('state')).toBe('xyz');
    expect(redirect.searchParams.get('iss')).toBe(base);
    const code = redirect.searchParams.get('code')!;

    const wrongVerifier = await token({ grant_type: 'authorization_code', code, client_id: client.client_id, code_verifier: 'x'.repeat(43), redirect_uri: 'http://127.0.0.1:5555/callback' });
    expect(wrongVerifier.status).toBe(400);
    // The failed attempt consumed the code: codes are single use.
    const reused = await token({ grant_type: 'authorization_code', code, client_id: client.client_id, code_verifier: verifier, redirect_uri: 'http://127.0.0.1:5555/callback' });
    expect(((await reused.json()) as { error: string }).error).toBe('invalid_grant');

    // A fresh round trip succeeds.
    const requestId2 = await authorize(client.client_id, 'http://127.0.0.1:9999/callback');
    const ok2 = await fetch(`${base}/api/consent/${requestId2}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ decision: 'approve', claim_code }) });
    const code2 = new URL(((await ok2.json()) as { redirect: string }).redirect).searchParams.get('code')!;
    const exchanged = await token({ grant_type: 'authorization_code', code: code2, client_id: client.client_id, code_verifier: verifier, redirect_uri: 'http://127.0.0.1:9999/callback', resource: `${base}/mcp` });
    expect(exchanged.status).toBe(200);
    expect(exchanged.headers.get('cache-control')).toBe('no-store');
    const tokens = (await exchanged.json()) as { access_token: string; refresh_token: string; token_type: string };
    expect(tokens.token_type).toBe('Bearer');

    const mcp = await mcpClient(tokens.access_token);
    const who = structured(await mcp.callTool({ name: 'whoami', arguments: {} }));
    expect(who.agent.id).toBe(agent.party);
    await mcp.close();

    const refreshed = await token({ grant_type: 'refresh_token', refresh_token: tokens.refresh_token, client_id: client.client_id });
    expect(refreshed.status).toBe(200);
    const next = (await refreshed.json()) as { access_token: string; refresh_token: string };

    // Reusing the rotated refresh token ends the family, including the new tokens.
    const replay = await token({ grant_type: 'refresh_token', refresh_token: tokens.refresh_token, client_id: client.client_id });
    expect(replay.status).toBe(400);
    const afterReplay = await token({ grant_type: 'refresh_token', refresh_token: next.refresh_token, client_id: client.client_id });
    expect(afterReplay.status).toBe(400);
    const accessAfter = await fetch(`${base}/mcp`, { method: 'POST', headers: { authorization: `Bearer ${next.access_token}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: '{}' });
    expect(accessAfter.status).toBe(401);
  });

  it('accepts a client metadata document as client_id', async () => {
    const { claim_code } = await createAgent('Diego Muse', 'muse');
    const requestId = await authorize(CIMD_URL, 'https://client.example/callback');
    const info = (await (await fetch(`${base}/api/consent/${requestId}`)).json()) as { client: { name: string; kind: string } };
    expect(info.client).toMatchObject({ name: 'CIMD Test Client', kind: 'cimd' });
    const ok = await fetch(`${base}/api/consent/${requestId}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ decision: 'approve', claim_code }) });
    const code = new URL(((await ok.json()) as { redirect: string }).redirect).searchParams.get('code')!;
    const exchanged = await token({ grant_type: 'authorization_code', code, client_id: CIMD_URL, code_verifier: verifier });
    expect(exchanged.status).toBe(200);
  });

  it('never redirects to an unregistered address', async () => {
    const reg = await fetch(`${base}/oauth/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ redirect_uris: ['https://good.example/cb'], token_endpoint_auth_method: 'none' }) });
    const { client_id } = (await reg.json()) as { client_id: string };
    const url = new URL(`${base}/oauth/authorize`);
    url.search = new URLSearchParams({ response_type: 'code', client_id, redirect_uri: 'https://evil.example/cb', code_challenge: challenge, code_challenge_method: 'S256' }).toString();
    const res = await fetch(url, { redirect: 'manual' });
    expect(res.status).toBe(400);
    expect(res.headers.get('location')).toBeNull();
  });

  it('refuses javascript: and plain http redirect URIs at registration', async () => {
    for (const uri of ['javascript:alert(1)', 'http://evil.example/cb']) {
      const reg = await fetch(`${base}/oauth/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ redirect_uris: [uri] }) });
      expect(reg.status).toBe(400);
    }
  });

  it('denies after five wrong claim codes', async () => {
    const reg = await fetch(`${base}/oauth/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ redirect_uris: ['https://good.example/cb'], token_endpoint_auth_method: 'none' }) });
    const { client_id } = (await reg.json()) as { client_id: string };
    const requestId = await authorize(client_id, 'https://good.example/cb');
    let last: Response | undefined;
    for (let i = 0; i < 5; i++) {
      last = await fetch(`${base}/api/consent/${requestId}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ decision: 'approve', claim_code: 'ZZZZ-ZZZZ' }) });
    }
    expect(last!.status).toBe(429);
    expect((await fetch(`${base}/api/consent/${requestId}`)).status).toBe(404);
  });
});

describe('call log', () => {
  it('keeps no secrets', async () => {
    const { calls } = (await (await admin('/api/calls?limit=500')).json()) as { calls: unknown[] };
    const text = JSON.stringify(calls);
    expect(text).not.toMatch(/atr_[0-9A-Za-z]{32}/);
    expect(text).not.toContain('code_verifier');
    expect(text).not.toMatch(/"code":/);
    expect(text).not.toMatch(/\/api\/consent\/(?!:id)/);
  });
});
