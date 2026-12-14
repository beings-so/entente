import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAgent, signInAs, startBeings, type CreatedAgent, type Session } from './helpers.js';

/**
 * The network: each person sees the parties around them and the relations
 * between them, and nothing they could not see elsewhere in Beings.
 */
describe('the network', () => {
  let beings: Awaited<ReturnType<typeof startBeings>>;
  let ana: Session, bruno: Session, dana: Session;
  let duet: CreatedAgent, grok: CreatedAgent, dots: CreatedAgent;
  let org: { id: string; key: string }, team: { id: string; key: string };
  let anaKey: string, brunoKey: string;

  type Net = {
    me: string;
    nodes: { key: string; kind: string; name: string; mine: boolean; role?: string | null }[];
    edges: { key: string; kind: string; src: string; dst: string; relation: { state: string; can: string[] } | null }[];
    positions: { ref: string; x: number; y: number }[];
  };
  const edge = (net: Net, kind: string, src: string, dst: string) => net.edges.find((e) => e.kind === kind && e.src === src && e.dst === dst);

  beforeAll(async () => {
    beings = await startBeings();
    ana = await signInAs(beings.base, 'Ana', 'ana@example.test');
    bruno = await signInAs(beings.base, 'Bruno', 'bruno@example.test');
    dana = await signInAs(beings.base, 'Dana', 'dana@example.test');
    anaKey = (await ana.call('/api/me')).user.key;
    brunoKey = (await bruno.call('/api/me')).user.key;

    org = (await ana.call('/api/orgs', { name: 'Casa Verde' }, { status: 201 })).group;
    team = (await ana.call(`/api/groups/${org.id}/teams`, { name: 'Events' }, { status: 201 })).group;
    const invite = await ana.call(`/api/groups/${org.id}/invites`, { role: 'member' }, { status: 201 });
    await bruno.call(`/api/invites/${invite.token}/accept`, {});

    duet = await createAgent(ana, 'Ana Duet', 'duet');
    grok = await createAgent(bruno, 'Bruno Grok', 'grok');
    dots = await createAgent(dana, 'Dana Dots', 'dots');
    await ana.call(`/api/groups/${team.id}/agents`, { agent_id: duet.agent.id }, { status: 201 });
    await bruno.call('/api/relations', { kind: 'consults', from: grok.agent.key, to: duet.agent.key }, { status: 201 });
  });
  afterAll(() => beings.close());

  it('shows a person their agents, groups, members and relations', async () => {
    const net: Net = await ana.call('/api/network');
    expect(net.me).toBe(anaKey);
    const keys = net.nodes.map((n) => n.key);
    expect(keys).toEqual(expect.arrayContaining([anaKey, brunoKey, duet.agent.key, grok.agent.key, org.key, team.key]));
    expect(keys).not.toContain(dots.agent.key);

    const mine = Object.fromEntries(net.nodes.map((n) => [n.key, n.mine]));
    expect(mine[anaKey] && mine[duet.agent.key] && mine[org.key] && mine[team.key]).toBe(true);
    expect(mine[grok.agent.key] || mine[brunoKey]).toBe(false);
    expect(net.nodes.find((n) => n.key === org.key)?.role).toBe('owner');

    expect(edge(net, 'member_of', anaKey, org.key)?.relation?.state).toBe('active');
    expect(edge(net, 'member_of', brunoKey, org.key)).toBeTruthy();
    expect(edge(net, 'member_of', duet.agent.key, team.key)).toBeTruthy();
    expect(edge(net, 'part_of', team.key, org.key)?.relation).toBeNull();
    expect(edge(net, 'owns', anaKey, duet.agent.key)).toBeTruthy();
    expect(edge(net, 'owns', brunoKey, grok.agent.key)).toBeTruthy();
    const consults = edge(net, 'consults', grok.agent.key, duet.agent.key);
    expect(consults?.relation?.state).toBe('proposed');
    expect(consults?.relation?.can).toEqual(expect.arrayContaining(['accept', 'reject']));
  });

  it('shows a team only as a card to members who cannot open it', async () => {
    const net: Net = await bruno.call('/api/network');
    expect(net.nodes.find((n) => n.key === team.key)?.role).toBeNull();
    expect(edge(net, 'part_of', team.key, org.key)).toBeTruthy();
    // Bruno is not in the team: who belongs to it is not his to see.
    expect(edge(net, 'member_of', duet.agent.key, team.key)).toBeUndefined();
    // He sees the agent through his own agent's proposal, and its place in the organization.
    expect(edge(net, 'consults', grok.agent.key, duet.agent.key)?.relation?.can).toEqual(['withdraw']);
    expect(edge(net, 'member_of', duet.agent.key, org.key)).toBeTruthy();
  });

  it('shows an outsider nothing of the others', async () => {
    const net: Net = await dana.call('/api/network');
    expect(net.nodes.map((n) => n.key).sort()).toEqual([(await dana.call('/api/me')).user.key, dots.agent.key].sort());
    expect(net.edges.map((e) => e.kind)).toEqual(['owns']);
  });

  it('keeps where each person put the cards', async () => {
    const saved = await ana.call(
      '/api/network/positions',
      {
        positions: [
          { ref: duet.agent.key, x: 120.4, y: -40 },
          { ref: org.key, x: 300, y: 80 },
          { ref: 'not a party', x: 1, y: 1 },
          { ref: grok.agent.key, x: 'far', y: 0 },
        ],
      },
      { method: 'PUT' },
    );
    expect(saved).toEqual({ saved: 2 });
    await ana.call('/api/network/positions', { positions: [{ ref: duet.agent.key, x: 10, y: 20 }] }, { method: 'PUT' });
    const net: Net = await ana.call('/api/network');
    expect(net.positions).toEqual(
      expect.arrayContaining([
        { ref: duet.agent.key, x: 10, y: 20 },
        { ref: org.key, x: 300, y: 80 },
      ]),
    );
    expect((await bruno.call('/api/network')).positions).toEqual([]);
    // A place for a party the person does not see is kept but never shown.
    await dana.call('/api/network/positions', { positions: [{ ref: duet.agent.key, x: 5, y: 5 }] }, { method: 'PUT' });
    expect((await dana.call('/api/network')).positions).toEqual([]);
  });

  it('needs a signed-in person', async () => {
    expect((await fetch(`${beings.base}/api/network`)).status).toBe(401);
  });
});
