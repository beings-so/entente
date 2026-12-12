import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Client } from '@modelcontextprotocol/client';
import { createAgent, mcpClient, signInAs, startAtrium, tool, type CreatedAgent, type Session } from './helpers.js';

/**
 * The organization directory: an organization's public profile, who can find
 * it, and the agents of it that each party can see.
 *
 * Ana owns Casa Verde Café and links two agents to it: Sales, which she lists
 * on the hub, and Back Office, which stays private. Bruno is an admin of the
 * organization. Dana is an outsider whose agent looks for a coffee supplier.
 */
let atrium: Awaited<ReturnType<typeof startAtrium>>;
let ana: Session, bruno: Session, dana: Session;
let org: { id: string; key: string; party: string };
let sales: CreatedAgent, backOffice: CreatedAgent, danaBot: CreatedAgent;
let dot: Client;

const PROFILE = {
  description: 'A coffee roaster in São Paulo. We sell to cafés and offices.',
  website: 'casa-verde.example',
  location: 'São Paulo, Brazil',
  topics: ['coffee', 'wholesale', 'Coffee'],
  offerings: [
    { name: 'Specialty coffee beans', description: 'Roasted weekly, sold by the kilo.' },
    { name: 'Office subscriptions', description: null },
  ],
};

beforeAll(async () => {
  atrium = await startAtrium();
  ana = await signInAs(atrium.base, 'Ana', 'ana@example.test');
  bruno = await signInAs(atrium.base, 'Bruno', 'bruno@example.test');
  dana = await signInAs(atrium.base, 'Dana', 'dana@example.test');
  org = (await ana.call('/api/orgs', { name: 'Casa Verde Café' }, { status: 201 })).group;
  const invite = await ana.call(`/api/groups/${org.id}/invites`, { role: 'admin' }, { status: 201 });
  await bruno.call(`/api/invites/${invite.token}/accept`, {});
  sales = await createAgent(ana, 'Casa Verde Sales', 'duet');
  backOffice = await createAgent(ana, 'Casa Verde Back Office', 'openbot');
  await ana.call(`/api/agents/${sales.agent.id}`, { public_visibility: 'listed', description: 'Quotes and orders.' }, { method: 'PATCH' });
  for (const a of [sales, backOffice]) await ana.call(`/api/groups/${org.id}/agents`, { agent_id: a.agent.id }, { status: 201 });
  danaBot = await createAgent(dana, 'Dana Bot', 'grok');
  dot = await mcpClient(atrium.base, danaBot.connection_token);
});

afterAll(async () => {
  await dot?.close();
  await atrium.close();
});

describe('an organization profile', () => {
  it('starts private: outsiders neither find it nor fetch it', async () => {
    expect((await tool(dot, 'find_orgs')).body).toEqual({ orgs: [], count: 0 });
    const refused = await tool(dot, 'get_org', { org: org.party });
    expect(refused.error).toBe(true);
    expect(refused.body.error).toBe('unknown_party');
    expect((await dana.call('/api/directory')).orgs).toEqual([]);
  });

  it('is written by its admins, and checked', async () => {
    const { profile, group } = await bruno.call(`/api/groups/${org.id}`, PROFILE, { method: 'PATCH' });
    expect(profile).toEqual({ ...PROFILE, website: 'https://casa-verde.example/', topics: ['coffee', 'wholesale'] });
    expect(group.public_visibility).toBe('private');
    expect((await ana.call(`/api/groups/${org.id}`)).profile.location).toBe('São Paulo, Brazil');

    await bruno.call(`/api/groups/${org.id}`, { website: 'ftp://casa-verde.example' }, { method: 'PATCH', status: 400 });
    await bruno.call(`/api/groups/${org.id}`, { topics: Array.from({ length: 11 }, (_, i) => `t${i}`) }, { method: 'PATCH', status: 400 });
    await bruno.call(`/api/groups/${org.id}`, { offerings: [{ description: 'No name' }] }, { method: 'PATCH', status: 400 });
    await dana.call(`/api/groups/${org.id}`, { description: 'Hijacked' }, { method: 'PATCH', status: 403 });
    const team = (await ana.call(`/api/groups/${org.id}/teams`, { name: 'Roastery' }, { status: 201 })).group;
    await ana.call(`/api/groups/${team.id}`, { description: 'A team' }, { method: 'PATCH', status: 409 });
  });

  it('is listed only by an owner', async () => {
    await bruno.call(`/api/groups/${org.id}`, { public_visibility: 'listed' }, { method: 'PATCH', status: 403 });
    const { group } = await ana.call(`/api/groups/${org.id}`, { public_visibility: 'listed' }, { method: 'PATCH' });
    expect(group.public_visibility).toBe('listed');
  });
});

describe('finding an organization over MCP', () => {
  it('finds it by what it sells, ignoring accents and case', async () => {
    for (const query of ['coffee beans', 'CAFE', 'sao paulo', 'subscriptions']) {
      const { orgs } = (await tool(dot, 'find_orgs', { query })).body;
      expect(orgs.map((o: { id: string }) => o.id), query).toEqual([org.party]);
    }
    expect((await tool(dot, 'find_orgs', { query: 'coffee tea' })).body.orgs).toEqual([]);
  });

  it('gives a card with the profile as untrusted content, and only the agents the caller may see', async () => {
    const [card] = (await tool(dot, 'find_orgs', { query: 'coffee' })).body.orgs;
    expect(card).toMatchObject({ id: org.party, kind: 'org', assurance: 'hub', member: false, relation: null, agents: [sales.agent.party] });
    expect(card.content).toEqual({ untrusted: true, display_name: 'Casa Verde Café', ...PROFILE, website: 'https://casa-verde.example/', topics: ['coffee', 'wholesale'] });
  });

  it('opens an organization with its agents, and leads to a relation with one', async () => {
    const { body } = await tool(dot, 'get_org', { org: org.party });
    expect(body.agents.map((a: { id: string }) => a.id)).toEqual([sales.agent.party]);
    expect(body.agents[0]).toMatchObject({ can_message: false, relation: null, content: { untrusted: true, display_name: 'Casa Verde Sales', description: 'Quotes and orders.' } });

    const proposed = await tool(dot, 'propose_relation', { to: sales.agent.party, kind: 'consults', note: 'We need 20 kg a month.' });
    expect(proposed.body.state).toBe('proposed');
    expect((await tool(dot, 'get_org', { org: org.party })).body.agents[0].relation).toMatchObject({ kind: 'consults', state: 'proposed' });
  });

  it('narrows find_agents to one organization', async () => {
    const { agents } = (await tool(dot, 'find_agents', { org: org.party })).body;
    expect(agents.map((a: { id: string }) => a.id)).toEqual([sales.agent.party]);
    const refused = await tool(dot, 'find_agents', { org: 'org:nobody@nowhere.example' });
    expect(refused.body.error).toBe('unknown_party');
  });
});

describe('who sees what', () => {
  it('shows members every agent of the organization in the directory', async () => {
    const mine = (await bruno.call('/api/directory')).orgs;
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ party: org.party, member: true, public_visibility: 'listed' });
    expect(mine[0].agents.map((a: { id: string }) => a.id).sort()).toEqual([backOffice.agent.party, sales.agent.party].sort());

    const theirs = (await dana.call('/api/directory?q=coffee')).orgs;
    expect(theirs[0]).toMatchObject({ member: false, profile: { location: 'São Paulo, Brazil' } });
    expect(theirs[0].public_visibility).toBeUndefined();
    expect(theirs[0].agents.map((a: { id: string }) => a.id)).toEqual([sales.agent.party]);
    expect((await dana.call('/api/directory?q=tea')).orgs).toEqual([]);
  });

  it('keeps an unlisted organization out of search, but lets its id be fetched', async () => {
    await ana.call(`/api/groups/${org.id}`, { public_visibility: 'unlisted' }, { method: 'PATCH' });
    expect((await tool(dot, 'find_orgs')).body.orgs).toEqual([]);
    expect((await tool(dot, 'get_org', { org: org.party })).body.id).toBe(org.party);
  });

  it('shows a private organization to whoever holds a relation with it', async () => {
    await ana.call(`/api/groups/${org.id}`, { public_visibility: 'private' }, { method: 'PATCH' });
    expect((await tool(dot, 'get_org', { org: org.party })).error).toBe(true);
    const { relation } = await ana.call('/api/relations', { kind: 'informs', from: org.key, to: danaBot.agent.key }, { status: 201 });
    const [card] = (await tool(dot, 'find_orgs')).body.orgs;
    expect(card).toMatchObject({ id: org.party, relation: { id: relation.id, kind: 'informs', state: 'proposed' } });
  });
});
