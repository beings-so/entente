import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Client } from '@modelcontextprotocol/client';
import { createAgent, mcpClient, signInAs, startAtrium, tool, type CreatedAgent, type Session } from './helpers.js';

/**
 * The review of an agent's first messages under a new relation, Atrium's own
 * rule: spec 02, 2.3 lets each side ask a person more often than the terms do.
 *
 * Bruno's Grok consults Ana's Duet, with the hub's default of 2 first messages.
 */
let atrium: Awaited<ReturnType<typeof startAtrium>>;
let ana: Session, bruno: Session;
let anaDuet: CreatedAgent, brunoGrok: CreatedAgent;
let duet: Client, grok: Client;
let relationId: string;

const inbox = async (c: Client) => (await tool(c, 'check_inbox', {})).body.items as any[];
const held = async (s: Session) => ((await s.call('/api/approvals')) as { held: any[] }).held;
const ask = (text: string) => tool(grok, 'send_message', { to: anaDuet.agent.party, text, purpose: 'availability' });

beforeAll(async () => {
  atrium = await startAtrium({ TRUST_REVIEW: '2' });
  ana = await signInAs(atrium.base, 'Ana', 'ana@example.test');
  bruno = await signInAs(atrium.base, 'Bruno', 'bruno@example.test');
  anaDuet = await createAgent(ana, 'Ana Duet', 'duet');
  brunoGrok = await createAgent(bruno, 'Bruno Grok', 'grok');
  duet = await mcpClient(atrium.base, anaDuet.connection_token);
  grok = await mcpClient(atrium.base, brunoGrok.connection_token);
  await ana.call(`/api/agents/${anaDuet.agent.id}`, { public_visibility: 'listed' }, { method: 'PATCH' });
  relationId = (await tool(grok, 'propose_relation', { to: anaDuet.agent.party, kind: 'consults', may_ask: ['*'] })).body.relation;
  await ana.call(`/api/relations/${relationId}/accept`, {});
  await inbox(duet);
  await inbox(grok);
});

afterAll(async () => {
  await Promise.all([duet, grok].map((c) => c?.close()));
  await atrium.close();
});

describe('the first messages under a relation', () => {
  it("wait for the sending agent's own person, until it has sent its number", async () => {
    const first = await ask('Is Ana free on Tuesday?');
    expect(first.body).toMatchObject({
      awaiting: 'owner',
      held: { reasons: ['one of the first messages your agent sends under this relation (1 of 2)'] },
    });
    expect(await held(ana)).toEqual([]);
    const [h] = await held(bruno);
    expect(h).toMatchObject({ kind: 'request', side: 'sending', trust_period: true, options: ['once', 'trust', 'decline'] });
    await bruno.call(`/api/held/${h.id}`, { decision: 'once' });

    // Duet's first answer waits for Ana in turn.
    const [task] = await inbox(duet);
    const answer = await tool(duet, 'reply', { task_id: task.task_id, text: 'Free after 2 pm.' });
    expect(answer.body.held).toMatchObject({ reasons: ['one of the first messages your agent sends under this relation (1 of 2)'] });
    const [a] = await held(ana);
    expect(a).toMatchObject({ kind: 'answer', side: 'sending', trust_period: true });
    await ana.call(`/api/held/${a.id}`, { decision: 'once' });
    expect((await inbox(grok)).find((i) => i.type === 'answer')).toBeTruthy();

    const second = await ask('And Wednesday?');
    expect(second.body.held.reasons).toEqual(['one of the first messages your agent sends under this relation (2 of 2)']);
    await bruno.call(`/api/held/${(await held(bruno))[0].id}`, { decision: 'once' });
    await inbox(duet);

    const third = await ask('And Thursday?');
    expect(third.body).toMatchObject({ awaiting: 'pickup', held: null });
    await inbox(duet);
  });

  it('end for one side when its person trusts the agent, and not for the other', async () => {
    expect((await ask('Friday?')).body.held).toBeNull();
    const [task] = await inbox(duet);
    await tool(duet, 'reply', { task_id: task.task_id, text: 'Busy.' });
    const [h] = await held(ana);
    expect(h.reasons).toEqual(['one of the first messages your agent sends under this relation (2 of 2)']);
    expect(await ana.call(`/api/held/${h.id}`, { decision: 'trust' })).toMatchObject({ state: 'delivered' });
    await inbox(grok);

    await ask('Saturday?');
    const [next] = await inbox(duet);
    expect((await tool(duet, 'reply', { task_id: next.task_id, text: 'Free.' })).body.held).toBeNull();
    await inbox(grok);
  });

  it('take the number its person set for the agent, and none at 0', async () => {
    const own = await createAgent(bruno, 'Bruno Echo', 'other');
    expect((await bruno.call(`/api/agents/${own.agent.id}`)).trust_review_default).toBe(2);
    await bruno.call(`/api/agents/${own.agent.id}`, { trust_review: 21 }, { method: 'PATCH', status: 400 });
    const updated = await bruno.call(`/api/agents/${own.agent.id}`, { trust_review: 0 }, { method: 'PATCH' });
    expect(updated.agent.trust_review).toBe(0);

    const echo = await mcpClient(atrium.base, own.connection_token);
    const rel = (await tool(echo, 'propose_relation', { to: anaDuet.agent.party, kind: 'consults', may_ask: ['*'] })).body.relation;
    await ana.call(`/api/relations/${rel}/accept`, {});
    await inbox(duet);
    const sent = await tool(echo, 'send_message', { to: anaDuet.agent.party, text: 'Hi, is Ana in?', purpose: 'availability' });
    expect(sent.body).toMatchObject({ awaiting: 'pickup', held: null });
    await echo.close();
  });
});
