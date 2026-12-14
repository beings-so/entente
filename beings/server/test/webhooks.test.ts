import { once } from 'node:events';
import http from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { checkUrl, isPublicAddress } from '../src/webhooks.js';
import { createAgent, mcpClient, signInAs, startAtrium, tool, type CreatedAgent, type Session } from './helpers.js';

/**
 * Wake webhooks: an agent that can be started from outside (Grok Bot's
 * routines) gets a POST when something lands in its mailbox, and reads it
 * through MCP as usual.
 */

interface Hit {
  headers: http.IncomingHttpHeaders;
  body: any;
}

async function receiver() {
  const hits: Hit[] = [];
  let status = 200;
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      hits.push({ headers: req.headers, body: JSON.parse(raw || '{}') });
      res.statusCode = status;
      res.end('{}');
    });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address() as { port: number };
  return {
    url: `http://127.0.0.1:${port}/hook`,
    hits,
    answer(code: number) {
      status = code;
    },
    close: () => new Promise((r) => server.close(r)),
  };
}

const until = async (check: () => boolean, ms = 2000) => {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error('timed out waiting');
    await new Promise((r) => setTimeout(r, 20));
  }
};

describe('wake webhooks', () => {
  let atrium: Awaited<ReturnType<typeof startAtrium>>;
  let hook: Awaited<ReturnType<typeof receiver>>;
  let bruno: Session, dana: Session;
  let grok: CreatedAgent;

  beforeAll(async () => {
    atrium = await startAtrium({}, { webhooks: { gatherMs: 80, cooldownMs: 0, retryMs: [60], timeoutMs: 2000 } });
    hook = await receiver();
    bruno = await signInAs(atrium.base, 'Bruno', 'bruno@example.test');
    dana = await signInAs(atrium.base, 'Dana', 'dana@example.test');
    grok = await createAgent(bruno, 'Bruno Grok', 'grok');
  });
  afterAll(async () => {
    await atrium.close();
    await hook.close();
  });

  it('saves the webhook and never shows the key again', async () => {
    const { webhook } = await bruno.call(`/api/agents/${grok.agent.id}/webhook`, { url: hook.url, auth_type: 'bearer', secret: 'Authorization: Bearer grok-secret-1234' }, { method: 'PUT' });
    expect(webhook).toMatchObject({ url: hook.url, auth_type: 'bearer', secret_hint: '1234', enabled: true });
    const read = await bruno.call(`/api/agents/${grok.agent.id}/webhook`);
    expect(JSON.stringify(read)).not.toContain('grok-secret');
    expect((await bruno.call(`/api/agents/${grok.agent.id}`)).webhook.secret_hint).toBe('1234');
  });

  it('keeps the saved key when only the URL changes', async () => {
    await bruno.call(`/api/agents/${grok.agent.id}/webhook`, { url: `${hook.url}?v=2`, auth_type: 'bearer' }, { method: 'PUT' });
    await bruno.call(`/api/agents/${grok.agent.id}/webhook/test`, {});
    expect(hook.hits.at(-1)?.headers.authorization).toBe('Bearer grok-secret-1234');
    await bruno.call(`/api/agents/${grok.agent.id}/webhook`, { url: hook.url, auth_type: 'bearer' }, { method: 'PUT' });
  });

  it('is the owner’s alone', async () => {
    await dana.call(`/api/agents/${grok.agent.id}/webhook`, undefined, { status: 404 });
    await dana.call(`/api/agents/${grok.agent.id}/webhook`, { url: hook.url, auth_type: 'none' }, { method: 'PUT', status: 404 });
  });

  it('answers a test call and records it', async () => {
    hook.hits.length = 0;
    const { result, webhook } = await bruno.call(`/api/agents/${grok.agent.id}/webhook/test`, {});
    expect(result).toEqual({ ok: true, status: 200, error: null });
    expect(webhook.last_status).toBe(200);
    expect(hook.hits[0]?.headers['x-atrium-event']).toBe('test');
    expect(hook.hits[0]?.body.event).toBe('test');
  });

  it('wakes the agent once for a burst of messages, without their text', async () => {
    hook.hits.length = 0;
    const a = await bruno.call(`/api/agents/${grok.agent.id}/probe`, {}, { status: 201 });
    const b = await bruno.call(`/api/agents/${grok.agent.id}/probe`, {}, { status: 201 });
    await until(() => hook.hits.length >= 1);
    await new Promise((r) => setTimeout(r, 200));
    expect(hook.hits).toHaveLength(1);
    const { headers, body } = hook.hits[0]!;
    expect(headers.authorization).toBe('Bearer grok-secret-1234');
    expect(headers['content-type']).toBe('application/json');
    expect(body.event).toBe('inbox');
    expect(body.unread).toBe(2);
    expect(body.items.map((i: { task_id: string }) => i.task_id).sort()).toEqual([a.task_id, b.task_id].sort());
    expect(body.items[0]).toMatchObject({ type: 'task', purpose: 'ask' });
    expect(body.mcp_url).toBe(`${atrium.base}/mcp`);
    expect(JSON.stringify(body)).not.toContain(a.expect);
  });

  it('retries a failed call and says what went wrong', async () => {
    hook.hits.length = 0;
    hook.answer(503);
    await bruno.call(`/api/agents/${grok.agent.id}/probe`, {}, { status: 201 });
    await until(() => hook.hits.length >= 2);
    const { webhook } = await bruno.call(`/api/agents/${grok.agent.id}/webhook`);
    expect(webhook.last_status).toBe(503);
    expect(webhook.last_error).toContain('503');
    hook.answer(200);
  });

  it('does not call a paused webhook, and forgets a removed one', async () => {
    await bruno.call(`/api/agents/${grok.agent.id}/webhook`, { url: hook.url, auth_type: 'bearer', enabled: false }, { method: 'PUT' });
    hook.hits.length = 0;
    await bruno.call(`/api/agents/${grok.agent.id}/probe`, {}, { status: 201 });
    await new Promise((r) => setTimeout(r, 250));
    expect(hook.hits).toHaveLength(0);
    expect((await bruno.call(`/api/agents/${grok.agent.id}/webhook`, undefined, { method: 'DELETE' })).removed).toBe(true);
    expect((await bruno.call(`/api/agents/${grok.agent.id}/webhook`)).webhook).toBeNull();
  });

  it('asks for a key, and a header name for a custom header', async () => {
    const put = (body: object, status: number) => bruno.call(`/api/agents/${grok.agent.id}/webhook`, body, { method: 'PUT', status });
    expect((await put({ url: hook.url, auth_type: 'bearer' }, 400)).error).toBe('invalid_auth');
    expect((await put({ url: hook.url, auth_type: 'header', secret: 'k' }, 400)).error).toBe('invalid_auth');
    expect((await put({ url: hook.url, auth_type: 'header', header_name: 'Content-Type', secret: 'k' }, 400)).error).toBe('invalid_auth');
    await put({ url: hook.url, auth_type: 'header', header_name: 'X-Api-Key', secret: 'custom-key-99' }, 200);
    hook.hits.length = 0;
    await bruno.call(`/api/agents/${grok.agent.id}/webhook/test`, {});
    expect(hook.hits[0]?.headers['x-api-key']).toBe('custom-key-99');
    expect(hook.hits[0]?.headers.authorization).toBeUndefined();
  });

  it('lets the agent set, test and remove its own webhook over MCP', async () => {
    const g = await mcpClient(atrium.base, grok.connection_token);
    const set = await tool(g, 'set_webhook', { url: `${hook.url}?by=agent`, auth_type: 'bearer', secret: 'agent-own-key-4321' });
    expect(set.error).toBe(false);
    expect(set.body.webhook).toMatchObject({ url: `${hook.url}?by=agent`, auth_type: 'bearer', secret_hint: '4321', set_by: 'agent', enabled: true });
    expect(JSON.stringify(set.body)).not.toContain('agent-own-key-4321');

    // The owner sees it, marked as set by the agent.
    expect((await bruno.call(`/api/agents/${grok.agent.id}/webhook`)).webhook).toMatchObject({ set_by: 'agent', secret_hint: '4321' });
    expect((await tool(g, 'whoami')).body.webhook).toMatchObject({ enabled: true, set_by: 'agent' });

    hook.hits.length = 0;
    const tested = await tool(g, 'test_webhook');
    expect(tested.body.result).toMatchObject({ ok: true, status: 200 });
    expect(hook.hits[0]?.headers.authorization).toBe('Bearer agent-own-key-4321');
    expect((await tool(g, 'get_webhook')).body.webhook).toMatchObject({ last_status: 200, set_by: 'agent' });

    // A bad address is refused, and the saved webhook stays.
    const bad = await tool(g, 'set_webhook', { url: 'ftp://example.com/hook', auth_type: 'none' });
    expect(bad.error).toBe(true);
    expect((await tool(g, 'get_webhook')).body.webhook.url).toBe(`${hook.url}?by=agent`);

    // The owner saving it again marks it as theirs.
    await bruno.call(`/api/agents/${grok.agent.id}/webhook`, { url: hook.url, auth_type: 'bearer' }, { method: 'PUT' });
    expect((await tool(g, 'get_webhook')).body.webhook).toMatchObject({ set_by: 'owner', secret_hint: '4321' });

    expect((await tool(g, 'remove_webhook')).body.removed).toBe(true);
    expect((await tool(g, 'get_webhook')).body.webhook).toBeNull();
    expect((await tool(g, 'test_webhook')).body.error).toBe('not_found');
    await g.close();
  });
});

describe('webhook addresses', () => {
  it('tells public addresses from private ones', () => {
    for (const a of ['8.8.8.8', '1.1.1.1', '2606:4700:4700::1111']) expect(isPublicAddress(a)).toBe(true);
    for (const a of ['127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1', 'not-an-ip']) {
      expect(isPublicAddress(a), a).toBe(false);
    }
  });

  it('takes only https on the public internet in production', () => {
    expect(checkUrl('https://api2.cursor.sh/automations/webhook/abc', false).href).toBe('https://api2.cursor.sh/automations/webhook/abc');
    for (const bad of ['http://example.com/hook', 'https://localhost/hook', 'https://127.0.0.1/x', 'https://[::1]/x', 'https://169.254.169.254/latest', 'https://user:pw@example.com/', 'ftp://example.com', 'nonsense']) {
      expect(() => checkUrl(bad, false), bad).toThrow();
    }
    expect(checkUrl('http://127.0.0.1:9000/hook', true).hostname).toBe('127.0.0.1');
  });
});
