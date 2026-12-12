import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHash, randomBytes } from 'node:crypto';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { createAgent, mcpClient, signInAs, startAtrium, structured, tool, type Session } from './helpers.js';

/**
 * Connecting an agent, end to end over real HTTP: a person signs in and
 * creates an agent, the agent connects with a connection token or with
 * OAuth, reads its inbox and answers, and every step shows up in the call log.
 */
const CIMD_URL = 'https://client.example/atrium-test.json';
let atrium: Awaited<ReturnType<typeof startAtrium>>;
let base: string;
let ana: Session;

beforeAll(async () => {
  atrium = await startAtrium(
    { OPERATOR_EMAILS: 'op@example.test' },
    {
      fetchMetadata: async (url) => {
        if (url.href !== CIMD_URL) throw new Error('unexpected metadata fetch');
        return { client_id: CIMD_URL, client_name: 'CIMD Test Client', redirect_uris: ['https://client.example/callback'], token_endpoint_auth_method: 'none' };
      },
    },
  );
  base = atrium.base;
  ana = await signInAs(base, 'Ana');
});

afterAll(() => atrium.close());

describe('agents', () => {
  it('refuses without a session', async () => {
    expect((await fetch(`${base}/api/agents`)).status).toBe(401);
  });

  it('creates agents with unique handles, owned by the person', async () => {
    const a = await createAgent(ana, 'Ana Duet', 'duet');
    const b = await createAgent(ana, 'Ana Duet', 'duet');
    expect(a.agent.handle).toBe('ana-duet');
    expect(b.agent.handle).toBe('ana-duet-2');
    expect(a.connection_token).toMatch(/^atr_[0-9A-Za-z]{32}$/);
    expect(a.agent.party).toBe(`agent:ana-duet@127.0.0.1:${new URL(base).port}`);
    const { agents } = await ana.call('/api/agents');
    expect(agents.map((x: { id: string }) => x.id)).toEqual(expect.arrayContaining([a.agent.id, b.agent.id]));
  });

  it('hides one person\'s agents from another', async () => {
    const a = await createAgent(ana, 'Private');
    const bruno = await signInAs(base, 'Bruno');
    await bruno.call(`/api/agents/${a.agent.id}`, undefined, { status: 404 });
    await bruno.call(`/api/agents/${a.agent.id}/token`, {}, { status: 404 });
    const { agents } = await bruno.call('/api/agents');
    expect(agents).toHaveLength(0);
  });

  it('refuses changes from another site', async () => {
    const res = await ana.fetch('/api/agents', { method: 'POST', headers: { origin: 'https://evil.example' }, body: JSON.stringify({ name: 'x', platform: 'other' }) });
    expect(res.status).toBe(403);
  });
});

describe('MCP with a connection token', () => {
  it('answers 401 with a pointer to the resource metadata', async () => {
    const res = await fetch(`${base}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: '{}' });
    expect(res.status).toBe(401);
    expect(res.headers.get('www-authenticate')).toContain(`resource_metadata="${base}/.well-known/oauth-protected-resource/mcp"`);
  });

  it('runs a probe through check_inbox and reply, and logs it', async () => {
    const { agent, connection_token } = await createAgent(ana, 'Ana Grok', 'grok');
    const client = await mcpClient(base, connection_token);

    const tools = await client.listTools();
    expect(tools.tools.map((t) => t.name).sort()).toEqual(
      ['cancel_task', 'check_inbox', 'find_agents', 'find_orgs', 'get_agent', 'get_org', 'get_task', 'get_webhook', 'list_relations', 'list_routines', 'propose_relation', 'remove_webhook', 'reply', 'run_routine', 'send_message', 'set_webhook', 'test_webhook', 'update_relation', 'whoami'].sort(),
    );

    const who = (await tool(client, 'whoami')).body;
    expect(who.agent).toBe(agent.party);
    expect(who.owner).toMatch(/^person:ana@/);
    expect(who.inbox.unread).toBe(0);

    const probe = await ana.call(`/api/agents/${agent.id}/probe`, {}, { status: 201 });

    const inbox = (await tool(client, 'check_inbox')).body;
    expect(inbox.items).toHaveLength(1);
    expect(inbox.items[0]).toMatchObject({ type: 'task', task_id: probe.task_id, owner_message: true });
    expect(inbox.items[0].content.untrusted).toBe(true);
    expect(inbox.items[0].content.text).toContain(probe.expect);

    // An unanswered task comes back until it is answered.
    expect((await tool(client, 'check_inbox')).body.items).toHaveLength(1);

    const replied = await tool(client, 'reply', { task_id: probe.task_id, text: probe.expect });
    expect(replied.body).toMatchObject({ ok: true, state: 'completed' });
    expect((await tool(client, 'check_inbox')).body.items).toHaveLength(0);

    const wrong = await tool(client, 'reply', { task_id: 'tsk_nope', text: 'x' });
    expect(wrong.error).toBe(true);
    await client.close();

    const thread = await ana.call(`/api/conversations/${probe.task_id}`);
    expect(thread.conversation.state).toBe('completed');
    expect(thread.messages.at(-1).text).toBe(probe.expect);

    const { calls } = await ana.call(`/api/calls?agent_id=${agent.id}`);
    expect(calls.filter((c: { tool: string | null }) => c.tool).map((c: { tool: string }) => c.tool)).toEqual(expect.arrayContaining(['whoami', 'check_inbox', 'reply']));
    expect(new Set(calls.map((c: { auth: string }) => c.auth))).toEqual(new Set(['token']));
  });

  it('accepts the older reply(item_id) shape', async () => {
    const { agent, connection_token } = await createAgent(ana, 'Old Habits');
    const client = await mcpClient(base, connection_token);
    await ana.call(`/api/agents/${agent.id}/probe`, {}, { status: 201 });
    const [item] = (await tool(client, 'check_inbox')).body.items;
    expect((await tool(client, 'reply', { item_id: item.item, text: 'hello' })).body.ok).toBe(true);
    await client.close();
  });

  it('serves 2026-07-28 clients (server/discover, per-request _meta)', async () => {
    const { agent, connection_token } = await createAgent(ana, 'Modern');
    const client = new Client({ name: 'modern-client', version: '2.0.0' }, { versionNegotiation: { mode: { pin: '2026-07-28' } } });
    await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${connection_token}` } } }));
    expect(structured(await client.callTool({ name: 'whoami', arguments: {} })).agent).toBe(agent.party);
    await client.close();

    const { calls } = await ana.call(`/api/calls?agent_id=${agent.id}`);
    expect(calls.some((c: { rpc_method: string }) => c.rpc_method === 'server/discover')).toBe(true);
    const toolCall = calls.find((c: { rpc_method: string }) => c.rpc_method === 'tools/call');
    expect(toolCall.protocol_version).toBe('2026-07-28');
    expect(toolCall.client_name).toBe('modern-client');
  });

  it('serves 2025-era clients without sessions', async () => {
    const { agent, connection_token } = await createAgent(ana, 'Legacy');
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

    const { calls } = await ana.call(`/api/calls?agent_id=${agent.id}`);
    expect(calls.some((c: { client_name: string; protocol_version: string }) => c.client_name === 'legacy-client' && c.protocol_version === '2025-06-18')).toBe(true);
  });

  it('stops working when the agent is revoked', async () => {
    const { agent, connection_token } = await createAgent(ana, 'Revoked');
    await ana.call(`/api/agents/${agent.id}/revoke`, {});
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

  async function authorize(clientId: string, redirectUri: string, resource = `${base}/mcp`) {
    const url = new URL(`${base}/oauth/authorize`);
    for (const [k, v] of Object.entries({ response_type: 'code', client_id: clientId, redirect_uri: redirectUri, code_challenge: challenge, code_challenge_method: 'S256', state: 'xyz', resource, scope: 'atrium' })) {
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

  async function register(redirectUris: string[]) {
    const reg = await fetch(`${base}/oauth/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client_name: 'Test Connector', redirect_uris: redirectUris, token_endpoint_auth_method: 'none' }) });
    expect(reg.status).toBe(201);
    return ((await reg.json()) as { client_id: string }).client_id;
  }

  it('asks for sign-in, binds the connector to the agent the person picks, and refreshes', async () => {
    const { agent } = await createAgent(ana, 'Carla Dots', 'dots');
    const clientId = await register(['http://127.0.0.1:9999/callback']);

    // Loopback redirects may change port (RFC 8252).
    const requestId = await authorize(clientId, 'http://127.0.0.1:5555/callback');
    const anonymous = (await (await fetch(`${base}/api/consent/${requestId}`)).json()) as { signed_in: boolean; client: { name: string } };
    expect(anonymous).toMatchObject({ signed_in: false, client: { name: 'Test Connector' } });
    const unsigned = await fetch(`${base}/api/consent/${requestId}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ decision: 'approve', agent_id: agent.id }) });
    expect(unsigned.status).toBe(401);

    const info = await ana.call(`/api/consent/${requestId}`);
    expect(info.agents.map((a: { id: string }) => a.id)).toContain(agent.id);

    const ok = await ana.call(`/api/consent/${requestId}`, { decision: 'approve', agent_id: agent.id });
    const redirect = new URL(ok.redirect);
    expect(redirect.origin).toBe('http://127.0.0.1:5555');
    expect(redirect.searchParams.get('state')).toBe('xyz');
    expect(redirect.searchParams.get('iss')).toBe(base);
    const code = redirect.searchParams.get('code')!;

    const wrongVerifier = await token({ grant_type: 'authorization_code', code, client_id: clientId, code_verifier: 'x'.repeat(43), redirect_uri: 'http://127.0.0.1:5555/callback' });
    expect(wrongVerifier.status).toBe(400);
    // The failed attempt consumed the code: codes are single use.
    const reused = await token({ grant_type: 'authorization_code', code, client_id: clientId, code_verifier: verifier, redirect_uri: 'http://127.0.0.1:5555/callback' });
    expect(((await reused.json()) as { error: string }).error).toBe('invalid_grant');

    // A fresh round trip succeeds.
    const requestId2 = await authorize(clientId, 'http://127.0.0.1:9999/callback');
    const ok2 = await ana.call(`/api/consent/${requestId2}`, { decision: 'approve', agent_id: agent.id });
    const code2 = new URL(ok2.redirect).searchParams.get('code')!;
    const exchanged = await token({ grant_type: 'authorization_code', code: code2, client_id: clientId, code_verifier: verifier, redirect_uri: 'http://127.0.0.1:9999/callback', resource: `${base}/mcp` });
    expect(exchanged.status).toBe(200);
    expect(exchanged.headers.get('cache-control')).toBe('no-store');
    const tokens = (await exchanged.json()) as { access_token: string; refresh_token: string; token_type: string };
    expect(tokens.token_type).toBe('Bearer');

    const mcp = await mcpClient(base, tokens.access_token);
    expect((await tool(mcp, 'whoami')).body.agent).toBe(agent.party);
    await mcp.close();

    const refreshed = await token({ grant_type: 'refresh_token', refresh_token: tokens.refresh_token, client_id: clientId });
    expect(refreshed.status).toBe(200);
    const next = (await refreshed.json()) as { access_token: string; refresh_token: string };

    // Reusing the rotated refresh token ends the family, including the new tokens.
    const replay = await token({ grant_type: 'refresh_token', refresh_token: tokens.refresh_token, client_id: clientId });
    expect(replay.status).toBe(400);
    const afterReplay = await token({ grant_type: 'refresh_token', refresh_token: next.refresh_token, client_id: clientId });
    expect(afterReplay.status).toBe(400);
    const accessAfter = await fetch(`${base}/mcp`, { method: 'POST', headers: { authorization: `Bearer ${next.access_token}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: '{}' });
    expect(accessAfter.status).toBe(401);
  });

  it('can make a new agent during consent', async () => {
    const clientId = await register(['https://good.example/cb']);
    const requestId = await authorize(clientId, 'https://good.example/cb');
    const ok = await ana.call(`/api/consent/${requestId}`, { decision: 'approve', new_agent: { name: 'Ana Muse', platform: 'muse' } });
    expect(ok.agent.handle).toBe('ana-muse');
    const { agents } = await ana.call('/api/agents');
    expect(agents.some((a: { handle: string }) => a.handle === 'ana-muse')).toBe(true);
  });

  it('refuses an agent the person does not own', async () => {
    const bruno = await signInAs(base, 'Bruno');
    const { agent } = await createAgent(bruno, 'Bruno Bot');
    const clientId = await register(['https://good.example/cb']);
    const requestId = await authorize(clientId, 'https://good.example/cb');
    await ana.call(`/api/consent/${requestId}`, { decision: 'approve', agent_id: agent.id }, { status: 400 });
  });

  it('accepts a client metadata document as client_id', async () => {
    const { agent } = await createAgent(ana, 'Diego Muse', 'muse');
    const requestId = await authorize(CIMD_URL, 'https://client.example/callback');
    const info = await ana.call(`/api/consent/${requestId}`);
    expect(info.client).toMatchObject({ name: 'CIMD Test Client', kind: 'cimd' });
    const ok = await ana.call(`/api/consent/${requestId}`, { decision: 'approve', agent_id: agent.id });
    const code = new URL(ok.redirect).searchParams.get('code')!;
    const exchanged = await token({ grant_type: 'authorization_code', code, client_id: CIMD_URL, code_verifier: verifier });
    expect(exchanged.status).toBe(200);
  });

  it("connects a connector added with an agent's own MCP URL to that agent, without a choice", async () => {
    const { agent, mcp_url, connection_token } = await createAgent(ana, 'Ana Pineapple', 'duet');
    expect(mcp_url).toBe(`${base}/mcp/${agent.id}`);
    expect((await ana.call(`/api/agents/${agent.id}`)).mcp_url).toBe(mcp_url);

    // Discovery: the agent's URL is its own protected resource.
    const challengeRes = await fetch(mcp_url, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: '{}' });
    expect(challengeRes.status).toBe(401);
    const meta = challengeRes.headers.get('www-authenticate')!.match(/resource_metadata="([^"]+)"/)![1]!;
    expect(meta).toBe(`${base}/.well-known/oauth-protected-resource/mcp/${agent.id}`);
    expect(((await (await fetch(meta)).json()) as { resource: string }).resource).toBe(mcp_url);

    const clientId = await register(['https://good.example/cb']);
    const requestId = await authorize(clientId, 'https://good.example/cb', mcp_url);
    const info = await ana.call(`/api/consent/${requestId}`);
    expect(info.for_agent).toMatchObject({ id: agent.id, name: 'Ana Pineapple', mine: true });
    expect(info.agents.map((a: { id: string }) => a.id)).toEqual([agent.id]);

    // Another agent, or a new one, is refused for this connector.
    const { agent: other } = await createAgent(ana, 'Ana Other');
    await ana.call(`/api/consent/${requestId}`, { decision: 'approve', agent_id: other.id }, { status: 400 });
    await ana.call(`/api/consent/${requestId}`, { decision: 'approve', new_agent: { name: 'X', platform: 'duet' } }, { status: 400 });
    const ok = await ana.call(`/api/consent/${requestId}`, { decision: 'approve' });
    expect(ok.agent.id).toBe(agent.id);

    const code = new URL(ok.redirect).searchParams.get('code')!;
    const exchanged = await token({ grant_type: 'authorization_code', code, client_id: clientId, code_verifier: verifier, resource: mcp_url });
    expect(exchanged.status).toBe(200);
    const { access_token } = (await exchanged.json()) as { access_token: string };
    const mcp = await mcpClient(base, access_token, 'atrium-test', mcp_url);
    expect((await tool(mcp, 'whoami')).body.display_name).toBe('Ana Pineapple');
    await mcp.close();

    // The agent's URL takes only that agent's tokens; the shared URL takes any.
    const { connection_token: otherToken } = await ana.call(`/api/agents/${other.id}/token`, {});
    const wrong = await fetch(mcp_url, { method: 'POST', headers: { authorization: `Bearer ${otherToken}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: '{}' });
    expect(wrong.status).toBe(401);
    const shared = await mcpClient(base, connection_token);
    expect((await tool(shared, 'whoami')).body.display_name).toBe('Ana Pineapple');
    await shared.close();
  });

  it("refuses an agent's MCP URL that names nobody, and another owner's agent at consent", async () => {
    const clientId = await register(['https://good.example/cb']);
    const url = new URL(`${base}/oauth/authorize`);
    url.search = new URLSearchParams({ response_type: 'code', client_id: clientId, redirect_uri: 'https://good.example/cb', code_challenge: challenge, code_challenge_method: 'S256', resource: `${base}/mcp/agt_0000000000000000` }).toString();
    const res = await fetch(url, { redirect: 'manual' });
    expect(new URL(res.headers.get('location')!).searchParams.get('error')).toBe('invalid_target');
    expect((await fetch(`${base}/mcp/agt_0000000000000000`, { method: 'POST' })).status).toBe(404);

    const bruno = await signInAs(base, 'Bruno Two');
    const { agent, mcp_url } = await createAgent(bruno, 'Bruno Pineapple');
    const requestId = await authorize(clientId, 'https://good.example/cb', mcp_url);
    const info = await ana.call(`/api/consent/${requestId}`);
    expect(info.for_agent).toMatchObject({ id: agent.id, mine: false });
    expect(info.agents).toEqual([]);
    await ana.call(`/api/consent/${requestId}`, { decision: 'approve', agent_id: agent.id }, { status: 400 });
  });

  it('never redirects to an unregistered address', async () => {
    const clientId = await register(['https://good.example/cb']);
    const url = new URL(`${base}/oauth/authorize`);
    url.search = new URLSearchParams({ response_type: 'code', client_id: clientId, redirect_uri: 'https://evil.example/cb', code_challenge: challenge, code_challenge_method: 'S256' }).toString();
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
});

describe('call log', () => {
  it('is only open to operators, and keeps no secrets', async () => {
    await ana.call('/api/calls?limit=500', undefined, { status: 403 });
    const operator = await signInAs(base, 'Operator', 'op@example.test');
    const { calls } = await operator.call('/api/calls?limit=500');
    expect(calls.length).toBeGreaterThan(10);
    const text = JSON.stringify(calls);
    expect(text).not.toMatch(/atr_[0-9A-Za-z]{32}/);
    expect(text).not.toContain('code_verifier');
    expect(text).not.toMatch(/"code":/);
    expect(text).not.toMatch(/\/api\/consent\/(?!:id)/);
  });
});
