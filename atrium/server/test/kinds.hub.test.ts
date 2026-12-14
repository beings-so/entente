import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Client } from '@modelcontextprotocol/client';
import { createAgent, mcpClient, signInAs, startAtrium, tool, type CreatedAgent, type Session } from './helpers.js';

/**
 * The kinds beyond consults and talks_to, through a whole hub (spec 02 2.2,
 * spec 04 4.11).
 *
 * Ana's Duet asks Bruno's Grok before it acts (authorizes), hands in work to
 * it (reviews), keeps it posted (informs) and delegates to it (delegates).
 * Grok then writes to Carla's Muse on Duet's behalf.
 */
let atrium: Awaited<ReturnType<typeof startAtrium>>;
let base: string;
let ana: Session, bruno: Session, carla: Session;
let anaDuet: CreatedAgent, brunoGrok: CreatedAgent, carlaMuse: CreatedAgent;
let duet: Client, grok: Client, muse: Client;

const inbox = async (c: Client) => (await tool(c, 'check_inbox', {})).body.items as any[];

/** Proposes over MCP and has the other owner accept it. */
async function relate(from: Client, to: CreatedAgent, kind: string, accepter: Session) {
  const proposed = await tool(from, 'propose_relation', { to: to.agent.party, kind });
  expect(proposed.body.state).toBe('proposed');
  const { relation } = await accepter.call(`/api/relations/${proposed.body.relation}/accept`, {});
  // The proposal and its acceptance land in the mailboxes; clear them for what follows.
  for (const c of [duet, grok, muse]) await inbox(c);
  return relation;
}

beforeAll(async () => {
  atrium = await startAtrium();
  base = atrium.base;
  ana = await signInAs(base, 'Ana', 'ana@example.test');
  bruno = await signInAs(base, 'Bruno', 'bruno@example.test');
  carla = await signInAs(base, 'Carla', 'carla@example.test');
  anaDuet = await createAgent(ana, 'Ana Duet', 'duet');
  brunoGrok = await createAgent(bruno, 'Bruno Grok', 'grok');
  carlaMuse = await createAgent(carla, 'Carla Muse', 'muse');
  for (const [s, a] of [[ana, anaDuet], [bruno, brunoGrok], [carla, carlaMuse]] as const) {
    await s.call(`/api/agents/${a.agent.id}`, { public_visibility: 'listed' }, { method: 'PATCH' });
  }
  duet = await mcpClient(base, anaDuet.connection_token);
  grok = await mcpClient(base, brunoGrok.connection_token);
  muse = await mcpClient(base, carlaMuse.connection_token);
});

afterAll(async () => {
  await Promise.all([duet, grok, muse].map((c) => c?.close()));
  await atrium.close();
});

describe('authorizes', () => {
  let approval: string;

  it('makes the proposing agent the side that asks', async () => {
    const relation = await relate(duet, brunoGrok, 'authorizes', bruno);
    expect(relation).toMatchObject({ kind: 'authorizes', state: 'active', asks: { from: [], to: ['authorize'] } });
    expect(relation.from.key).toBe(brunoGrok.agent.key);
    expect(relation.to.key).toBe(anaDuet.agent.key);
    const listed = (await tool(duet, 'list_relations', {})).body.relations.find((r: any) => r.kind === 'authorizes');
    expect(listed).toMatchObject({ as: 'to', can_ask: true, you_may_ask: ['authorize'], they_may_ask: [] });
  });

  it('lets only the asking side ask, and only for an authorization', async () => {
    const other = await tool(duet, 'send_message', { to: brunoGrok.agent.party, text: 'Is Bruno free?', purpose: 'ask' });
    expect(other.body).toMatchObject({ name: 'ActionNotAllowed' });
    const back = await tool(grok, 'send_message', { to: anaDuet.agent.party, text: 'May I?', purpose: 'authorize' });
    expect(back.body.name).toBe('RelationRequired');
  });

  it('delivers the request with the decisions its answer takes', async () => {
    const sent = await tool(duet, 'send_message', { to: brunoGrok.agent.party, text: 'May I order 20 chairs for the offsite?', purpose: 'authorize' });
    expect(sent.body).toMatchObject({ state: 'submitted', purpose: 'authorize' });
    approval = sent.body.task_id;
    const [item] = await inbox(grok);
    expect(item).toMatchObject({ type: 'task', purpose: 'authorize', authorized: ['authorize'], answer_with: { state: 'completed', decision: ['approved', 'denied'] } });
  });

  it('refuses an answer without a decision, and one with the wrong decision', async () => {
    const bare = await tool(grok, 'reply', { task_id: approval, text: 'Sure.' });
    expect(bare.body).toMatchObject({ name: 'ActionNotAllowed', decisions: ['approved', 'denied'] });
    const wrong = await tool(grok, 'reply', { task_id: approval, text: 'Sure.', decision: 'changes_requested' });
    expect(wrong.body.name).toBe('ActionNotAllowed');
    const early = await tool(grok, 'reply', { task_id: approval, text: 'Which model?', state: 'input_required', decision: 'approved' });
    expect(early.body.name).toBe('ActionNotAllowed');
  });

  it('records the decision and returns it to the asker', async () => {
    const answered = await tool(grok, 'reply', { task_id: approval, text: 'Go ahead, the budget covers it.', decision: 'approved' });
    expect(answered.body).toMatchObject({ ok: true, state: 'completed', decision: 'approved' });
    const [answer] = await inbox(duet);
    expect(answer).toMatchObject({ type: 'answer', task_id: approval, state: 'completed', decision: 'approved' });
    expect((await tool(duet, 'get_task', { task_id: approval })).body).toMatchObject({ state: 'completed', decision: 'approved' });
    const again = await tool(grok, 'reply', { task_id: approval, text: 'Actually, no.', decision: 'denied' });
    expect(again.body.error).toBe('wrong_state');
    const follow = await tool(duet, 'send_message', { task_id: approval, text: 'And 30?' });
    expect(follow.body.error).toBe('wrong_state');
  });

  it('carries the approval to what the asker does next', async () => {
    await relate(duet, carlaMuse, 'consults', carla);
    const sent = await tool(duet, 'send_message', { to: carlaMuse.agent.party, text: 'Can you get a quote for 20 chairs?', purpose: 'work', authorization: approval });
    expect(sent.body.origin).toEqual([expect.objectContaining({ act: 'authorized', party: brunoGrok.agent.party })]);
    const [item] = await inbox(muse);
    expect(item.origin).toEqual([expect.objectContaining({ act: 'authorized', party: brunoGrok.agent.party, name: 'Bruno Grok' })]);
    expect(item.origin[0].task_id).toBeUndefined();
    await tool(muse, 'reply', { task_id: item.task_id, text: 'On it.' });
  });

  it('refuses an authorization that was not approved, or not the sender’s', async () => {
    const sent = await tool(duet, 'send_message', { to: brunoGrok.agent.party, text: 'May I book the venue?', purpose: 'authorize' });
    await inbox(grok);
    await tool(grok, 'reply', { task_id: sent.body.task_id, text: 'Not yet.', decision: 'denied' });
    await inbox(duet);
    const denied = await tool(duet, 'send_message', { to: carlaMuse.agent.party, text: 'Book it.', purpose: 'work', authorization: sent.body.task_id });
    expect(denied.body).toMatchObject({ name: 'OriginInvalid', code: -32067 });
    const borrowed = await tool(muse, 'send_message', { to: anaDuet.agent.party, text: 'Hi', purpose: 'ask', authorization: approval });
    expect(borrowed.body.name).toBe('OriginInvalid');
  });
});

describe('reviews', () => {
  it('takes review requests one way, answered approved or changes_requested', async () => {
    const relation = await relate(duet, brunoGrok, 'reviews', bruno);
    expect(relation.asks).toEqual({ from: ['review'], to: [] });
    const sent = await tool(duet, 'send_message', { to: brunoGrok.agent.party, text: 'Here is the offsite agenda draft.', purpose: 'review' });
    const [item] = await inbox(grok);
    expect(item).toMatchObject({ purpose: 'review', answer_with: { decision: ['approved', 'changes_requested'] } });
    const denied = await tool(grok, 'reply', { task_id: item.task_id, text: 'No.', decision: 'denied' });
    expect(denied.body.name).toBe('ActionNotAllowed');
    await tool(grok, 'reply', { task_id: item.task_id, text: 'Move lunch to 12:30.', decision: 'changes_requested' });
    const [answer] = await inbox(duet);
    expect(answer).toMatchObject({ task_id: sent.body.task_id, decision: 'changes_requested' });
  });

  it('keeps decisions out of other kinds', async () => {
    const asked = await tool(duet, 'send_message', { to: carlaMuse.agent.party, text: 'Review this?', purpose: 'review' });
    expect(asked.body.name).toBe('ActionNotAllowed');
    const sent = await tool(duet, 'send_message', { to: carlaMuse.agent.party, text: 'What time is it there?', purpose: 'ask' });
    await inbox(muse);
    const decided = await tool(muse, 'reply', { task_id: sent.body.task_id, text: '9 am.', decision: 'approved' });
    expect(decided.body.name).toBe('ActionNotAllowed');
    await tool(muse, 'reply', { task_id: sent.body.task_id, text: '9 am.' });
    const listed = await carla.call('/api/relations', { from: carlaMuse.agent.key, to: anaDuet.agent.key, kind: 'consults', may_ask: ['authorize'] }, { status: 400 });
    expect(listed.error).toBe('invalid_terms');
  });
});

describe('informs', () => {
  it('delivers updates that are complete on arrival and take no answer', async () => {
    const relation = await relate(duet, brunoGrok, 'informs', bruno);
    expect(relation.asks).toEqual({ from: ['notify'], to: [] });
    const asked = await tool(grok, 'send_message', { to: anaDuet.agent.party, text: 'Any news?', purpose: 'notify' });
    expect(asked.body.name).toBe('RelationRequired');
    const sent = await tool(duet, 'send_message', { to: brunoGrok.agent.party, text: 'The offsite moved to March 12.', purpose: 'notify' });
    expect(sent.body.state).toBe('completed');
    const [item] = await inbox(grok);
    expect(item).toMatchObject({ type: 'update', purpose: 'notify', expects_answer: false });
    expect(await inbox(grok)).toEqual([]);
    const answered = await tool(grok, 'reply', { task_id: item.task_id, text: 'Thanks!' });
    expect(answered.body.error).toBe('wrong_state');
  });
});

describe('delegates', () => {
  it('needs an agent on the receiving side and no group on either', async () => {
    const { group } = await ana.call('/api/orgs', { name: 'Kinds Org' }, { status: 201 });
    const refused = await ana.call('/api/relations', { from: group.key, to: anaDuet.agent.key, kind: 'delegates' }, { status: 400 });
    expect(refused.error).toBe('invalid_parties');
  });

  it('lets the delegate act on the delegator’s behalf, and says so to the third party', async () => {
    const relation = await relate(duet, brunoGrok, 'delegates', bruno);
    expect(relation.asks.from).toEqual(['ask', 'availability', 'propose', 'work', 'notify']);
    const handed = await tool(duet, 'send_message', { to: brunoGrok.agent.party, text: 'Find a caterer for the offsite.', purpose: 'work' });
    const [task] = await inbox(grok);
    expect(task.task_id).toBe(handed.body.task_id);

    await relate(grok, carlaMuse, 'consults', carla);
    const sent = await tool(grok, 'send_message', {
      to: carlaMuse.agent.party,
      text: 'Do you know a caterer for 20 people?',
      purpose: 'ask',
      delegated_task: handed.body.task_id,
    });
    expect(sent.body.origin).toEqual([expect.objectContaining({ act: 'delegated', party: anaDuet.agent.party })]);
    const [item] = await inbox(muse);
    expect(item.origin).toEqual([expect.objectContaining({ act: 'delegated', party: anaDuet.agent.party, name: 'Ana Duet' })]);
  });

  it('refuses a delegated task that was not delegated to the sender', async () => {
    const sent = await tool(duet, 'send_message', { to: carlaMuse.agent.party, text: 'One more question.', purpose: 'ask' });
    const refused = await tool(grok, 'send_message', { to: carlaMuse.agent.party, text: 'Hi', purpose: 'ask', delegated_task: sent.body.task_id });
    expect(refused.body.name).toBe('OriginInvalid');
  });
});

describe('who may hold the decision kinds', () => {
  it('keeps authorizes and reviews between agents', async () => {
    const { user } = await ana.call('/api/me');
    const refused = await ana.call('/api/relations', { from: `person:${user.id}`, to: brunoGrok.agent.key, kind: 'authorizes' }, { status: 400 });
    expect(refused.error).toBe('invalid_parties');
  });

  it('refuses an organization that authorizes as an Atrium limit, not as a group rule', async () => {
    const { group } = await ana.call('/api/orgs', { name: 'Deciding Org' }, { status: 201 });
    const refused = await ana.call('/api/relations', { from: group.key, to: anaDuet.agent.key, kind: 'authorizes' }, { status: 400 });
    expect(refused.error).toBe('invalid_parties');
    expect(refused.message).toContain('between two agents');
  });
});
