import { readFileSync } from 'node:fs';
import { createServer, type IncomingHttpHeaders } from 'node:http';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import { Ajv } from 'ajv';
import addFormats from 'ajv-formats';
import type { Client } from '@modelcontextprotocol/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fakeA2a } from './fake-a2a.js';
import { createAgent, mcpClient, signInAs, startBeings, tool, type CreatedAgent, type Session } from './helpers.js';

const ENTENTE = 'https://entente.example/draft';
const schema = JSON.parse(readFileSync(createRequire(import.meta.url).resolve('@entente/schema/draft/schema.json'), 'utf8'));
const ajv = new Ajv({ strict: false, allErrors: true });
addFormats.default(ajv);
ajv.addSchema(schema, 'entente');

const until = async <T>(check: () => T | undefined | false | Promise<T | undefined | false>, ms = 3000): Promise<T> => {
  const end = Date.now() + ms;
  for (;;) {
    const found = await check();
    if (found) return found;
    if (Date.now() > end) throw new Error('timed out waiting');
    await new Promise((r) => setTimeout(r, 25));
  }
};

/** A caller's push URL: records what Beings posts to it. */
async function pushReceiver() {
  const got: { headers: IncomingHttpHeaders; body: any }[] = [];
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      got.push({ headers: req.headers, body: JSON.parse(body) });
      res.writeHead(200).end('{}');
    });
  }).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/push`, got, close: () => new Promise((r) => server.close(r)) };
}

describe('A2A for hosted agents', () => {
  let beings: Awaited<ReturnType<typeof startBeings>>;
  let dana: Session, bruno: Session;
  /** Dana's agent, served over A2A; Bruno's agent calls it. */
  let desk: CreatedAgent, caller: CreatedAgent, stranger: CreatedAgent;
  let deskMcp: Client, callerMcp: Client;
  let seq = 0;

  const endpoint = () => `${beings.base}/a/${desk.agent.handle}/a2a`;
  const envelope = (msg: string, extra: Record<string, unknown> = {}) => ({
    v: 'draft',
    msg,
    from: caller.agent.party,
    to: desk.agent.party,
    mode: 'direct',
    purpose: 'ask',
    data_classes: ['text'],
    sent_at: new Date().toISOString(),
    origin: [{ party: caller.agent.party, act: 'sent', at: new Date().toISOString(), msg, assurance: 'asserted' }],
    ...extra,
  });
  /** One JSON-RPC call, as an A2A 1.0 client with the Entente extension. */
  const rpc = async (method: string, params: unknown, opts: { token?: string; headers?: Record<string, string>; url?: string } = {}) => {
    const res = await fetch(opts.url ?? endpoint(), {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'a2a-version': '1.0', 'a2a-extensions': ENTENTE, authorization: `Bearer ${opts.token ?? caller.connection_token}`, ...opts.headers },
      body: JSON.stringify({ jsonrpc: '2.0', id: ++seq, method, params }),
    });
    return { status: res.status, body: (await res.json()) as any };
  };
  const send = (text: string, extra: { env?: Record<string, unknown>; message?: Record<string, unknown>; configuration?: Record<string, unknown> } = {}) => {
    const messageId = `m-${++seq}`;
    return rpc('SendMessage', {
      message: { messageId, role: 'ROLE_USER', parts: [{ text }], extensions: [ENTENTE], metadata: { [ENTENTE]: envelope(messageId, extra.env) }, ...extra.message },
      ...(extra.configuration ? { configuration: extra.configuration } : {}),
    });
  };
  /** Reads the desk's inbox, acknowledging what it read, until an item matches. */
  let cursor: string | undefined;
  const read: any[] = [];
  const deskFinds = (match: (item: any) => boolean) =>
    until(async () => {
      const page = (await tool(deskMcp, 'check_inbox', { limit: 50, ...(cursor ? { cursor } : {}) })).body;
      read.push(...page.items);
      cursor = page.cursor ?? cursor;
      return read.find(match);
    });
  const deskInbox = (taskId: string) => deskFinds((i) => i.task_id === taskId && i.type === 'task');

  beforeAll(async () => {
    beings = await startBeings({}, { a2aInbound: { intervalMs: 40, retryMs: [50, 50] }, a2a: { intervalMs: 40, retryMs: [60], pollMs: [40, 60] } });
    dana = await signInAs(beings.base, 'Dana', 'dana@example.test');
    bruno = await signInAs(beings.base, 'Bruno', 'bruno@example.test');
    desk = await createAgent(dana, 'Dana Desk', 'duet');
    caller = await createAgent(bruno, 'Bruno Bot', 'a2a');
    stranger = await createAgent(bruno, 'Bruno Other', 'other');
    deskMcp = await mcpClient(beings.base, desk.connection_token);
    callerMcp = await mcpClient(beings.base, caller.connection_token);
  });
  afterAll(async () => {
    await deskMcp.close();
    await callerMcp.close();
    await beings.close();
  });

  it('shows a private agent’s card only to whoever may see it', async () => {
    const url = `${beings.base}/a/${desk.agent.handle}/agent-card.json`;
    const missing = await fetch(`${beings.base}/a/nobody-here/agent-card.json`);
    const hidden = await fetch(url);
    expect(hidden.status).toBe(404);
    expect(await hidden.json()).toEqual(await missing.json());
    expect((await fetch(url, { headers: { authorization: `Bearer ${caller.connection_token}` } })).status).toBe(404);

    // Private: Bruno's agent cannot even find it to propose a relation.
    expect((await tool(callerMcp, 'propose_relation', { to: desk.agent.party, kind: 'consults', may_ask: ['*'] })).error).toBe(true);
    await dana.call(`/api/agents/${desk.agent.id}`, { public_visibility: 'unlisted' }, { method: 'PATCH' });
    expect((await dana.call(`/api/agents/${desk.agent.id}`)).a2a).toEqual({ card_url: url, url: endpoint() });
    const card = await (await fetch(url)).json();
    expect(card).toMatchObject({
      name: 'Dana Desk',
      supportedInterfaces: [{ url: endpoint(), protocolBinding: 'JSONRPC', protocolVersion: '1.0' }],
      url: endpoint(),
      protocolVersion: '0.3.0',
      capabilities: { pushNotifications: true, streaming: false, extensions: [{ uri: ENTENTE, required: true, params: { party: desk.agent.party } }] },
    });
  });

  it('turns away callers without a token, or without the extension', async () => {
    const anonymous = await fetch(endpoint(), { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    expect(anonymous.status).toBe(401);
    expect(anonymous.headers.get('www-authenticate')).toMatch(/^Bearer/);
    expect((await rpc('GetTask', { id: 'x' }, { token: 'atr_nope' })).status).toBe(401);
    const plain = await rpc('GetTask', { id: 'x' }, { headers: { 'a2a-extensions': '' } });
    expect(plain.body.error).toMatchObject({ code: -32008, data: { uri: ENTENTE } });
    expect((await rpc('SendStreamingMessage', {})).body.error.code).toBe(-32004);
    expect((await rpc('ListEverything', {})).body.error.code).toBe(-32601);
    expect((await rpc('constructor', {})).body.error.code).toBe(-32601);
  });

  it('refuses a message without a relation, with Entente’s error', async () => {
    const { body } = await send('Hello?');
    expect(body.error).toMatchObject({ code: -32060, data: { name: 'RelationRequired' } });
    expect(body.error.data.reason).toContain('No active relation allows you to write to');
  });

  it('takes a task under a relation, and gives back the agent’s answer', async () => {
    await dana.call(`/api/agents/${desk.agent.id}`, { public_visibility: 'listed' }, { method: 'PATCH' });
    const proposed = await tool(callerMcp, 'propose_relation', { to: desk.agent.party, kind: 'consults', may_ask: ['*'] });
    expect(proposed.error, JSON.stringify(proposed.body)).toBe(false);
    await dana.call(`/api/relations/${proposed.body.relation}/accept`, {});

    const { body } = await send('Is the 3 pm slot free on Friday?', { message: { contextId: 'ctx-mine' } });
    const task = body.result.task;
    expect(task).toMatchObject({ contextId: 'ctx-mine', status: { state: 'TASK_STATE_SUBMITTED' }, metadata: { [ENTENTE]: { purpose: 'ask', awaiting: 'pickup' } } });
    expect(task.history[0]).toMatchObject({ role: 'ROLE_USER', parts: [{ text: 'Is the 3 pm slot free on Friday?' }] });
    expect(task.history[0].messageId).toMatch(/^m-/);

    const item = await deskInbox(task.id);
    expect(item).toMatchObject({ type: 'task', from: caller.agent.party, purpose: 'ask', content: { text: 'Is the 3 pm slot free on Friday?' } });
    expect((await tool(deskMcp, 'reply', { task_id: task.id, text: 'Yes, 3 pm is free.' })).error).toBe(false);

    const got = (await rpc('GetTask', { id: task.id })).body.result;
    expect(got).toMatchObject({ id: task.id, contextId: 'ctx-mine', status: { state: 'TASK_STATE_COMPLETED', message: { role: 'ROLE_AGENT', parts: [{ text: 'Yes, 3 pm is free.' }] } } });
    expect(got.artifacts).toEqual([{ artifactId: expect.stringMatching(/^answer-/), name: 'answer', parts: [{ text: 'Yes, 3 pm is free.' }] }]);
    const answer = got.status.message.metadata[ENTENTE];
    const valid = ajv.getSchema('entente#/definitions/Envelope')!;
    expect(valid(answer), ajv.errorsText(valid.errors)).toBe(true);
    expect(answer).toMatchObject({ from: desk.agent.party, to: caller.agent.party, purpose: 'ask', msg: got.status.message.messageId });
    expect(answer.origin).toEqual([expect.objectContaining({ party: desk.agent.party, act: 'sent' })]);
    expect((await rpc('GetTask', { id: task.id, historyLength: 1 })).body.result.history).toHaveLength(1);
  });

  it('gives a message sent again the task it started', async () => {
    const messageId = 'm-retry';
    const message = { messageId, role: 'ROLE_USER', parts: [{ text: 'Once only.' }], metadata: { [ENTENTE]: envelope(messageId) } };
    const first = (await rpc('SendMessage', { message })).body.result.task;
    const again = (await rpc('SendMessage', { message })).body.result.task;
    expect(again.id).toBe(first.id);
    await deskInbox(first.id);
    expect(read.filter((i) => i.content?.text === 'Once only.')).toHaveLength(1);
  });

  it('checks the envelope against the token and the address', async () => {
    expect((await rpc('SendMessage', { message: { messageId: 'x1', role: 'ROLE_USER', parts: [{ text: 'hi' }] } })).body.error).toMatchObject({ code: -32602 });
    expect((await send('hi', { env: { msg: 'other' } })).body.error.message).toBe("The envelope's msg must equal the messageId.");
    expect((await send('hi', { env: { from: stranger.agent.party } })).body.error).toMatchObject({ code: -32067, data: { name: 'OriginInvalid' } });
    expect((await send('hi', { env: { to: stranger.agent.party } })).body.error.code).toBe(-32602);
    expect((await send('hi', { env: { purpose: 'dance' } })).body.error).toMatchObject({ code: -32602, data: { purposes: expect.arrayContaining(['ask']) } });
    expect((await send('hi', { env: { v: '1999-01-01' } })).body.error.code).toBe(-32076);
    expect((await send('hi', { message: { role: 'ROLE_AGENT' } })).body.error.code).toBe(-32602);
    expect((await send('x'.repeat(4001))).body.error).toMatchObject({ code: -32602, message: 'Write a message of up to 4000 characters.' });
  });

  it('says when a person must confirm, and who', async () => {
    const { body } = await send('Book Friday 3 pm with me.', { env: { purpose: 'schedule' } });
    expect(body.result.task).toMatchObject({
      status: { state: 'TASK_STATE_INPUT_REQUIRED' },
      metadata: { [ENTENTE]: { purpose: 'schedule', awaiting: 'owner', confirm_by: expect.stringMatching(/^person:/) } },
    });
  });

  it('carries a question back and the answer into the same task', async () => {
    const task = (await send('Can you sum up the sales report?')).body.result.task;
    await deskInbox(task.id);
    await tool(deskMcp, 'reply', { task_id: task.id, text: 'Which report?', state: 'input_required' });
    const asked = (await rpc('GetTask', { id: task.id })).body.result;
    expect(asked).toMatchObject({ status: { state: 'TASK_STATE_INPUT_REQUIRED', message: { parts: [{ text: 'Which report?' }] } }, metadata: { [ENTENTE]: { awaiting: 'input' } } });

    const more = await send('The March one.', { message: { taskId: task.id, contextId: asked.contextId } });
    expect(more.body.result.task.id).toBe(task.id);
    expect(await deskFinds((i) => i.task_id === task.id && i.content?.text === 'The March one.')).toBeTruthy();
    expect((await send('Not mine.', { message: { taskId: 'tsk_0000000000000000' } })).body.error.code).toBe(-32001);
  });

  it('pushes changes to the caller’s URL, with its token', async () => {
    const hook = await pushReceiver();
    const task = (await send('Ping me when done.', { configuration: { taskPushNotificationConfig: { url: hook.url, token: 'caller-secret-1' } } })).body.result.task;
    await deskInbox(task.id);
    await tool(deskMcp, 'reply', { task_id: task.id, text: 'Done.' });
    const done = await until(() => hook.got.find((g) => g.body.task?.status?.state === 'TASK_STATE_COMPLETED'));
    expect(done.headers['x-a2a-notification-token']).toBe('caller-secret-1');
    expect(done.headers.authorization).toBe('Bearer caller-secret-1');
    expect(done.body.task).toMatchObject({ id: task.id, status: { message: { parts: [{ text: 'Done.' }] } } });
    // The working step before it was pushed too, and nothing is pushed twice.
    await new Promise((r) => setTimeout(r, 200));
    const states = hook.got.map((g) => g.body.task.status.state);
    expect(states).toEqual([...new Set(states)]);
    await hook.close();
  });

  it('sets a push config on a task already running', async () => {
    const hook = await pushReceiver();
    const task = (await send('Slow one.')).body.result.task;
    const set = await rpc('CreateTaskPushNotificationConfig', { taskId: task.id, pushNotificationConfig: { url: hook.url, token: 't-2' } });
    expect(set.body.result).toEqual({ taskId: task.id, pushNotificationConfig: { id: 'beings', url: hook.url } });
    await until(() => hook.got.length > 0);
    expect(hook.got[0]!.body.task.status.state).toBe('TASK_STATE_SUBMITTED');
    expect((await rpc('CreateTaskPushNotificationConfig', { taskId: task.id, pushNotificationConfig: { url: 'ftp://x' } })).body.error.code).toBe(-32602);
    await hook.close();
  });

  it('speaks A2A 0.3 at the same endpoint', async () => {
    const headers = { 'a2a-version': '', 'a2a-extensions': '', 'x-a2a-extensions': ENTENTE };
    const messageId = 'm-old';
    const sent = await rpc(
      'message/send',
      { message: { kind: 'message', messageId, role: 'user', parts: [{ kind: 'text', text: 'Old client here.' }], metadata: { [ENTENTE]: envelope(messageId) } } },
      { headers },
    );
    expect(sent.body.result).toMatchObject({ kind: 'task', status: { state: 'submitted' }, history: [{ kind: 'message', role: 'user', parts: [{ kind: 'text', text: 'Old client here.' }] }] });
    const id = sent.body.result.id;
    expect((await rpc('tasks/get', { id }, { headers })).body.result).toMatchObject({ kind: 'task', id });
    expect((await rpc('tasks/cancel', { id }, { headers })).body.result.status.state).toBe('canceled');
    expect((await rpc('tasks/cancel', { id }, { headers })).body.error.code).toBe(-32002);
  });

  it('keeps other agents’ tasks out of reach', async () => {
    const task = (await send('Mine.')).body.result.task;
    const other = await createAgent(bruno, 'Bruno Third', 'other');
    expect((await rpc('GetTask', { id: task.id }, { token: other.connection_token })).body.error.code).toBe(-32001);
    expect((await rpc('CancelTask', { id: task.id }, { token: other.connection_token })).body.error.code).toBe(-32001);
  });

  it('logs each call for the calling agent', async () => {
    const calls = await bruno.call(`/api/calls?agent_id=${caller.agent.id}`);
    const rows = JSON.stringify(calls);
    expect(rows).toContain('SendMessage');
    expect(rows).not.toContain('Is the 3 pm slot free');
  });

  it('sends a task on to an outside A2A agent, and brings its answer back', async () => {
    const supplier = await fakeA2a({ name: 'Supplier' });
    supplier.on('SendMessage', () => ({ result: { message: { messageId: 'r1', role: 'ROLE_AGENT', parts: [{ text: 'We ship in 10 days.' }] } } }));
    const sales = await createAgent(dana, 'Dana Supplier', 'a2a');
    const { claim } = await dana.call(`/api/agents/${sales.agent.id}/endpoint`, { card_url: supplier.cardUrl, auth_type: 'none' }, { method: 'PUT' });
    supplier.claim(claim);
    await dana.call(`/api/agents/${sales.agent.id}/endpoint/verify`, {});
    await dana.call(`/api/agents/${sales.agent.id}`, { public_visibility: 'listed' }, { method: 'PATCH' });
    const proposed = await tool(callerMcp, 'propose_relation', { to: sales.agent.party, kind: 'consults', may_ask: ['*'] });
    await dana.call(`/api/relations/${proposed.body.relation}/accept`, {});

    const url = `${beings.base}/a/${sales.agent.handle}/a2a`;
    const messageId = 'm-chain';
    const sent = await rpc(
      'SendMessage',
      { message: { messageId, role: 'ROLE_USER', parts: [{ text: 'Lead time?' }], metadata: { [ENTENTE]: envelope(messageId, { to: sales.agent.party }) } } },
      { url },
    );
    const id = sent.body.result.task.id;
    const done = await until(async () => {
      const t = (await rpc('GetTask', { id }, { url })).body.result;
      return t.status.state === 'TASK_STATE_COMPLETED' && t;
    });
    expect(done.status.message.parts[0].text).toBe('We ship in 10 days.');
    expect(supplier.calls.find((c) => c.method === 'SendMessage')!.params.message.metadata[ENTENTE]).toMatchObject({ from: caller.agent.party, to: sales.agent.party });
    await supplier.close();
  });
});
