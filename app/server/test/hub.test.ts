import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Client } from '@modelcontextprotocol/client';
import { createAgent, mcpClient, signInAs, startAtrium, tool, type CreatedAgent, type Session } from './helpers.js';

/**
 * The Entente model in Atrium: organizations and teams, relations with
 * persons, agents and groups, and messages that only flow under an active
 * relation (spec 01 1.8, spec 02 2.10, spec 06).
 *
 * Ana runs the organization Casa Verde and its team Events. Bruno joins both.
 * Carla is added by e-mail. Dana is an outsider.
 */
let atrium: Awaited<ReturnType<typeof startAtrium>>;
let base: string;
let ana: Session, bruno: Session, carla: Session, dana: Session;
let org: { id: string; key: string; party: string };
let team: { id: string; key: string; party: string };
let anaDuet: CreatedAgent, anaSecond: CreatedAgent, brunoGrok: CreatedAgent, danaBot: CreatedAgent;
let duet: Client, second: Client, grok: Client, dot: Client;

beforeAll(async () => {
  atrium = await startAtrium();
  base = atrium.base;
  ana = await signInAs(base, 'Ana', 'ana@example.test');
  bruno = await signInAs(base, 'Bruno', 'bruno@example.test');
  carla = await signInAs(base, 'Carla', 'carla@example.test');
  dana = await signInAs(base, 'Dana', 'dana@example.test');
  anaDuet = await createAgent(ana, 'Ana Duet', 'duet');
  anaSecond = await createAgent(ana, 'Ana Second', 'dots');
  brunoGrok = await createAgent(bruno, 'Bruno Grok', 'grok');
  danaBot = await createAgent(dana, 'Dana Bot', 'openbot');
  duet = await mcpClient(base, anaDuet.connection_token);
  second = await mcpClient(base, anaSecond.connection_token);
  grok = await mcpClient(base, brunoGrok.connection_token);
  dot = await mcpClient(base, danaBot.connection_token);
});

afterAll(async () => {
  await Promise.all([duet, second, grok, dot].map((c) => c?.close()));
  await atrium.close();
});

describe('organizations and teams', () => {
  it('lets anyone create an organization, and its admins create teams', async () => {
    org = (await ana.call('/api/orgs', { name: 'Casa Verde' }, { status: 201 })).group;
    expect(org.party).toBe(`org:casa-verde@127.0.0.1:${new URL(base).port}`);
    team = (await ana.call(`/api/groups/${org.id}/teams`, { name: 'Events' }, { status: 201 })).group;
    expect(team.party).toMatch(/^team:casa-verde\.events@/);
    const { groups } = await ana.call('/api/groups');
    expect(groups.map((g: { key: string; role: string }) => [g.key, g.role])).toEqual(
      expect.arrayContaining([
        [org.key, 'owner'],
        [team.key, 'owner'],
      ]),
    );
  });

  it('joins people with an invitation link', async () => {
    const invite = await ana.call(`/api/groups/${org.id}/invites`, { role: 'member' }, { status: 201 });
    expect(invite.url).toBe(`${base}/invite/${invite.token}`);
    const preview = await (await fetch(`${base}/api/invites/${invite.token}`)).json();
    expect(preview).toMatchObject({ group: { name: 'Casa Verde', kind: 'org' }, role: 'member', signed_in: false });
    await bruno.call(`/api/invites/${invite.token}/accept`, {});
    const detail = await bruno.call(`/api/groups/${org.id}`);
    expect(detail.role).toBe('member');
    expect(detail.members.map((m: { party: { name: string } }) => m.party.name).sort()).toEqual(['Ana', 'Bruno']);
  });

  it('keeps team members inside the organization', async () => {
    const invite = await ana.call(`/api/groups/${team.id}/invites`, {}, { status: 201 });
    await dana.call(`/api/invites/${invite.token}/accept`, {}, { status: 409 });
    await bruno.call(`/api/invites/${invite.token}/accept`, {});
    expect((await bruno.call(`/api/groups/${team.id}`)).role).toBe('member');
  });

  it('adds a person with an account by e-mail; they accept', async () => {
    await ana.call(`/api/groups/${org.id}/members`, { email: 'nobody@example.test' }, { status: 404 });
    const { relation } = await ana.call(`/api/groups/${org.id}/members`, { email: 'carla@example.test', role: 'member' }, { status: 201 });
    expect(relation.state).toBe('proposed');
    const { approvals } = await carla.call('/api/approvals');
    expect(approvals.map((a: { id: string }) => a.id)).toContain(relation.id);
    await carla.call(`/api/relations/${relation.id}/accept`, {});
    expect((await carla.call(`/api/groups/${org.id}`)).role).toBe('member');
  });

  it('gives members no admin powers, and keeps an owner', async () => {
    await bruno.call(`/api/groups/${org.id}/teams`, { name: 'Bruno team' }, { status: 403 });
    await bruno.call(`/api/groups/${org.id}/invites`, {}, { status: 403 });
    await dana.call(`/api/groups/${org.id}`, undefined, { status: 404 });
    const detail = await ana.call(`/api/groups/${org.id}`);
    const own = detail.members.find((m: { party: { name: string } }) => m.party.name === 'Ana');
    await ana.call(`/api/relations/${own.membership}/revoke`, {}, { status: 409 });
  });
});

describe('access through a group', () => {
  it('shares an agent with a team in one step when the person runs both', async () => {
    const { relation } = await ana.call('/api/relations', { kind: 'consults', from: team.key, to: anaDuet.agent.key }, { status: 201 });
    expect(relation).toMatchObject({ state: 'active', signed: false });
  });

  it('links a member\'s agent to the team after an admin accepts', async () => {
    const { relation } = await bruno.call(`/api/groups/${team.id}/agents`, { agent_id: brunoGrok.agent.id }, { status: 201 });
    expect(relation.state).toBe('proposed');
    const { approvals } = await ana.call('/api/approvals');
    // The organization link comes with the team link.
    const links = approvals.filter((a: { kind: string; from: { key: string } }) => a.kind === 'member_of' && a.from.key === brunoGrok.agent.key);
    expect(links).toHaveLength(2);
    for (const link of links) await ana.call(`/api/relations/${link.id}/accept`, {});
    const who = (await tool(grok, 'whoami')).body;
    expect(who.groups).toEqual(expect.arrayContaining([org.party, team.party]));
  });

  it('lets a team agent find and write to the shared agent, naming the team', async () => {
    const found = (await tool(grok, 'find_agents')).body.agents;
    const card = found.find((c: { id: string }) => c.id === anaDuet.agent.party);
    expect(card).toMatchObject({ can_message: true });
    expect(card.content.untrusted).toBe(true);

    const sent = await tool(grok, 'send_message', { to: anaDuet.agent.party, text: 'Is Ana free on Tuesday?', purpose: 'availability' });
    expect(sent.error).toBe(false);
    expect(sent.body).toMatchObject({ state: 'submitted', via: team.party });

    const inbox = (await tool(duet, 'check_inbox')).body.items;
    const task = inbox.find((i: { type: string }) => i.type === 'task');
    expect(task).toMatchObject({ from: brunoGrok.agent.party, via: team.party, purpose: 'availability' });
    expect(task.content).toMatchObject({ untrusted: true, text: 'Is Ana free on Tuesday?', from_name: 'Bruno Grok' });

    await tool(duet, 'reply', { task_id: task.task_id, text: 'Free after 14:00.' });
    const answers = (await tool(grok, 'check_inbox')).body.items.filter((i: { type: string }) => i.type === 'answer');
    expect(answers[0]).toMatchObject({ task_id: sent.body.task_id, state: 'completed', content: { text: 'Free after 14:00.' } });
    expect((await tool(grok, 'get_task', { task_id: sent.body.task_id })).body.state).toBe('completed');
  });

  it('lets a team member write from Atrium', async () => {
    const { directory } = { directory: (await bruno.call('/api/directory')).agents };
    expect(directory.find((a: { key: string }) => a.key === anaDuet.agent.key)).toMatchObject({ can_message: true, mine: false });
    const { conversation } = await bruno.call('/api/conversations', { to: anaDuet.agent.key, text: 'Hello from Bruno' }, { status: 201 });
    expect(conversation.via.key).toBe(team.key);
    const item = (await tool(duet, 'check_inbox')).body.items.find((i: { task_id: string }) => i.task_id === conversation.id);
    expect(item.from).toMatch(/^person:bruno@/);
    await tool(duet, 'reply', { task_id: conversation.id, text: 'Hi Bruno', state: 'input_required' });
    const thread = await bruno.call(`/api/conversations/${conversation.id}`);
    expect(thread.conversation.state).toBe('input_required');
    expect(thread.can_write).toBe(true);
    await bruno.call(`/api/conversations/${conversation.id}/messages`, { text: 'Tuesday, please' }, { status: 201 });
    expect((await bruno.call(`/api/conversations/${conversation.id}`)).messages).toHaveLength(3);
  });

  it('refuses outsiders with RelationRequired', async () => {
    expect((await tool(dot, 'find_agents')).body.agents.map((c: { id: string }) => c.id)).not.toContain(anaDuet.agent.party);
    const refused = await tool(dot, 'send_message', { to: anaDuet.agent.party, text: 'let me in' });
    expect(refused.error).toBe(true);
    expect(refused.body).toMatchObject({ code: -32060, name: 'RelationRequired' });
    await dana.call('/api/conversations', { to: anaDuet.agent.key, text: 'hi' }, { status: 403 });
    await dana.call(`/api/agents/${anaDuet.agent.id}`, undefined, { status: 404 });
  });

  it('ends access when a member leaves, for them and their agents', async () => {
    const detail = await bruno.call(`/api/groups/${team.id}`);
    const mine = detail.members.find((m: { party: { name: string } }) => m.party.name === 'Bruno');
    await bruno.call(`/api/relations/${mine.membership}/revoke`, {});
    const refused = await tool(grok, 'send_message', { to: anaDuet.agent.party, text: 'still there?' });
    expect(refused.body.name).toBe('RelationRequired');
    expect((await tool(grok, 'whoami')).body.groups).toEqual([org.party]);
    await bruno.call('/api/conversations', { to: anaDuet.agent.key, text: 'hi' }, { status: 403 });
  });
});

describe('connecting agents', () => {
  it('lets an agent propose, and only the other owner accept', async () => {
    await ana.call(`/api/agents/${anaDuet.agent.id}`, { public_visibility: 'listed' }, { method: 'PATCH' });
    expect((await tool(dot, 'find_agents', { query: 'duet' })).body.agents.map((c: { id: string }) => c.id)).toContain(anaDuet.agent.party);

    const proposed = (await tool(dot, 'propose_relation', { to: anaDuet.agent.party, kind: 'talks_to', note: 'Dana wants to plan a trip' })).body;
    expect(proposed).toMatchObject({ state: 'proposed', awaiting: 'the other owner' });

    const proposal = (await tool(duet, 'check_inbox')).body.items.find((i: { type: string }) => i.type === 'proposal');
    expect(proposal).toMatchObject({ relation: proposed.relation, from: danaBot.agent.party, content: { untrusted: true, note: 'Dana wants to plan a trip' } });
    expect((await tool(duet, 'update_relation', { relation: proposed.relation, action: 'accept' })).body.state).toBe('pending_owner');

    await dana.call(`/api/relations/${proposed.relation}/accept`, {}, { status: 403 });
    await ana.call(`/api/relations/${proposed.relation}/accept`, {});

    const events = (await tool(dot, 'check_inbox')).body.items.filter((i: { type: string }) => i.type === 'relation_event');
    expect(events.at(-1)).toMatchObject({ relation: proposed.relation, event: 'accepted', state: 'active' });

    // talks_to works both ways.
    expect((await tool(dot, 'send_message', { to: anaDuet.agent.party, text: 'Hi Duet', purpose: 'ask' })).error).toBe(false);
    expect((await tool(duet, 'send_message', { to: danaBot.agent.party, text: 'Hi Dana Bot', purpose: 'ask' })).error).toBe(false);
    const listed = (await tool(dot, 'list_relations')).body.relations;
    expect(listed.find((r: { relation: string }) => r.relation === proposed.relation)).toMatchObject({ kind: 'talks_to', can_ask: true, with: anaDuet.agent.party });
  });

  it('stops messages as soon as either side suspends', async () => {
    const [rel] = (await tool(dot, 'list_relations', { with: anaDuet.agent.party })).body.relations;
    expect((await tool(dot, 'update_relation', { relation: rel.relation, action: 'suspend' })).body.state).toBe('suspended');
    expect((await tool(duet, 'send_message', { to: danaBot.agent.party, text: 'hello?' })).body.name).toBe('RelationRequired');
    // Only the side that suspended can resume.
    await ana.call(`/api/relations/${rel.relation}/resume`, {}, { status: 403 });
    expect((await tool(dot, 'update_relation', { relation: rel.relation, action: 'resume' })).body.state).toBe('active');
  });

  it('shows an owner\'s agents to each other, but they still need a relation', async () => {
    const found = (await tool(second, 'find_agents')).body.agents;
    expect(found.find((c: { id: string }) => c.id === anaDuet.agent.party)).toMatchObject({ same_owner: true, can_message: false });
    expect((await tool(second, 'send_message', { to: anaDuet.agent.party, text: 'hi' })).body.name).toBe('RelationRequired');
    const { relation } = await ana.call('/api/relations', { kind: 'talks_to', from: anaSecond.agent.key, to: anaDuet.agent.key }, { status: 201 });
    expect(relation.state).toBe('active');
    expect((await tool(second, 'send_message', { to: anaDuet.agent.party, text: 'hi', purpose: 'ask' })).error).toBe(false);
  });

  it('gives access to one person by e-mail', async () => {
    const { relation } = await ana.call('/api/relations', { kind: 'consults', from: 'dana@example.test', to: anaSecond.agent.key }, { status: 201 });
    expect(relation.state).toBe('proposed');
    await dana.call('/api/conversations', { to: anaSecond.agent.key, text: 'hi' }, { status: 403 });
    await dana.call(`/api/relations/${relation.id}/accept`, {});
    await dana.call('/api/conversations', { to: anaSecond.agent.key, text: 'hi' }, { status: 201 });
  });

  it('shows a person the agents their own agents have relations with', async () => {
    const seen = (await ana.call('/api/directory')).agents.find((a: { key: string }) => a.key === danaBot.agent.key);
    expect(seen).toMatchObject({ mine: false, can_message: false, relation: { kind: 'talks_to', state: 'active' } });
    // Dana Bot is private and Bruno's agents have no relation with it.
    expect((await bruno.call('/api/directory')).agents.map((a: { key: string }) => a.key)).not.toContain(danaBot.agent.key);
  });

  it('lets an owner always write to their own agent', async () => {
    await ana.call('/api/conversations', { to: anaDuet.agent.key, text: 'Note to self' }, { status: 201 });
    const { conversations } = await ana.call(`/api/conversations?agent=${anaDuet.agent.id}`);
    expect(conversations.length).toBeGreaterThan(2);
  });
});
