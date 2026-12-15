import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Client } from '@modelcontextprotocol/client';
import { createAgent, mcpClient, signInAs, startBeings, tool, type CreatedAgent, type Session } from './helpers.js';

/**
 * Data classes through a whole hub (spec 02, 2.3; spec 04, 4.3 step 8).
 *
 * Bruno's Grok consults Ana's Duet. What may leave Duet's side is data_in;
 * what may leave Grok's side is data_out. Both start at text.
 */
let beings: Awaited<ReturnType<typeof startBeings>>;
let ana: Session, bruno: Session;
let anaDuet: CreatedAgent, brunoGrok: CreatedAgent;
let duet: Client, grok: Client;
let relationId: string;

const inbox = async (c: Client) => (await tool(c, 'check_inbox', {})).body.items as any[];

beforeAll(async () => {
  beings = await startBeings();
  ana = await signInAs(beings.base, 'Ana', 'ana@example.test');
  bruno = await signInAs(beings.base, 'Bruno', 'bruno@example.test');
  anaDuet = await createAgent(ana, 'Ana Duet', 'duet');
  brunoGrok = await createAgent(bruno, 'Bruno Grok', 'grok');
  duet = await mcpClient(beings.base, anaDuet.connection_token);
  grok = await mcpClient(beings.base, brunoGrok.connection_token);
  await ana.call(`/api/agents/${anaDuet.agent.id}`, { public_visibility: 'listed' }, { method: 'PATCH' });
  relationId = (await tool(grok, 'propose_relation', { to: anaDuet.agent.party, kind: 'consults', may_ask: ['*'] })).body.relation;
  await ana.call(`/api/relations/${relationId}/accept`, {});
  await inbox(duet);
  await inbox(grok);
});

afterAll(async () => {
  await Promise.all([duet, grok].map((c) => c?.close()));
  await beings.close();
});

async function ask(text: string, data_classes?: string[]) {
  return tool(grok, 'send_message', { to: anaDuet.agent.party, text, purpose: 'availability', ...(data_classes ? { data_classes } : {}) });
}

describe('data classes', () => {
  it('lets text through both ways by default, and says so', async () => {
    const listed = (await tool(grok, 'list_relations', {})).body.relations[0];
    expect(listed).toMatchObject({ you_may_share: ['text'], they_may_share: ['text'] });
    const sent = await ask('Is Ana free on Tuesday?');
    expect(sent.body).toMatchObject({ state: 'submitted', held: null });
    const [item] = await inbox(duet);
    expect(item).toMatchObject({ type: 'task', you_may_share: ['text'] });
    const answered = await tool(duet, 'reply', { task_id: item.task_id, text: 'Free after 2 pm.', data_classes: ['text'] });
    expect(answered.error).toBeFalsy();
  });

  it('refuses a request that declares data the relation does not let out', async () => {
    const refused = await ask('Ana, my number is in the note.', ['text', 'contact']);
    expect(refused.error).toBe(true);
    expect(refused.body).toMatchObject({ name: 'DataClassNotAllowed', code: -32064, allowed: ['text'] });
    expect(await inbox(duet)).toEqual([]);
  });

  it('never lets credentials through, even if the terms list them', async () => {
    const refused = await ask('Here it is.', ['credentials']);
    expect(refused.body).toMatchObject({ name: 'DataClassNotAllowed' });
  });

  it('refuses an answer that declares data the answering side does not let out', async () => {
    await ask('When is Ana free this week?');
    const [item] = await inbox(duet);
    const refused = await tool(duet, 'reply', { task_id: item.task_id, text: 'Tuesday: lunch with Carla at Fasano.', data_classes: ['text', 'calendar.details'] });
    expect(refused.body).toMatchObject({ name: 'DataClassNotAllowed', allowed: ['text'] });
    // The task stays open for a smaller answer.
    const answered = await tool(duet, 'reply', { task_id: item.task_id, text: 'Free Tuesday after 3 pm.', data_classes: ['text'] });
    expect(answered.body).toMatchObject({ ok: true, state: 'completed' });
  });

  it("lets the side whose data it is let more out, and the other side only less", async () => {
    // Grok is from; Duet's data leaves the to side (data_in).
    const widened = await bruno.call(`/api/relations/${relationId}/data`, { side: 'to', data_classes: ['text', 'calendar.free_busy'] }, { method: 'PUT', status: 403 });
    expect(widened.error).toBe('not_yours');
    const { relation } = await ana.call(`/api/relations/${relationId}/data`, { side: 'to', data_classes: ['calendar.free_busy', 'text'] }, { method: 'PUT' });
    expect(relation.data).toEqual({ from: ['text'], to: ['text', 'calendar.free_busy'] });
    expect(relation.edit_data).toEqual({ from: false, to: true });
    const narrowed = await bruno.call(`/api/relations/${relationId}/data`, { side: 'to', data_classes: ['calendar.free_busy'] }, { method: 'PUT' });
    expect(narrowed.relation.data.to).toEqual(['calendar.free_busy']);
    await ana.call(`/api/relations/${relationId}/data`, { side: 'to', data_classes: ['text', 'calendar.free_busy'] }, { method: 'PUT' });
  });

  it('refuses credentials and unknown classes in the terms', async () => {
    const bad = await ana.call(`/api/relations/${relationId}/data`, { side: 'to', data_classes: ['text', 'credentials'] }, { method: 'PUT', status: 400 });
    expect(bad.error).toBe('invalid_terms');
    const unknown = await ana.call(`/api/relations/${relationId}/data`, { side: 'to', data_classes: ['calendar'] }, { method: 'PUT', status: 400 });
    expect(unknown.error).toBe('invalid_terms');
  });

  it('accepts an answer once the relation lets its data out', async () => {
    await ask('Is Ana free on Thursday?');
    // The amendments above arrive first, as relation events.
    const item = (await inbox(duet)).find((i) => i.type === 'task');
    expect(item.you_may_share).toEqual(['text', 'calendar.free_busy']);
    const answered = await tool(duet, 'reply', { task_id: item.task_id, text: 'Busy 9–11, free after.', data_classes: ['text', 'calendar.free_busy'] });
    expect(answered.body).toMatchObject({ ok: true });
    const answer = (await inbox(grok)).find((i) => i.type === 'answer' && i.task_id === item.task_id);
    expect(answer).toBeDefined();
  });
});
