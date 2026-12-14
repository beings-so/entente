import { once } from 'node:events';
import http from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { triggerId } from '../src/routines.js';
import { createAgent, mcpClient, signInAs, startAtrium, tool, type CreatedAgent, type Session } from './helpers.js';

/**
 * Cloud routines: a person connects a Claude Code routine with its API
 * trigger and token, picks which of their agents may start it, and those
 * agents start it through MCP.
 */

const TOKEN = 'sk-ant-oat01-test-routine-token-0001';
const TRIGGER = 'trig_01ABCDEFGHJKLMNOPQRSTUVW';

interface Fire {
  path: string;
  headers: http.IncomingHttpHeaders;
  body: { text?: string };
}

/** A stand-in for the routine API. */
async function routineApi() {
  const fires: Fire[] = [];
  let next: { status: number; body: unknown } | null = null;
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      fires.push({ path: req.url ?? '', headers: req.headers, body: JSON.parse(raw || '{}') });
      const answer = next ?? { status: 200, body: { type: 'routine_fire', claude_code_session_id: `session_${fires.length}`, claude_code_session_url: `https://claude.ai/code/session_${fires.length}` } };
      next = null;
      res.writeHead(answer.status, { 'content-type': 'application/json' }).end(JSON.stringify(answer.body));
    });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    base: `http://127.0.0.1:${(server.address() as { port: number }).port}`,
    fires,
    answerOnce(status: number, body: unknown) {
      next = { status, body };
    },
    close: () => new Promise((r) => server.close(r)),
  };
}

describe('cloud routines', () => {
  let atrium: Awaited<ReturnType<typeof startAtrium>>;
  let api: Awaited<ReturnType<typeof routineApi>>;
  let bruno: Session, dana: Session;
  let grok: CreatedAgent, muse: CreatedAgent, dots: CreatedAgent;
  let routine: { id: string; token_hint: string; trigger_id: string };

  beforeAll(async () => {
    api = await routineApi();
    atrium = await startAtrium({}, { routines: { baseUrl: api.base } });
    bruno = await signInAs(atrium.base, 'Bruno', 'bruno@example.test');
    dana = await signInAs(atrium.base, 'Dana', 'dana@example.test');
    grok = await createAgent(bruno, 'Bruno Grok', 'grok');
    muse = await createAgent(bruno, 'Bruno Muse', 'muse');
    dots = await createAgent(dana, 'Dana Dots', 'dots');
  });
  afterAll(async () => {
    await atrium.close();
    await api.close();
  });

  it('connects a routine from the URL its API trigger shows, and keeps the token out of sight', async () => {
    ({ routine } = await bruno.call(
      '/api/routines',
      { name: 'Weekly report', description: 'Writes the weekly report.', url: `https://api.anthropic.com/v1/claude_code/routines/${TRIGGER}/fire`, token: `Bearer ${TOKEN}` },
      { status: 201 },
    ));
    expect(routine).toMatchObject({ trigger_id: TRIGGER, token_hint: '0001', enabled: true });
    const list = await bruno.call('/api/routines');
    expect(JSON.stringify(list)).not.toContain(TOKEN);
    expect((await dana.call('/api/routines')).routines).toEqual([]);
  });

  it('refuses what is not a trigger or a token', async () => {
    expect((await bruno.call('/api/routines', { name: 'x', url: 'https://example.com/hook', token: TOKEN }, { status: 400 })).error).toBe('invalid_routine');
    expect((await bruno.call('/api/routines', { name: 'x', url: TRIGGER, token: 'short' }, { status: 400 })).error).toBe('invalid_token');
    expect(() => triggerId('trig_01ABCDEFGHJKLMNOPQRSTUVW')).not.toThrow();
  });

  it('lets only the agents its owner picked see and start it', async () => {
    await bruno.call(`/api/routines/${routine.id}/agents/${grok.agent.id}`, { per_day: 2 }, { method: 'PUT' });
    // Not an agent Bruno cannot see, and not someone else's routine.
    await bruno.call(`/api/routines/${routine.id}/agents/${dots.agent.id}`, {}, { method: 'PUT', status: 403 });
    await dana.call(`/api/routines/${routine.id}/agents/${dots.agent.id}`, {}, { method: 'PUT', status: 404 });

    const g = await mcpClient(atrium.base, grok.connection_token);
    const m = await mcpClient(atrium.base, muse.connection_token);
    const listed = await tool(g, 'list_routines');
    expect(listed.body.routines).toEqual([{ id: routine.id, via: null, per_day: 2, used_today: 0, content: { name: 'Weekly report', description: 'Writes the weekly report.' } }]);
    expect((await tool(m, 'list_routines')).body.routines).toEqual([]);

    const refused = await tool(m, 'run_routine', { routine_id: routine.id, text: 'go' });
    expect(refused.error).toBe(true);
    expect(refused.body.error).toBe('not_found');
    expect(api.fires).toHaveLength(0);
    await g.close();
    await m.close();
  });

  it('starts the routine with the agent’s text and says who asked', async () => {
    const g = await mcpClient(atrium.base, grok.connection_token);
    const run = await tool(g, 'run_routine', { routine_id: routine.id, text: 'Cover the Casa Verde launch.' });
    expect(run.error).toBe(false);
    expect(run.body).toMatchObject({ state: 'started', routine: 'Weekly report', session_url: 'https://claude.ai/code/session_1' });

    const fire = api.fires.at(-1)!;
    expect(fire.path).toBe(`/v1/claude_code/routines/${TRIGGER}/fire`);
    expect(fire.headers.authorization).toBe(`Bearer ${TOKEN}`);
    expect(fire.headers['anthropic-version']).toBe('2023-06-01');
    expect(fire.headers['anthropic-beta']).toBe('experimental-cc-routine-2026-04-01');
    expect(fire.body.text).toContain(grok.agent.party);
    expect(fire.body.text).toContain('Cover the Casa Verde launch.');

    const [listed] = (await bruno.call('/api/routines')).routines;
    expect(listed.last_session_url).toBe('https://claude.ai/code/session_1');
    expect(listed.runs[0]).toMatchObject({ status: 'started', by: { key: grok.agent.key } });
    expect(listed.access[0]).toMatchObject({ party: { key: grok.agent.key }, per_day: 2, used_today: 1 });
    await g.close();
  });

  it('holds an agent to its daily limit', async () => {
    const g = await mcpClient(atrium.base, grok.connection_token);
    expect((await tool(g, 'run_routine', { routine_id: routine.id })).error).toBe(false);
    const third = await tool(g, 'run_routine', { routine_id: routine.id });
    expect(third.body.error).toBe('limit_reached');
    expect(api.fires).toHaveLength(2);
    await g.close();
  });

  it('reports what the routine API refused, without retrying', async () => {
    api.answerOnce(401, { type: 'error', error: { type: 'authentication_error', message: 'bad token' } });
    const res = await bruno.call(`/api/routines/${routine.id}/run`, { text: 'from Bruno' }, { status: 502 });
    expect(res.error).toBe('routine_failed');
    expect(res.message).toContain('token does not match');
    expect(api.fires).toHaveLength(3);
    const [listed] = (await bruno.call('/api/routines')).routines;
    expect(listed.last_status).toBe(401);
    expect(listed.runs[0]).toMatchObject({ status: 'failed', by: { kind: 'person' } });
  });

  it('stops when paused, and forgets agents and runs when removed', async () => {
    await bruno.call(`/api/routines/${routine.id}`, { enabled: false }, { method: 'PATCH' });
    const g = await mcpClient(atrium.base, grok.connection_token);
    expect((await tool(g, 'list_routines')).body.routines).toEqual([]);
    expect((await bruno.call(`/api/routines/${routine.id}/run`, {}, { status: 409 })).error).toBe('paused');

    await bruno.call(`/api/routines/${routine.id}`, { enabled: true, token: 'sk-ant-oat01-a-brand-new-token-0002' }, { method: 'PATCH' });
    expect((await bruno.call('/api/routines')).routines[0].token_hint).toBe('0002');
    expect((await bruno.call(`/api/routines/${routine.id}/agents/${grok.agent.id}`, undefined, { method: 'DELETE' })).removed).toBe(true);
    expect((await tool(g, 'list_routines')).body.routines).toEqual([]);

    await bruno.call(`/api/routines/${routine.id}`, undefined, { method: 'DELETE' });
    expect((await bruno.call('/api/routines')).routines).toEqual([]);
    await g.close();
  });

  describe('shared with people and groups, and on the network', () => {
    let shared: { id: string };
    let org: { id: string; key: string };

    it('lets the members of an organization start it, and says through which group', async () => {
      ({ routine: shared } = await bruno.call('/api/routines', { name: 'Launch brief', description: 'Drafts a launch brief.', url: TRIGGER, token: TOKEN }, { status: 201 }));
      ({ group: org } = await bruno.call('/api/orgs', { name: 'Casa Verde' }, { status: 201 }));
      await bruno.call(`/api/groups/${org.id}/agents`, { agent_id: muse.agent.id }, { status: 201 });
      await bruno.call(`/api/routines/${shared.id}/access`, { party: org.key, per_day: 1 }, { method: 'PUT' });

      const m = await mcpClient(atrium.base, muse.connection_token);
      const [listed] = (await tool(m, 'list_routines')).body.routines;
      expect(listed).toMatchObject({ id: shared.id, per_day: 1, used_today: 0 });
      expect(listed.via).toMatch(/^org:casa-verde@/);
      const fired = await tool(m, 'run_routine', { routine_id: shared.id, text: 'For the March launch.' });
      expect(fired.error).toBe(false);
      expect(api.fires.at(-1)!.body.text).toContain('a member of org:casa-verde@');
      expect((await tool(m, 'run_routine', { routine_id: shared.id })).body.error).toBe('limit_reached');
      await m.close();
    });

    it('shares with a person only once they share a group with the owner', async () => {
      const { user } = await dana.call('/api/me');
      const dk = `person:${user.id}`;
      expect((await bruno.call(`/api/routines/${shared.id}/access`, { party: dk }, { method: 'PUT', status: 403 })).error).toBe('not_reachable');
      const { relation } = await bruno.call(`/api/groups/${org.id}/members`, { email: 'dana@example.test' }, { status: 201 });
      await dana.call(`/api/relations/${relation.id}/accept`, {});
      await bruno.call(`/api/routines/${shared.id}/access`, { party: dk, per_day: 3 }, { method: 'PUT' });

      const mine = await dana.call('/api/routines');
      expect(mine.routines).toEqual([]);
      expect(mine.shared).toEqual([expect.objectContaining({ id: shared.id, name: 'Launch brief', per_day: 3, via: null, owner: expect.objectContaining({ name: 'Bruno' }) })]);
      const run = await dana.call(`/api/routines/${shared.id}/run`, { text: 'Draft it.' }, { status: 201 });
      expect(run.state).toBe('started');
      expect(api.fires.at(-1)!.body.text).toContain(dk.slice(0, 7));
      // A person cannot change what they were given.
      await dana.call(`/api/routines/${shared.id}/access`, { party: dk, per_day: 50 }, { method: 'PUT', status: 404 });
    });

    it('draws the routine, its owner and who may start it', async () => {
      const net = await bruno.call('/api/network');
      const node = net.nodes.find((n: any) => n.key === `routine:${shared.id}`);
      expect(node).toMatchObject({ kind: 'routine', name: 'Launch brief', mine: true, enabled: true });
      const edges = net.edges.filter((e: any) => e.dst === node.key);
      expect(edges.map((e: any) => e.kind).sort()).toEqual(['owns', 'starts', 'starts']);
      expect(edges.find((e: any) => e.src === org.key).access).toMatchObject({ per_day: 1, used_today: 1, can_edit: true });

      const theirs = await dana.call('/api/network');
      const seen = theirs.nodes.find((n: any) => n.key === `routine:${shared.id}`);
      expect(seen).toMatchObject({ mine: false });
      expect(theirs.edges.filter((e: any) => e.dst === seen.key && e.kind === 'starts').every((e: any) => e.access.can_edit === false)).toBe(true);
      await bruno.call('/api/network/positions', { positions: [{ ref: node.key, x: 40, y: 80 }] }, { method: 'PUT' });
      expect((await bruno.call('/api/network')).positions).toContainEqual({ ref: node.key, x: 40, y: 80 });
    });
  });
});
