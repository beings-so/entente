import { createServer } from 'node:http';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { expect } from 'vitest';
import { loadConfig } from '../src/config.js';
import { openDb } from '../src/db.js';
import { createApp, type AppOptions } from '../src/app.js';

export async function freePort(): Promise<number> {
  const s = createServer();
  await new Promise<void>((r) => s.listen(0, '127.0.0.1', r));
  const { port } = s.address() as AddressInfo;
  await new Promise((r) => s.close(r));
  return port;
}

/** A whole Beings hub over real HTTP, on an in-memory database. */
export async function startBeings(env: Record<string, string> = {}, options: AppOptions = {}) {
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  // The review of an agent's first messages is off unless a test turns it on.
  const config = loadConfig({ PORT: String(port), PUBLIC_URL: base, TRUST_REVIEW: '0', ...env });
  const db = await openDb({});
  const built = createApp(config, db, options);
  const server = built.app.listen(port, '127.0.0.1');
  await once(server, 'listening');
  return {
    base,
    config,
    db,
    hub: built.hub,
    async close() {
      await new Promise((r) => server.close(r));
      await built.close();
      await db.close();
    },
  };
}

export interface Session {
  cookie: string;
  fetch(path: string, init?: RequestInit): Promise<Response>;
  /** Calls the API and checks the status. */
  call<T = any>(path: string, body?: unknown, opts?: { method?: string; status?: number }): Promise<T>;
}

export function session(base: string, cookie: string): Session {
  const doFetch = (path: string, init: RequestInit = {}) =>
    fetch(`${base}${path}`, { ...init, headers: { 'content-type': 'application/json', cookie, ...(init.headers ?? {}) } });
  return {
    cookie,
    fetch: doFetch,
    async call(path, body, opts = {}) {
      const res = await doFetch(path, {
        method: opts.method ?? (body === undefined ? 'GET' : 'POST'),
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const json = await res.json().catch(() => ({}));
      if (opts.status !== undefined) expect(res.status, JSON.stringify(json)).toBe(opts.status);
      else expect(res.ok, `${path}: ${res.status} ${JSON.stringify(json)}`).toBe(true);
      return json;
    },
  };
}

/** Signs in as a test person (development sign-in). */
export async function signInAs(base: string, name: string, email?: string): Promise<Session> {
  const res = await fetch(`${base}/api/auth/dev-login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name, email }),
  });
  expect(res.status).toBe(200);
  return session(base, res.headers.get('set-cookie')!.split(';')[0]!);
}

export interface CreatedAgent {
  agent: { id: string; key: string; handle: string; party: string };
  connection_token: string;
  mcp_url: string;
}

export async function createAgent(s: Session, name: string, platform = 'other'): Promise<CreatedAgent> {
  return s.call('/api/agents', { name, platform }, { status: 201 });
}

/** An MCP client with a token, on the shared MCP URL or on `url` (an agent's own). */
export async function mcpClient(base: string, token: string, name = 'beings-test', url = `${base}/mcp`) {
  const client = new Client({ name, version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(url), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
  return client;
}

export function structured(result: unknown): any {
  return (result as { structuredContent: Record<string, any> }).structuredContent;
}

export async function tool(client: Client, name: string, args: Record<string, unknown> = {}) {
  const result = await client.callTool({ name, arguments: args });
  return { error: !!result.isError, body: structured(result) };
}
