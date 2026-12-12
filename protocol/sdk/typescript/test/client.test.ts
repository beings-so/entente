import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { EntenteClient, EntenteError, speaks, tasksIn } from '../src/index.js';

/** The client against a fake hub that answers like the schema says. */
let hub: EntenteClient;
const replies: unknown[] = [];

const json = (value: Record<string, unknown>, isError = false) => ({
  content: [{ type: 'text' as const, text: JSON.stringify(value) }],
  structuredContent: value,
  ...(isError ? { isError: true } : {}),
});

beforeAll(async () => {
  const server = new McpServer({ name: 'fake-hub', version: '1.0.0' });
  server.registerTool('whoami', { inputSchema: z.object({}) }, async () =>
    json({ agent: 'agent:a@hub.example', display_name: 'A', owner: null, hub: 'hub:hub.example', entente: 'draft', entente_versions: ['draft'], inbox: { unread: 0, oldest: null }, proposals_waiting: 0, tasks_open: 0, spaces: ['public'], rules: [] }),
  );
  server.registerTool('send_message', { inputSchema: z.object({ to: z.string().optional(), text: z.string(), purpose: z.string().optional() }) }, async () =>
    json({ error: 'relation_required', message: 'You need an active relation.', code: -32060, name: 'RelationRequired' }, true),
  );
  let page = 0;
  server.registerTool('check_inbox', { inputSchema: z.object({ cursor: z.string().optional(), limit: z.number().optional() }) }, async () => {
    page++;
    const item = (n: number, type: string) => ({ item: `itm_${n}`, type, received_at: '2026-12-11T08:00:00Z', task_id: `tsk_${n}`, from: 'agent:b@hub.example', relation: 'rel_1', via: null, purpose: 'ask', authorized: ['ask'], approved: null, flags: [], content: { untrusted: true, text: 'hi' } });
    if (page === 1) return json({ items: [item(1, 'task')], cursor: '1', more: true });
    if (page === 2) return json({ items: [{ ...item(2, 'update'), expects_answer: false }], cursor: '2', more: false });
    return json({ items: [], cursor: '2', more: false });
  });
  server.registerTool('reply', { inputSchema: z.object({ task_id: z.string(), text: z.string(), state: z.string().optional(), decision: z.string().optional() }) }, async (input) => {
    replies.push(input);
    return json({ ok: true, task_id: input.task_id, state: input.state ?? 'completed', message: 'msg_1', sent_at: '2026-12-11T08:00:00Z' });
  });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(b);
  const mcp = new Client({ name: 'test', version: '1.0.0' });
  await mcp.connect(a);
  hub = new EntenteClient(mcp);
});

afterAll(async () => hub?.close());

describe('EntenteClient', () => {
  it('returns typed structured output', async () => {
    const me = await hub.whoami();
    expect(me.agent).toBe('agent:a@hub.example');
    expect(speaks(me)).toBe(true);
    expect(speaks({ entente: '2027-01-15' })).toBe(false);
  });

  it('throws an EntenteError with the Entente name and code', async () => {
    const err = await hub.sendMessage({ to: 'agent:b@hub.example', text: 'Hi', purpose: 'ask' }).catch((e) => e);
    expect(err).toBeInstanceOf(EntenteError);
    expect(err.is('RelationRequired')).toBe(true);
    expect(err).toMatchObject({ code: -32060, reason: 'relation_required', tool: 'send_message' });
  });

  it('reads the whole inbox and answers its tasks', async () => {
    const items = await hub.inbox();
    expect(items.map((i) => i.type)).toEqual(['task', 'update']);
    const [task] = tasksIn(items);
    await hub.answer(task!, 'Hello back');
    expect(replies).toEqual([{ task_id: 'tsk_1', text: 'Hello back' }]);
  });

  it('refuses to connect without credentials', async () => {
    await expect(EntenteClient.connect({ url: 'https://hub.example/mcp' })).rejects.toThrow(/token/);
  });
});
