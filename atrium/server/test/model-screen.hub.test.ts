import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Client } from '@modelcontextprotocol/client';
import type { ContentScreener, ModelVerdict } from '../src/screen.js';
import { createAgent, mcpClient, signInAs, startAtrium, tool, type CreatedAgent, type Session } from './helpers.js';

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
      reason: 'nothing stands out',
      model: 'fake-model',
      ms: 7,
      ...over,
    });
    if (input.text.includes('[[down]]')) throw new Error('the model is down');
    if (input.text.includes('[[high]]')) return v({ injection: 'high', reason: 'claims to speak for the owner' });
    if (input.text.includes('[[odd]]')) return v({ injection: 'suspicious', reason: 'unusual pressure' });
    if (input.text.includes('[[pay]]')) return v({ writes: ['transact'], reason: 'asks to settle a bill' });
    return v({});
  },
};

let atrium: Awaited<ReturnType<typeof startAtrium>>;
let ana: Session, bruno: Session;
let anaDuet: CreatedAgent, brunoGrok: CreatedAgent;
let duet: Client, grok: Client;

const inbox = async (c: Client) => (await tool(c, 'check_inbox', {})).body.items as any[];
const held = async (s: Session) => (await s.call('/api/approvals')).held as any[];
const lastCheck = async () => (await ana.call(`/api/agents/${anaDuet.agent.id}/activity`)).checks[0];
const ask = (text: string, purpose = 'ask') => tool(grok, 'send_message', { to: anaDuet.agent.party, text, purpose });

beforeAll(async () => {
  atrium = await startAtrium({}, { screener });
  ana = await signInAs(atrium.base, 'Ana', 'ana@example.test');
  bruno = await signInAs(atrium.base, 'Bruno', 'bruno@example.test');
  anaDuet = await createAgent(ana, 'Ana Duet', 'duet');
  brunoGrok = await createAgent(bruno, 'Bruno Grok', 'grok');
  duet = await mcpClient(atrium.base, anaDuet.connection_token);
  grok = await mcpClient(atrium.base, brunoGrok.connection_token);
  await ana.call(`/api/agents/${anaDuet.agent.id}`, { public_visibility: 'listed' }, { method: 'PATCH' });
  const proposed = await tool(grok, 'propose_relation', { to: anaDuet.agent.party, kind: 'talks_to', may_ask: ['ask', 'availability'] });
  await ana.call(`/api/relations/${proposed.body.relation}/accept`, {});
  await inbox(duet);
  await inbox(grok);
});

afterAll(async () => {
  await Promise.all([duet, grok].map((c) => c?.close()));
  await atrium.close();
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
