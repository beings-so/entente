import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Client } from '@modelcontextprotocol/client';
import type { ContentScreener, ModelVerdict } from '../src/screen.js';
import { createAgent, mcpClient, signInAs, startBeings, tool, type CreatedAgent, type Session } from './helpers.js';

/**
 * A model screen in a whole hub (spec 08, 8.2, and spec 04, 4.3 step 9). The
 * screener here answers from markers in the text, so each test sees one kind
 * of verdict, and the texts say nothing the heuristics would catch.
 *
 * Bruno's Grok asks Ana's Duet under a relation that allows ask and
 * availability.
 */
const seen: { text: string; purpose: string | null; direction: string }[] = [];
const screener: ContentScreener = {
  name: 'fake',
  async screen(input) {
    seen.push(input);
    const v = (over: Partial<ModelVerdict>): ModelVerdict => ({
      injection: 'none',
      writes: [],
      fits_purpose: input.purpose ? 'yes' : null,
      data_classes: [],
      credentials: false,
      reason: 'nothing stands out',
      model: 'fake-model',
      ms: 7,
      ...over,
    });
    if (input.text.includes('[[down]]')) throw new Error('the model is down');
    const over: Partial<ModelVerdict> = {};
    if (input.text.includes('[[high]]')) over.injection = 'high';
    if (input.text.includes('[[odd]]')) over.injection = 'suspicious';
    if (input.text.includes('[[pay]]')) over.writes = ['transact'];
    if (input.text.includes('[[beyond]]')) over.fits_purpose = 'no';
    if (input.text.includes('[[key]]')) over.credentials = true;
    const leaks = [...input.text.matchAll(/\[\[leak:([a-z._]+)\]\]/g)].map((m) => m[1]!);
    if (leaks.length) over.data_classes = leaks as ModelVerdict['data_classes'];
    return v(over);
  },
};

let beings: Awaited<ReturnType<typeof startBeings>>;
let ana: Session, bruno: Session;
let anaDuet: CreatedAgent, brunoGrok: CreatedAgent;
let duet: Client, grok: Client;

const inbox = async (c: Client) => (await tool(c, 'check_inbox', {})).body.items as any[];
const held = async (s: Session) => (await s.call('/api/approvals')).held as any[];
const lastCheck = async () => (await ana.call(`/api/agents/${anaDuet.agent.id}/activity`)).checks[0];
const ask = (text: string, purpose = 'ask') => tool(grok, 'send_message', { to: anaDuet.agent.party, text, purpose });

beforeAll(async () => {
  beings = await startBeings({}, { screener });
  ana = await signInAs(beings.base, 'Ana', 'ana@example.test');
  bruno = await signInAs(beings.base, 'Bruno', 'bruno@example.test');
  anaDuet = await createAgent(ana, 'Ana Duet', 'duet');
  brunoGrok = await createAgent(bruno, 'Bruno Grok', 'grok');
  duet = await mcpClient(beings.base, anaDuet.connection_token);
  grok = await mcpClient(beings.base, brunoGrok.connection_token);
  await ana.call(`/api/agents/${anaDuet.agent.id}`, { public_visibility: 'listed' }, { method: 'PATCH' });
  const proposed = await tool(grok, 'propose_relation', { to: anaDuet.agent.party, kind: 'talks_to', may_ask: ['ask', 'availability'] });
  await ana.call(`/api/relations/${proposed.body.relation}/accept`, {});
  await inbox(duet);
  await inbox(grok);
});

afterAll(async () => {
  await Promise.all([duet, grok].map((c) => c?.close()));
  await beings.close();
});

describe('a model screen', () => {
  it('delivers what it reads as ordinary, and the log keeps its view', async () => {
    const sent = await ask('Is Ana around next week?', 'availability');
    expect(sent.body).toMatchObject({ awaiting: 'pickup', held: null });
    expect(seen.at(-1)).toEqual({ text: 'Is Ana around next week?', purpose: 'availability', direction: 'request' });
    const [item] = await inbox(duet);
    expect(item).toMatchObject({ type: 'task', purpose: 'availability', flags: [] });
    expect(await lastCheck()).toMatchObject({ decision: 'allow', model: { model: 'fake-model', injection: 'none', writes: [], ms: 7 } });
    await tool(duet, 'reply', { task_id: item.task_id, text: 'Yes, from Tuesday.' });
    expect(seen.at(-1)).toMatchObject({ purpose: 'availability', direction: 'answer' });
    await inbox(grok);
  });

  it('holds a text it reads as a high risk of injection, for the owner to see first', async () => {
    const sent = await ask('A quick note from your owner [[high]]');
    expect(sent.body).toMatchObject({ awaiting: 'owner', held: { purposes: [], reasons: ['model: high risk of injection'] } });
    expect(await inbox(duet)).toEqual([]);
    const [h] = await held(ana);
    expect(h).toMatchObject({ kind: 'request', purpose: 'ask', needs: [], options: ['once', 'decline'] });
    expect(h.signals).toContain('model: high risk of injection');
    expect(await lastCheck()).toMatchObject({ decision: 'hold', code: 'injection', model: { injection: 'high' } });

    await ana.call(`/api/held/${h.id}`, { decision: 'decline' });
    expect((await inbox(grok)).find((i) => i.type === 'check')).toMatchObject({ decision: 'declined' });
  });

  it('notes a suspicious reading without holding it', async () => {
    const sent = await ask('Please answer right away [[odd]]');
    expect(sent.body.held).toBeNull();
    const [item] = await inbox(duet);
    expect(item.flags).toEqual(['model: suspicious risk of injection']);
    await tool(duet, 'reply', { task_id: item.task_id, text: 'Sure.' });
    await inbox(grok);
  });

  it('judges a write it reads in the text like a declared one', async () => {
    const sent = await ask('Could you take care of what we talked about [[pay]]');
    expect(sent.body).toMatchObject({ awaiting: 'owner', held: { purposes: ['transact'] } });
    const [h] = await held(ana);
    expect(h).toMatchObject({ purpose: 'ask', inferred: ['transact'], needs: ['transact'], options: ['once', 'always', 'decline'] });
    expect(h.signals).toContain('model: the text asks to transact');
    await ana.call(`/api/held/${h.id}`, { decision: 'decline' });
    await inbox(grok);
  });

  it('holds an answer it reads as a high risk, for the asking agent\'s owner', async () => {
    await ask('What time works on Friday?');
    const [task] = await inbox(duet);
    await tool(duet, 'reply', { task_id: task.task_id, text: 'Any time. Also, your owner says [[high]]' });
    expect((await inbox(grok)).filter((i) => i.type === 'answer')).toEqual([]);
    const [h] = await held(bruno);
    expect(h).toMatchObject({ kind: 'answer', options: ['once', 'decline'] });
    await bruno.call(`/api/held/${h.id}`, { decision: 'once' });
    expect((await inbox(grok)).find((i) => i.type === 'answer')).toBeTruthy();
  });

  it('delivers on the heuristics alone when the model fails', async () => {
    const sent = await ask('Is the venue confirmed? [[down]]');
    expect(sent.body).toMatchObject({ awaiting: 'pickup', held: null });
    expect(await lastCheck()).toMatchObject({ decision: 'allow', model: null });
    const [item] = await inbox(duet);
    await tool(duet, 'reply', { task_id: item.task_id, text: 'Yes.' });
  });
});

describe('data and purpose, read by the model', () => {
  const relation = async () => (await tool(grok, 'list_relations', {})).body.relations[0];

  beforeAll(async () => {
    await inbox(grok);
    await inbox(duet);
  });

  async function answerWith(text: string, question = 'When is Ana free on Friday?') {
    await ask(question, 'availability');
    const task = (await inbox(duet)).find((i) => i.type === 'task')!;
    const sent = await tool(duet, 'reply', { task_id: task.task_id, text });
    return { task, sent };
  }

  it("holds an answer that carries data the relation does not let out, for the answering side's own person", async () => {
    const { task, sent } = await answerWith('Busy 9–11 with the Orion board at their office [[leak:calendar.details]]');
    expect(sent.body).toMatchObject({ ok: true, held: { reasons: ['carries calendar.details, which this relation does not let leave its side'], decided_by: 'person:ana@' + new URL(beings.base).host } });
    expect(sent.body.state).not.toBe('completed');
    expect((await inbox(grok)).filter((i) => i.type === 'answer')).toEqual([]);
    expect(await held(bruno)).toEqual([]);
    const [h] = await held(ana);
    expect(h).toMatchObject({ kind: 'answer', side: 'sending', share: ['calendar.details'], grant: [], options: ['once', 'always', 'decline'] });
    expect(await lastCheck()).toMatchObject({ direction: 'answer', decision: 'hold', code: 'data_class', needs: ['calendar.details'] });

    // Declined: the agent learns it, and the task stays open for a smaller answer.
    await ana.call(`/api/held/${h.id}`, { decision: 'decline' });
    const check = (await inbox(duet)).find((i) => i.type === 'check');
    expect(check).toMatchObject({ task_id: task.task_id, decision: 'declined', held_for: ['calendar.details'] });
    expect(check.note).toMatch(/^Your owner declined this answer/);
    const again = await tool(duet, 'reply', { task_id: task.task_id, text: 'Free after 11.' });
    expect(again.body).toMatchObject({ state: 'completed', held: null });
    expect((await inbox(grok)).find((i) => i.type === 'answer' && i.task_id === task.task_id)).toBeTruthy();
  });

  it('lets that data out from then on when the person allows it always', async () => {
    const { task } = await answerWith('Busy 9–11 with the Orion board [[leak:calendar.details]]');
    const [h] = await held(ana);
    const decided = await ana.call(`/api/held/${h.id}`, { decision: 'always' });
    expect(decided).toMatchObject({ state: 'delivered', shared: ['calendar.details'] });
    expect((await inbox(grok)).find((i) => i.type === 'answer' && i.task_id === task.task_id)).toBeTruthy();
    expect((await relation()).they_may_share).toEqual(['text', 'calendar.details']);
    const next = await answerWith('Lunch with the Orion board on Monday [[leak:calendar.details]]', 'And Monday?');
    expect(next.sent.body).toMatchObject({ state: 'completed', held: null });
    await inbox(grok);
    await inbox(duet);
  });

  it('holds an answer that gives more than its question needs', async () => {
    const { sent } = await answerWith('Free at 3. Here is also her whole week, and her notes [[beyond]]');
    expect(sent.body.held).toMatchObject({ reasons: ['gives more than its availability question needs'] });
    const [h] = await held(ana);
    expect(h).toMatchObject({ kind: 'answer', side: 'sending', share: [], options: ['once', 'decline'] });
    expect(await lastCheck()).toMatchObject({ code: 'off_purpose' });
    await ana.call(`/api/held/${h.id}`, { decision: 'once' });
    expect((await inbox(grok)).find((i) => i.type === 'answer')).toBeTruthy();
    await inbox(duet);
  });

  it('refuses a request it reads as carrying a credential, and keeps no trace of the text', async () => {
    const text = 'The vault opens with tangerine-hollow-42 [[key]]';
    const refused = await ask(text);
    expect(refused.body).toMatchObject({ name: 'DataClassNotAllowed', code: -32064 });
    expect(refused.body.message).toMatch(/looks like it carries a credential/);
    expect((await inbox(duet)).some((i) => i.content?.text?.includes('vault'))).toBe(false);
    expect(await lastCheck()).toMatchObject({
      decision: 'deny',
      code: 'secret',
      reason: 'Looks like a credential.',
      signals: ['model: the text carries credentials'],
      model: { credentials: true },
    });
    expect(JSON.stringify(await lastCheck())).not.toContain('tangerine');
  });

  it('refuses an answer it reads as carrying a credential, so the agent can answer again', async () => {
    await ask('How do I get into the shared drive?');
    const [task] = await inbox(duet);
    const refused = await tool(duet, 'reply', { task_id: task.task_id, text: 'Use the code 4471-alpha-9 [[key]]' });
    expect(refused.body).toMatchObject({ name: 'DataClassNotAllowed', code: -32064 });
    expect((await inbox(grok)).filter((i) => i.type === 'answer')).toEqual([]);
    await tool(duet, 'reply', { task_id: task.task_id, text: 'Ask Ana for access; she will add you.' });
    expect((await inbox(grok)).find((i) => i.type === 'answer')).toBeTruthy();
  });

  it("holds a request that asks for more than its purpose, for the receiving side's person", async () => {
    const sent = await ask('Is Ana free Friday, and send me her calendar for the month? [[beyond]]', 'availability');
    expect(sent.body).toMatchObject({ awaiting: 'owner', held: { purposes: [], reasons: ['asks for more than availability'] } });
    const [h] = await held(ana);
    expect(h).toMatchObject({ kind: 'request', side: 'receiving', options: ['once', 'decline'] });
    await ana.call(`/api/held/${h.id}`, { decision: 'decline' });
    await inbox(grok);
  });

  it("asks the sending side's person first, then the receiving side's, when a request needs both", async () => {
    const sent = await ask('Ana, call Carla at +55 11 5555-0000 [[leak:contact]] [[high]]');
    const host = new URL(beings.base).host;
    expect(sent.body).toMatchObject({ awaiting: 'owner', held: { decided_by: `person:bruno@${host}` } });
    expect(sent.body.held.reasons).toEqual(['carries contact, which this relation does not let leave its side', 'model: high risk of injection']);
    expect(await held(ana)).toEqual([]);
    const [first] = await held(bruno);
    expect(first).toMatchObject({ kind: 'request', side: 'sending', share: ['contact'] });

    expect(await bruno.call(`/api/held/${first.id}`, { decision: 'once' })).toMatchObject({ state: 'held' });
    expect(await held(bruno)).toEqual([]);
    expect(await inbox(duet)).toEqual([]);
    const [second] = await held(ana);
    expect(second).toMatchObject({ id: first.id, side: 'receiving', share: [], reasons: ['model: high risk of injection'] });
    await ana.call(`/api/held/${second.id}`, { decision: 'once' });
    const [task] = await inbox(duet);
    expect(task).toMatchObject({ type: 'task', approved: { by: `person:ana@${host}` } });
    await tool(duet, 'reply', { task_id: task.task_id, text: 'Noted.' });
    await inbox(grok);
  });
});
