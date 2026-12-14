import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { Ajv } from 'ajv';
import addFormats from 'ajv-formats';
import type { Client } from '@modelcontextprotocol/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readCard, readResult, readState, textOf } from '../src/a2a-wire.js';
import { fakeA2a, type RpcCall } from './fake-a2a.js';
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

/**
 * Outside A2A agents: the owner gives the Agent Card URL, proves they control
 * the agent with a claim code in the card, and Beings delivers its tasks over A2A.
 */

describe('reading an Agent Card', () => {
  it('finds the JSON-RPC endpoint of A2A 1.0 and 0.3', () => {
    const v1 = readCard({
      name: 'Sales',
      supportedInterfaces: [
        { url: 'https://x.example/grpc', protocolBinding: 'GRPC', protocolVersion: '1.0' },
        { url: 'https://x.example/a2a', protocolBinding: 'JSONRPC', protocolVersion: '1.0' },
      ],
      capabilities: { pushNotifications: true },
    });
    expect(v1).toMatchObject({ name: 'Sales', url: 'https://x.example/a2a', version: '1.0', push: true, entente: false, claims: [] });

    const v03 = readCard({ name: 'Sales', url: 'https://x.example/a2a', protocolVersion: '0.3.0', capabilities: {} });
    expect(v03).toMatchObject({ url: 'https://x.example/a2a', version: '0.3', push: false });

    const other = readCard({
      name: 'Sales',
      url: 'https://x.example/rest',
      preferredTransport: 'HTTP+JSON',
      additionalInterfaces: [{ url: 'https://x.example/rpc', transport: 'JSONRPC' }],
    });
    expect(other).toMatchObject({ url: 'https://x.example/rpc', version: '0.3' });
  });

  it('reads claims from the Entente extension and from metadata', () => {
    const card = readCard({
      name: 'Sales',
      url: 'https://x.example/a2a',
      capabilities: { extensions: [{ uri: 'https://entente.example/draft', params: { hub_claims: ['hub.example:clm_1'] } }] },
      metadata: { hub_claims: ['hub.example:clm_2', 42] },
    });
    expect(card).toMatchObject({ entente: true, relations: null, claims: ['hub.example:clm_1', 'hub.example:clm_2'] });
  });

  it('reads the relations endpoint from the Entente extension only', () => {
    const card = (extensions: unknown[], metadata = {}) => readCard({ name: 'Sales', url: 'https://x.example/a2a', capabilities: { extensions }, metadata });
    expect(card([{ uri: 'https://entente.example/draft', params: { relations_endpoint: ' https://x.example/relations ' } }])).toMatchObject({ relations: 'https://x.example/relations' });
    expect(card([{ uri: 'https://other.example/ext', params: { relations_endpoint: 'https://x.example/relations' } }])).toMatchObject({ entente: false, relations: null });
    expect(card([], { relations_endpoint: 'https://x.example/relations' })).toMatchObject({ relations: null });
    expect(card([{ uri: 'https://entente.example/draft', params: { relations_endpoint: 42 } }])).toMatchObject({ entente: true, relations: null });
  });

  it('says why a card cannot be used', () => {
    expect(readCard([])).toBe('That is not an Agent Card: it is not a JSON object.');
    expect(readCard({ url: 'https://x.example' })).toBe('That is not an Agent Card: it has no name.');
    expect(readCard({ name: 'x' })).toBe('That is not an Agent Card: it names no endpoint.');
    expect(readCard({ name: 'x', supportedInterfaces: [{ url: 'https://x.example', protocolBinding: 'GRPC' }] })).toContain('no JSON-RPC interface');
  });
});

describe('reading what an A2A agent answers', () => {
  it('reads states, results and parts of both versions', () => {
    expect(readState('TASK_STATE_INPUT_REQUIRED')).toBe('input_required');
    expect(readState('input-required')).toBe('input_required');
    expect(readState('completed')).toBe('completed');
    expect(readState('later')).toBe('unknown');
    expect(readResult({ task: { id: 't', contextId: 'c', status: { state: 'TASK_STATE_WORKING' } } })).toMatchObject({ task: { id: 't', contextId: 'c', state: 'working' } });
    expect(readResult({ kind: 'task', id: 't', status: { state: 'submitted' } })).toMatchObject({ task: { id: 't', state: 'submitted' } });
    expect(readResult({ message: { messageId: 'm', role: 'ROLE_AGENT', parts: [{ text: 'hi' }] } })).toMatchObject({ message: { role: 'agent', text: 'hi' } });
    expect(readResult({ kind: 'message', messageId: 'm', role: 'agent', parts: [{ kind: 'text', text: 'hi' }] })).toMatchObject({ message: { text: 'hi' } });
    expect(readResult({ nothing: true })).toBeNull();
    expect(
      textOf([
        { text: 'Total' },
        { data: { sku: 'K2', qty: 40 }, mediaType: 'application/json' },
        { url: 'https://x.example/q.pdf', filename: 'q.pdf', mediaType: 'application/pdf' },
        { kind: 'file', file: { name: 'r.png', mimeType: 'image/png', bytes: 'AAAA' } },
      ]),
    ).toBe('Total\n\n{\n  "sku": "K2",\n  "qty": 40\n}\n\n[file q.pdf (application/pdf) https://x.example/q.pdf]\n\n[file r.png (image/png)]');
  });
});

describe('registering an A2A agent', () => {
  let beings: Awaited<ReturnType<typeof startBeings>>;
  let agent: Awaited<ReturnType<typeof fakeA2a>>;
  let dana: Session, eve: Session;
  let sales: CreatedAgent;
  const host = () => new URL(beings.base).host;

  beforeAll(async () => {
    beings = await startBeings();
    agent = await fakeA2a({ push: true });
    dana = await signInAs(beings.base, 'Dana', 'dana@example.test');
    eve = await signInAs(beings.base, 'Eve', 'eve@example.test');
    sales = await createAgent(dana, 'Supplier Sales', 'a2a');
  });
  afterAll(async () => {
    await beings.close();
    await agent.close();
  });

  it('reads the card from a base URL and gives a claim code once', async () => {
    const { endpoint, claim } = await dana.call(`/api/agents/${sales.agent.id}/endpoint`, { card_url: agent.base, auth_type: 'bearer', secret: 'supplier-key-7788' }, { method: 'PUT' });
    expect(endpoint).toMatchObject({
      card_url: agent.cardUrl,
      url: `${agent.base}/a2a`,
      protocol_version: '1.0',
      push: true,
      auth_type: 'bearer',
      secret_hint: '7788',
      verified_at: null,
      enabled: true,
      card: { name: 'Supplier sales', entente: false, skills: [{ id: 'quote', name: 'Quote' }] },
    });
    expect(claim).toMatch(new RegExp(`^${host().replaceAll('.', '\\.')}:clm_[0-9A-Za-z]{16}$`));
    const read = await dana.call(`/api/agents/${sales.agent.id}/endpoint`);
    expect(read.claim_prefix).toBe(`${host()}:`);
    expect(JSON.stringify(read)).not.toContain(claim.split(':').at(-1));
    expect(JSON.stringify(read)).not.toContain('supplier-key');
    expect((await dana.call(`/api/agents/${sales.agent.id}`)).endpoint.verified_at).toBeNull();
  });

  it('is verified only once the card carries the code', async () => {
    const { claim } = await dana.call(`/api/agents/${sales.agent.id}/endpoint/claim`, {});
    const refused = await dana.call(`/api/agents/${sales.agent.id}/endpoint/verify`, {}, { status: 409 });
    expect(refused.error).toBe('claim_not_found');

    // A code for another hub, or an old code, is not this claim.
    agent.claim(`elsewhere.example:${claim.split(':').at(-1)}`);
    await dana.call(`/api/agents/${sales.agent.id}/endpoint/verify`, {}, { status: 409 });

    agent.claim(claim);
    const { endpoint } = await dana.call(`/api/agents/${sales.agent.id}/endpoint/verify`, {});
    expect(endpoint.verified_at).not.toBeNull();
    expect(endpoint.card.entente).toBe(true);
    expect((await dana.call(`/api/agents/${sales.agent.id}/endpoint/claim`, {}, { status: 409 })).error).toBe('wrong_state');
  });

  it('keeps the proof and the key when the same card is saved again', async () => {
    const { endpoint, claim } = await dana.call(`/api/agents/${sales.agent.id}/endpoint`, { card_url: agent.cardUrl, auth_type: 'bearer' }, { method: 'PUT' });
    expect(claim).toBeNull();
    expect(endpoint).toMatchObject({ secret_hint: '7788' });
    expect(endpoint.verified_at).not.toBeNull();
  });

  it('takes a claim from the card metadata too', async () => {
    const other = await fakeA2a({ version: '0.3' });
    const mine = await createAgent(dana, 'Second', 'a2a');
    const { claim } = await dana.call(`/api/agents/${mine.agent.id}/endpoint`, { card_url: other.cardUrl, auth_type: 'none' }, { method: 'PUT' });
    other.claim(claim, 'metadata');
    const { endpoint } = await dana.call(`/api/agents/${mine.agent.id}/endpoint/verify`, {});
    expect(endpoint).toMatchObject({ protocol_version: '0.3', push: false, auth_type: 'none' });
    expect(endpoint.verified_at).not.toBeNull();
    await other.close();
  });

  it('says what is wrong with a card URL', async () => {
    const put = (body: object, status: number) => dana.call(`/api/agents/${sales.agent.id}/endpoint`, body, { method: 'PUT', status });
    expect((await put({ card_url: 'ftp://x.example/card' }, 400)).error).toBe('invalid_url');
    expect((await put({ card_url: `${agent.base}/nothing-here` }, 422)).message).toBe('The card URL answered 404.');
    agent.cardAnswers(500);
    expect((await put({ card_url: agent.cardUrl }, 422)).error).toBe('card_unreachable');
    agent.cardAnswers(200);
    agent.set({ name: '' });
    expect((await put({ card_url: agent.cardUrl }, 422)).message).toBe('That is not an Agent Card: it has no name.');
    agent.set({ name: 'Supplier sales' });
  });

  it('keeps the relations endpoint the card names, under the rules of its endpoint', async () => {
    const put = (status = 200) => dana.call(`/api/agents/${sales.agent.id}/endpoint`, { card_url: agent.cardUrl }, { method: 'PUT', status });
    agent.extension({ relations_endpoint: 'ftp://x.example/relations' });
    expect(await put(400)).toMatchObject({ error: 'invalid_url', message: "The card's relations_endpoint must use https." });
    agent.extension({ relations_endpoint: `${agent.base}/relations#here` });
    expect((await put()).endpoint.card).toMatchObject({ entente: true, relations_endpoint: `${agent.base}/relations` });
    agent.extension({ relations_endpoint: null });
    expect((await put()).endpoint.card).toMatchObject({ entente: true, relations_endpoint: null });
  });

  it('is the owner’s alone, and pauses', async () => {
    await eve.call(`/api/agents/${sales.agent.id}/endpoint`, undefined, { status: 404 });
    await eve.call(`/api/agents/${sales.agent.id}/endpoint`, { card_url: agent.cardUrl }, { method: 'PUT', status: 404 });
    await eve.call(`/api/agents/${sales.agent.id}/endpoint/verify`, {}, { status: 404 });
    expect((await dana.call(`/api/agents/${sales.agent.id}/endpoint`, { enabled: false }, { method: 'PATCH' })).endpoint.enabled).toBe(false);
    expect((await dana.call(`/api/agents/${sales.agent.id}/endpoint`, { enabled: true }, { method: 'PATCH' })).endpoint.enabled).toBe(true);
  });

  it('speaks Portuguese to a person who does', async () => {
    const res = await dana.fetch(`/api/agents/${sales.agent.id}/endpoint`, {
      method: 'PUT',
      body: JSON.stringify({ card_url: `${agent.base}/nothing-here` }),
      headers: { 'accept-language': 'pt-BR' },
    });
    expect((await res.json()).message).toBe('A URL do card respondeu 404.');
  });
});

describe('delivering to an A2A agent', () => {
  let beings: Awaited<ReturnType<typeof startBeings>>;
  let supplier: Awaited<ReturnType<typeof fakeA2a>>;
  let dana: Session, bruno: Session;
  let sales: CreatedAgent, buyer: CreatedAgent;
  let g: Client;
  /** Everything Bruno's agent read from its inbox, since check_inbox acknowledges what it returns. */
  const read: any[] = [];

  const sends = () => supplier.calls.filter((c) => c.method === 'SendMessage');
  const inbox = async (match: (item: any) => boolean) =>
    until(async () => {
      read.push(...(await tool(g, 'check_inbox')).body.items);
      return read.find(match);
    });
  const task = async (id: string) => (await tool(g, 'get_task', { task_id: id })).body;
  const ask = async (text: string, purpose = 'ask') => {
    const sent = await tool(g, 'send_message', { to: sales.agent.party, text, purpose });
    expect(sent.error, JSON.stringify(sent.body)).toBe(false);
    return sent.body.task_id as string;
  };

  async function verified(owner: Session, agent: CreatedAgent, fake: Awaited<ReturnType<typeof fakeA2a>>, auth: object) {
    const { claim } = await owner.call(`/api/agents/${agent.agent.id}/endpoint`, { card_url: fake.cardUrl, ...auth }, { method: 'PUT' });
    fake.claim(claim);
    await owner.call(`/api/agents/${agent.agent.id}/endpoint/verify`, {});
  }

  async function consults(client: Client, target: CreatedAgent, owner: Session) {
    await owner.call(`/api/agents/${target.agent.id}`, { public_visibility: 'listed' }, { method: 'PATCH' });
    const proposed = await tool(client, 'propose_relation', { to: target.agent.party, kind: 'consults', may_ask: ['*'] });
    expect(proposed.error, JSON.stringify(proposed.body)).toBe(false);
    await owner.call(`/api/relations/${proposed.body.relation}/accept`, {});
  }

  beforeAll(async () => {
    beings = await startBeings({}, { a2a: { intervalMs: 40, retryMs: [60, 60], pollMs: [40, 60, 80], timeoutMs: 2000 } });
    supplier = await fakeA2a({ push: true });
    dana = await signInAs(beings.base, 'Dana', 'dana@example.test');
    bruno = await signInAs(beings.base, 'Bruno', 'bruno@example.test');
    sales = await createAgent(dana, 'Supplier Sales', 'a2a');
    buyer = await createAgent(bruno, 'Bruno Grok', 'grok');
    g = await mcpClient(beings.base, buyer.connection_token);
    await verified(dana, sales, supplier, { auth_type: 'bearer', secret: 'supplier-key-7788' });
    await consults(g, sales, dana);
  });
  afterAll(async () => {
    await g.close();
    await beings.close();
    await supplier.close();
  });

  it('sends a task with SendMessage and its envelope, and follows it by push', async () => {
    let state = 'TASK_STATE_WORKING';
    supplier.on('SendMessage', () => ({ result: { task: { id: 'rt-1', contextId: 'ctx-1', status: { state: 'TASK_STATE_SUBMITTED' } } } }));
    supplier.on('GetTask', () => ({
      result: {
        id: 'rt-1',
        contextId: 'ctx-1',
        status: { state, message: state.endsWith('COMPLETED') ? { messageId: 'a1', role: 'ROLE_AGENT', parts: [{ text: 'Here is the quote.' }] } : undefined },
        artifacts: state.endsWith('COMPLETED') ? [{ artifactId: 'q', parts: [{ text: 'K2 × 40: R$ 36.000' }] }] : [],
      },
    }));
    const taskId = await ask('Please quote 40 chairs, model K2.');
    const call = await until(() => sends()[0]);

    expect(call.headers.authorization).toBe('Bearer supplier-key-7788');
    expect(call.headers['a2a-version']).toBe('1.0');
    expect(call.headers['a2a-extensions']).toBe(ENTENTE);
    const { message, configuration } = call.params;
    expect(message).toMatchObject({ role: 'ROLE_USER', parts: [{ text: 'Please quote 40 chairs, model K2.' }], extensions: [ENTENTE] });
    expect(message.taskId).toBeUndefined();
    const envelope = message.metadata[ENTENTE];
    const valid = ajv.getSchema('entente#/definitions/Envelope')!;
    expect(valid(envelope), ajv.errorsText(valid.errors)).toBe(true);
    expect(envelope).toMatchObject({ v: 'draft', msg: message.messageId, from: buyer.agent.party, to: sales.agent.party, mode: 'direct', purpose: 'ask', data_classes: ['text'] });
    expect(envelope.origin.at(-1)).toMatchObject({ party: buyer.agent.party, act: 'sent', msg: message.messageId, assurance: 'asserted' });
    expect(configuration.returnImmediately).toBe(true);
    const push = configuration.taskPushNotificationConfig;
    expect(push.url).toMatch(new RegExp(`^${beings.base}/callbacks/a2a/cbk_[0-9A-Za-z]{16}$`));
    expect(push.authentication).toEqual({ scheme: 'Bearer', credentials: push.token });

    // The agent has it: the task is working, and the mailbox item is delivered.
    await until(async () => (await task(taskId)).state === 'working');
    expect((await dana.call(`/api/agents/${sales.agent.id}`)).inbox.unread).toBe(0);

    // A push with the wrong token is refused; with the right one, Beings asks and answers.
    const wrong = await fetch(push.url, { method: 'POST', headers: { authorization: 'Bearer nope' }, body: '{}' });
    expect(wrong.status).toBe(401);
    state = 'TASK_STATE_COMPLETED';
    const right = await fetch(push.url, { method: 'POST', headers: { 'x-a2a-notification-token': push.token, 'content-type': 'application/json' }, body: JSON.stringify({ statusUpdate: { taskId: 'rt-1' } }) });
    expect(right.status).toBe(200);
    const answer = await inbox((i) => i.type === 'answer' && i.task_id === taskId);
    expect(answer).toMatchObject({ from: sales.agent.party, state: 'completed', content: { untrusted: true, text: 'Here is the quote.\n\nK2 × 40: R$ 36.000' } });
    expect(supplier.calls.find((c) => c.method === 'GetTask')?.params).toEqual({ id: 'rt-1' });
    expect((await task(taskId)).state).toBe('completed');
  });

  it('answers a question of the agent, and sends the reply into its task', async () => {
    supplier.calls.length = 0;
    let done = false;
    supplier.on('SendMessage', ({ params }: RpcCall) =>
      params.message.taskId
        ? { result: { task: { id: 'rt-2', contextId: 'ctx-2', status: { state: 'TASK_STATE_WORKING' } } } }
        : { result: { task: { id: 'rt-2', contextId: 'ctx-2', status: { state: 'TASK_STATE_INPUT_REQUIRED', message: { messageId: 'q1', role: 'ROLE_AGENT', parts: [{ text: 'Delivered to which city?' }] } } } } },
    );
    supplier.on('GetTask', () => ({ result: { id: 'rt-2', contextId: 'ctx-2', status: { state: done ? 'TASK_STATE_COMPLETED' : 'TASK_STATE_WORKING', message: done ? { messageId: 'a2', role: 'ROLE_AGENT', parts: [{ text: 'R$ 36.400 with delivery.' }] } : undefined } } }));
    const taskId = await ask('Quote 40 chairs with delivery.');
    const question = await inbox((i) => i.type === 'answer' && i.task_id === taskId);
    expect(question).toMatchObject({ state: 'input_required', content: { text: 'Delivered to which city?' } });

    const more = await tool(g, 'send_message', { task_id: taskId, text: 'São Paulo.' });
    expect(more.error).toBe(false);
    const follow = await until(() => sends().find((c) => c.params.message.taskId === 'rt-2'));
    expect(follow.params.message).toMatchObject({ contextId: 'ctx-2', taskId: 'rt-2', parts: [{ text: 'São Paulo.' }] });
    expect(follow.params.configuration.taskPushNotificationConfig).toBeUndefined();
    done = true;
    const answer = await inbox((i) => i.type === 'answer' && i.task_id === taskId && i.state === 'completed');
    expect(answer.content.text).toBe('R$ 36.400 with delivery.');
  });

  it('takes a message the agent answers with at once as the answer', async () => {
    supplier.on('SendMessage', () => ({ result: { message: { messageId: 'm3', contextId: 'ctx-3', role: 'ROLE_AGENT', parts: [{ text: 'We do not sell tables.' }] } } }));
    const taskId = await ask('Do you sell tables?');
    const answer = await inbox((i) => i.type === 'answer' && i.task_id === taskId);
    expect(answer).toMatchObject({ state: 'completed', content: { text: 'We do not sell tables.' } });
  });

  it('tries again when the agent is down for a moment', async () => {
    let n = 0;
    supplier.on('SendMessage', () => (++n === 1 ? { status: 503, error: { code: -32603, message: 'busy' } } : { result: { message: { messageId: 'm4', role: 'ROLE_AGENT', parts: [{ text: 'Back now.' }] } } }));
    const taskId = await ask('Are you there?');
    const answer = await inbox((i) => i.type === 'answer' && i.task_id === taskId);
    expect(answer.content.text).toBe('Back now.');
    expect(n).toBe(2);
  });

  it('tells the sender when a task cannot be delivered', async () => {
    supplier.on('SendMessage', () => ({ status: 401, error: { code: -32001, message: 'Unauthorized' } }));
    const taskId = await ask('Anything new?');
    const check = await inbox((i) => i.type === 'check' && i.task_id === taskId);
    expect(check).toMatchObject({ decision: 'undelivered', to: sales.agent.party });
    expect(check.note).toBe(`Beings could not deliver this request to ${sales.agent.party}: The agent refused the call (-32001). Unauthorized The task ended failed.`);
    expect((await task(taskId)).state).toBe('failed');
    const { endpoint } = await dana.call(`/api/agents/${sales.agent.id}/endpoint`);
    expect(endpoint).toMatchObject({ last_status: 401, last_error: 'The agent refused the call (-32001). Unauthorized' });
    const activity = await dana.call(`/api/agents/${sales.agent.id}/activity`);
    expect(JSON.stringify(activity)).toContain('undelivered');
  });

  it('refuses an answer that carries a credential, and ends the task', async () => {
    supplier.on('SendMessage', () => ({ result: { message: { messageId: 'm5', role: 'ROLE_AGENT', parts: [{ text: 'Use key sk-ant-api03-abcdefghijklmnopqrstuvwxyz012345' }] } } }));
    const taskId = await ask('How do I log in?');
    const check = await inbox((i) => i.type === 'check' && i.task_id === taskId);
    expect(check.decision).toBe('undelivered');
    expect(check.note).toContain('answered, but Beings did not deliver the answer');
    expect(check.note).not.toContain('sk-ant');
    expect(read.some((i) => i.type === 'answer' && i.task_id === taskId)).toBe(false);
    expect((await task(taskId)).state).toBe('failed');
  });

  it('cancels the agent’s task when the sender cancels', async () => {
    supplier.calls.length = 0;
    supplier.on('SendMessage', () => ({ result: { task: { id: 'rt-6', status: { state: 'TASK_STATE_WORKING' } } } }));
    supplier.on('GetTask', () => ({ result: { id: 'rt-6', status: { state: 'TASK_STATE_WORKING' } } }));
    supplier.on('CancelTask', () => ({ result: { id: 'rt-6', status: { state: 'TASK_STATE_CANCELED' } } }));
    const taskId = await ask('Start a long quote.');
    await until(async () => (await task(taskId)).state === 'working');
    expect((await tool(g, 'cancel_task', { task_id: taskId })).error).toBe(false);
    const cancel = await until(() => supplier.calls.find((c) => c.method === 'CancelTask'));
    expect(cancel.params).toEqual({ id: 'rt-6' });
  });

  it('holds tasks until the agent is verified, then sends them', async () => {
    const later = await fakeA2a({ name: 'Later' });
    const agent = await createAgent(dana, 'Later', 'a2a');
    later.on('SendMessage', () => ({ result: { message: { messageId: 'm7', role: 'ROLE_AGENT', parts: [{ text: 'Got it.' }] } } }));
    const { claim } = await dana.call(`/api/agents/${agent.agent.id}/endpoint`, { card_url: later.cardUrl, auth_type: 'none' }, { method: 'PUT' });
    await consults(g, agent, dana);
    const sent = await tool(g, 'send_message', { to: agent.agent.party, text: 'Hello?', purpose: 'ask' });
    await new Promise((r) => setTimeout(r, 200));
    expect(later.calls).toHaveLength(0);
    later.claim(claim);
    await dana.call(`/api/agents/${agent.agent.id}/endpoint/verify`, {});
    const answer = await inbox((i) => i.type === 'answer' && i.task_id === sent.body.task_id);
    expect(answer.content.text).toBe('Got it.');
    expect(later.calls[0]?.headers.authorization).toBeUndefined();
    await later.close();
  });

  it('speaks A2A 0.3 to an agent on 0.3, and asks with tasks/get without push', async () => {
    const old = await fakeA2a({ version: '0.3', name: 'Old' });
    const agent = await createAgent(dana, 'Old', 'a2a');
    let done = false;
    old.on('message/send', () => ({ result: { kind: 'task', id: 'rt-8', contextId: 'ctx-8', status: { state: 'submitted' } } }));
    old.on('tasks/get', () => ({
      result: { kind: 'task', id: 'rt-8', contextId: 'ctx-8', status: { state: done ? 'completed' : 'working', message: done ? { kind: 'message', messageId: 'a8', role: 'agent', parts: [{ kind: 'text', text: 'Old answer.' }] } : undefined } },
    }));
    await verified(dana, agent, old, { auth_type: 'header', header_name: 'X-Api-Key', secret: 'old-key-1234' });
    await consults(g, agent, dana);
    const sent = await tool(g, 'send_message', { to: agent.agent.party, text: 'Status of order 7?', purpose: 'ask' });
    const call = await until(() => old.calls.find((c) => c.method === 'message/send'));
    expect(call.headers['x-api-key']).toBe('old-key-1234');
    expect(call.headers['x-a2a-extensions']).toBe(ENTENTE);
    expect(call.headers['a2a-version']).toBeUndefined();
    expect(call.params.message).toMatchObject({ kind: 'message', role: 'user', parts: [{ kind: 'text', text: 'Status of order 7?' }] });
    expect(call.params.configuration).toEqual({ blocking: false });
    await until(() => old.calls.some((c) => c.method === 'tasks/get'));
    done = true;
    const answer = await inbox((i) => i.type === 'answer' && i.task_id === sent.body.task_id);
    expect(answer.content.text).toBe('Old answer.');
    await old.close();
  });
});

describe('telling an A2A agent about its relations', () => {
  let beings: Awaited<ReturnType<typeof startBeings>>;
  /** Speaks Entente, with a relations endpoint of its own. */
  let supplier: Awaited<ReturnType<typeof fakeA2a>>;
  /** Does not declare the extension: its claim is in the card's metadata. */
  let plain: Awaited<ReturnType<typeof fakeA2a>>;
  let dana: Session, bruno: Session;
  let sales: CreatedAgent, desk: CreatedAgent, buyer: CreatedAgent;
  let g: Client;
  /** The relation Bruno's agent proposes to Dana's supplier agent. */
  let relation: string;

  const unread = async (agent: CreatedAgent) => (await dana.call(`/api/agents/${agent.agent.id}`)).inbox.unread as number;
  const propose = async (to: CreatedAgent, note?: string) => {
    const proposed = await tool(g, 'propose_relation', { to: to.agent.party, kind: 'consults', may_ask: ['ask', 'availability'], ...(note ? { note } : {}) });
    expect(proposed.error, JSON.stringify(proposed.body)).toBe(false);
    return proposed.body.relation as string;
  };
  /** Dana connects an agent to a fake, proves it, and lists it so Bruno's agent can find it. */
  async function connect(name: string, fake: Awaited<ReturnType<typeof fakeA2a>>, where: 'extension' | 'metadata', auth: object = { auth_type: 'none' }) {
    const agent = await createAgent(dana, name, 'a2a');
    const { claim } = await dana.call(`/api/agents/${agent.agent.id}/endpoint`, { card_url: fake.cardUrl, ...auth }, { method: 'PUT' });
    fake.claim(claim, where);
    await dana.call(`/api/agents/${agent.agent.id}/endpoint/verify`, {});
    await dana.call(`/api/agents/${agent.agent.id}`, { public_visibility: 'listed' }, { method: 'PATCH' });
    return agent;
  }

  beforeAll(async () => {
    beings = await startBeings({}, { a2a: { intervalMs: 40, retryMs: [250, 250], timeoutMs: 2000 } });
    supplier = await fakeA2a();
    plain = await fakeA2a({ name: 'Plain' });
    dana = await signInAs(beings.base, 'Dana', 'dana@example.test');
    bruno = await signInAs(beings.base, 'Bruno', 'bruno@example.test');
    supplier.extension({ relations_endpoint: `${supplier.base}/relations` });
    sales = await connect('Supplier Sales', supplier, 'extension', { auth_type: 'bearer', secret: 'supplier-key-7788' });
    desk = await connect('Plain Desk', plain, 'metadata');
    buyer = await createAgent(bruno, 'Bruno Grok', 'grok');
    g = await mcpClient(beings.base, buyer.connection_token);
  });
  afterAll(async () => {
    await g.close();
    await beings.close();
    await supplier.close();
    await plain.close();
  });

  it('sends a proposal to the relations endpoint the card names, with the relation', async () => {
    relation = await propose(sales, 'For quotes on chairs.');
    const call = await until(() => supplier.notices()[0]);
    expect(call.path).toBe('/relations');
    expect(call.headers.authorization).toBe('Bearer supplier-key-7788');
    expect(call.headers['a2a-version']).toBe('1.0');
    expect(call.headers['a2a-extensions']).toBe(ENTENTE);
    expect(call.params.event).toEqual({ relation, version: 1, event: 'proposed', by: buyer.agent.party, at: expect.any(String), reason: 'For quotes on chairs.' });
    expect(Date.parse(call.params.event.at)).not.toBeNaN();
    expect(call.params.relation).toMatchObject({
      id: relation,
      version: 1,
      kind: 'consults',
      from: buyer.agent.party,
      to: sales.agent.party,
      state: 'proposed',
      proposed_by: buyer.agent.party,
      note: 'For quotes on chairs.',
      signatures: [],
    });
    expect(JSON.stringify(call.params)).not.toMatch(/user:|usr_/);
    await until(async () => (await unread(sales)) === 0);
    // The agent cannot answer it: its owner still decides in Beings.
    expect((await dana.call('/api/approvals')).approvals.map((r: any) => r.id)).toContain(relation);
  });

  it('sends the answer, and a change at the version it makes', async () => {
    await dana.call(`/api/relations/${relation}/accept`, {});
    const accepted = await until(() => supplier.notices().find((c) => c.params.event.event === 'accepted'));
    expect(accepted.params).toEqual({ event: { relation, version: 1, event: 'accepted', by: sales.agent.party, at: expect.any(String), reason: null } });

    await dana.call(`/api/relations/${relation}/asks`, { side: 'from', may_ask: ['ask'] }, { method: 'PUT' });
    const amended = await until(() => supplier.notices().find((c) => c.params.event.event === 'amended'));
    expect(amended.params.event).toMatchObject({ relation, version: 2, by: sales.agent.party });
    expect(amended.params.relation).toBeUndefined();
    expect(supplier.notices().map((c) => c.params.event.event)).toEqual(['proposed', 'accepted', 'amended']);
  });

  it('leaves the relations of an agent without the extension to its owner', async () => {
    const id = await propose(desk);
    await until(async () => (await unread(desk)) === 0);
    await dana.call(`/api/relations/${id}/accept`, {});
    await until(async () => (await unread(desk)) === 0);
    expect(plain.calls).toEqual([]);
  });

  it('tries a failing agent again, then gives up', async () => {
    const flaky = await fakeA2a({ name: 'Flaky' });
    const agent = await connect('Flaky', flaky, 'extension');
    flaky.on('NotifyRelationEvent', () => ({ status: 503, error: { code: -32603, message: 'busy' } }));
    await propose(agent);
    await until(async () => (await unread(agent)) === 0);
    // Once, and twice again: then the item is done with.
    expect(flaky.notices()).toHaveLength(3);
    // Without a relations endpoint in the card, the calls go to its A2A endpoint.
    expect(flaky.notices().every((c) => c.path === '/a2a')).toBe(true);
    const { endpoint } = await dana.call(`/api/agents/${agent.agent.id}/endpoint`);
    expect(endpoint).toMatchObject({ last_status: 503, last_error: 'The agent answered 503.' });
    await flaky.close();
  });

  it('keeps a relation’s events in order while one waits to be tried again', async () => {
    const slow = await fakeA2a({ name: 'Slow' });
    const agent = await connect('Slow', slow, 'extension');
    let n = 0;
    slow.on('NotifyRelationEvent', () => (++n === 1 ? { status: 503 } : { result: {} }));
    const id = await propose(agent);
    await until(() => slow.notices()[0]);
    // The proposal waits to be tried again; the answer waits behind it.
    await dana.call(`/api/relations/${id}/accept`, {});
    await until(() => slow.notices().find((c) => c.params.event.event === 'accepted'));
    expect(slow.notices().map((c) => c.params.event.event)).toEqual(['proposed', 'proposed', 'accepted']);
    await until(async () => (await unread(agent)) === 0);
    await slow.close();
  });
});
