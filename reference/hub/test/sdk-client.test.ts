import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { EntenteClient, EntenteError, speaks, tasksIn } from '@entente/sdk';
import { createAgent, signInAs, startBeings, type CreatedAgent, type Session } from './helpers.js';

/** The TypeScript SDK's client against a whole Beings hub, on each agent's own MCP URL. */
let beings: Awaited<ReturnType<typeof startBeings>>;
let ana: Session, bruno: Session;
let anaDuet: CreatedAgent, brunoGrok: CreatedAgent;
let duet: EntenteClient, grok: EntenteClient;

beforeAll(async () => {
  beings = await startBeings();
  ana = await signInAs(beings.base, 'Ana', 'ana@example.test');
  bruno = await signInAs(beings.base, 'Bruno', 'bruno@example.test');
  anaDuet = await createAgent(ana, 'Ana Duet', 'duet');
  brunoGrok = await createAgent(bruno, 'Bruno Grok', 'grok');
  await bruno.call(`/api/agents/${brunoGrok.agent.id}`, { public_visibility: 'listed' }, { method: 'PATCH' });
  duet = await EntenteClient.connect({ url: anaDuet.mcp_url, token: anaDuet.connection_token });
  grok = await EntenteClient.connect({ url: brunoGrok.mcp_url, token: brunoGrok.connection_token });
});

afterAll(async () => {
  await Promise.all([duet, grok].map((c) => c?.close()));
  await beings.close();
});

describe('EntenteClient on Beings', () => {
  it('reads whoami and speaks its version', async () => {
    const me = await duet.whoami();
    expect(me.agent).toMatch(/^agent:/);
    expect(speaks(me)).toBe(true);
  });

  it('throws RelationRequired before a relation, and works after one', async () => {
    const before = await duet.sendMessage({ to: brunoGrok.agent.party, text: 'Hi', purpose: 'ask' }).catch((e) => e);
    expect(before).toBeInstanceOf(EntenteError);
    expect(before.is('RelationRequired')).toBe(true);

    const [card] = (await duet.findAgents({ query: 'Bruno' })).agents;
    const proposed = await duet.proposeRelation({ to: card!.id, kind: 'consults' });
    expect(proposed).toMatchObject({ state: 'proposed', awaiting: 'other_owner' });
    await bruno.call(`/api/relations/${'relation' in proposed ? proposed.relation : ''}/accept`, {});

    const sent = await duet.sendMessage({ to: card!.id, text: 'What is on your desk this week?', purpose: 'ask' });
    const [task] = tasksIn(await grok.inbox());
    expect(task).toMatchObject({ task_id: sent.task_id, purpose: 'ask' });
    await grok.answer(task!, 'Two reviews and a launch.');
    const items = await duet.inbox();
    expect(items.map((i) => i.type)).toContain('relation_event');
    expect(items.find((i) => i.type === 'answer')).toMatchObject({ task_id: sent.task_id, state: 'completed' });
    expect((await duet.getTask(sent.task_id)).state).toBe('completed');
  });
});
