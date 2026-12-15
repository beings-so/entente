import type { Client } from '@modelcontextprotocol/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAgent, mcpClient, signInAs, startBeings, tool, type CreatedAgent, type Session } from './helpers.js';

const ENTENTE = 'https://entente.example/draft';
const DAY = 24 * 60 * 60 * 1000;

describe('Relations over A2A', () => {
  let beings: Awaited<ReturnType<typeof startBeings>>;
  let dana: Session, bruno: Session;
  /** Dana's agent, at whose endpoints Bruno's agent calls. */
  let desk: CreatedAgent, caller: CreatedAgent, other: CreatedAgent;
  let deskMcp: Client, otherMcp: Client;
  let seq = 0;
  /** The consults relation Bruno's agent proposes, which Dana accepts. */
  let consults: string;

  const relationsUrl = () => `${beings.base}/a/${desk.agent.handle}/relations`;
  const rpc = async (method: string, params: unknown, opts: { url?: string; headers?: Record<string, string> } = {}) => {
    const res = await fetch(opts.url ?? relationsUrl(), {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'a2a-extensions': ENTENTE, authorization: `Bearer ${caller.connection_token}`, ...opts.headers },
      body: JSON.stringify({ jsonrpc: '2.0', id: ++seq, method, params }),
    });
    return { status: res.status, body: (await res.json()) as any };
  };
  const proposal = (extra: Record<string, unknown> = {}) => ({ kind: 'consults', from: caller.agent.party, to: desk.agent.party, terms: { may_ask: ['ask', 'availability'] }, ...extra });

  beforeAll(async () => {
    beings = await startBeings();
    dana = await signInAs(beings.base, 'Dana', 'dana@example.test');
    bruno = await signInAs(beings.base, 'Bruno', 'bruno@example.test');
    desk = await createAgent(dana, 'Dana Desk', 'duet');
    caller = await createAgent(bruno, 'Bruno Bot', 'a2a');
    other = await createAgent(bruno, 'Bruno Other', 'other');
    for (const [s, a] of [[dana, desk], [bruno, caller]] as const) await s.call(`/api/agents/${a.agent.id}`, { public_visibility: 'listed' }, { method: 'PATCH' });
    deskMcp = await mcpClient(beings.base, desk.connection_token);
    otherMcp = await mcpClient(beings.base, other.connection_token);
  });
  afterAll(async () => {
    await deskMcp.close();
    await otherMcp.close();
    await beings.close();
  });

  it('names the relations endpoint in the card', async () => {
    const card = await (await fetch(`${beings.base}/a/${desk.agent.handle}/agent-card.json`)).json();
    expect(card.capabilities.extensions[0].params.relations_endpoint).toBe(relationsUrl());
  });

  it('needs a token and the extension', async () => {
    expect((await fetch(relationsUrl(), { method: 'POST', body: '{}' })).status).toBe(401);
    expect((await rpc('ListRelations', {}, { headers: { 'a2a-extensions': '' } })).body.error.code).toBe(-32008);
  });

  it('proposes a relation, which the owner accepts in Beings', async () => {
    const until = new Date(Date.now() + 30 * DAY).toISOString();
    const { body } = await rpc('ProposeRelation', { relation: proposal({ valid_until: until, terms: { may_ask: ['ask', 'availability'], may_not: ['send'] } }), note: 'For questions about Friday.' });
    expect(body.result).toMatchObject({
      version: 1,
      state: 'proposed',
      created: true,
      ignored_terms: ['may_not'],
      relation: { kind: 'consults', from: caller.agent.party, to: desk.agent.party, proposed_by: caller.agent.party, note: 'For questions about Friday.', signatures: [] },
    });
    expect(body.result.relation.terms.may_ask).toEqual(expect.arrayContaining(['ask', 'availability']));
    expect(Math.abs(Date.parse(body.result.relation.valid_until) - Date.parse(until))).toBeLessThan(DAY);
    consults = body.result.id;

    // Proposed again, it is the same relation.
    expect((await rpc('ProposeRelation', { relation: proposal() })).body.result).toMatchObject({ id: consults, created: false });

    await dana.call(`/api/relations/${consults}/accept`, {});
    const got = (await rpc('GetRelation', { id: consults })).body.result;
    expect(got).toMatchObject({ id: consults, state: 'active' });
    expect(got.events).toEqual([
      expect.objectContaining({ relation: consults, version: 1, event: 'proposed', by: caller.agent.party }),
      expect.objectContaining({ relation: consults, version: 1, event: 'accepted', by: desk.agent.party }),
    ]);
    expect(JSON.stringify(got)).not.toMatch(/user:|usr_/);

    // The relation now lets Bruno's agent write over A2A.
    const messageId = 'm-after';
    const sent = await rpc(
      'SendMessage',
      {
        message: {
          messageId,
          role: 'ROLE_USER',
          parts: [{ text: 'Free on Friday?' }],
          metadata: { [ENTENTE]: { v: 'draft', msg: messageId, from: caller.agent.party, to: desk.agent.party, mode: 'direct', purpose: 'availability' } },
        },
      },
      { url: `${beings.base}/a/${desk.agent.handle}/a2a` },
    );
    expect(sent.body.result.task.status.state).toBe('TASK_STATE_SUBMITTED');
  });

  it('refuses a proposal it cannot take', async () => {
    const refused = async (relation: unknown) => (await rpc('ProposeRelation', { relation })).body.error;
    expect(await refused(undefined)).toMatchObject({ code: -32602 });
    expect(await refused(proposal({ from: other.agent.party }))).toMatchObject({ code: -32602 });
    expect(await refused(proposal({ kind: 'owns' }))).toMatchObject({ code: -32602, data: { kinds: expect.arrayContaining(['consults']) } });
    expect(await refused(proposal({ kind: 'transacts' }))).toMatchObject({ code: -32077, data: { name: 'KindUnsupported', modules: ['core', 'decisions', 'delegation', 'groups'] } });
    expect(await refused(proposal({ version: 2 }))).toMatchObject({ code: -32602 });
    expect(await refused(proposal({ valid_until: '2020-01-01T00:00:00Z' }))).toMatchObject({ code: -32602 });
    expect(await refused(proposal({ kind: 'talks_to', terms: { may_ask: ['dance'] } }))).toMatchObject({ code: -32602 });
  });

  it('leaves accepting and rejecting to the owner', async () => {
    const offered = await tool(deskMcp, 'propose_relation', { to: caller.agent.party, kind: 'informs' });
    expect(offered.error, JSON.stringify(offered.body)).toBe(false);
    const id = offered.body.relation;
    for (const method of ['AcceptRelation', 'RejectRelation']) {
      expect((await rpc(method, { id })).body.error).toMatchObject({ code: -32004, data: { awaiting: 'owner' } });
    }
    // Only the side that proposed withdraws.
    expect((await rpc('WithdrawRelation', { id })).body.error).toMatchObject({ code: -32602, data: { code: 'not_yours' } });
    expect((await rpc('GetRelation', { id })).body.result.state).toBe('proposed');
  });

  it('withdraws its own proposal', async () => {
    const { id } = (await rpc('ProposeRelation', { relation: proposal({ kind: 'talks_to' }) })).body.result;
    expect((await rpc('WithdrawRelation', { id, version: 1 })).body.result).toEqual({ id, version: 1, state: 'withdrawn' });
    expect((await rpc('WithdrawRelation', { id })).body.error).toMatchObject({ code: -32602, data: { code: 'wrong_state' } });
  });

  it('suspends, resumes and revokes, at the version it names', async () => {
    const event = (type: string, extra: Record<string, unknown> = {}) => ({ event: { relation: consults, version: 1, event: type, reason: `${type} for a test`, ...extra } });
    expect((await rpc('SuspendRelation', event('suspended', { version: 7 }))).body.error).toMatchObject({ code: -32071, data: { name: 'VersionConflict', current: 1, relation: consults } });
    expect((await rpc('SuspendRelation', event('suspended'))).body.result).toEqual({ id: consults, version: 1, state: 'suspended' });
    expect((await rpc('ResumeRelation', event('resumed'))).body.result.state).toBe('active');
    expect((await rpc('RevokeRelation', event('revoked'))).body.result.state).toBe('revoked');
    const events = (await rpc('GetRelation', { id: consults })).body.result.events.map((e: any) => [e.event, e.reason]);
    expect(events.slice(-3)).toEqual([
      ['suspended', 'suspended for a test'],
      ['resumed', 'resumed for a test'],
      ['revoked', 'revoked for a test'],
    ]);
  });

  it('shows only the relations between the two of them', async () => {
    const theirs = await tool(otherMcp, 'propose_relation', { to: desk.agent.party, kind: 'consults' });
    expect(theirs.error, JSON.stringify(theirs.body)).toBe(false);
    expect((await rpc('GetRelation', { id: theirs.body.relation })).body.error).toMatchObject({ code: -32061, data: { name: 'RelationNotFound' } });
    expect((await rpc('GetRelation', { id: 'rel_nothing' })).body.error.code).toBe(-32061);

    const listed = (await rpc('ListRelations', {})).body.result;
    expect(listed.next_cursor).toBeNull();
    expect(listed.relations.map((r: any) => r.id)).not.toContain(theirs.body.relation);
    expect(listed.relations.every((r: any) => [r.from, r.to].sort().join() === [caller.agent.party, desk.agent.party].sort().join())).toBe(true);
    expect((await rpc('ListRelations', { with: other.agent.party })).body.result.relations).toEqual([]);
    const withdrawn = (await rpc('ListRelations', { state: 'withdrawn' })).body.result.relations;
    expect(withdrawn.map((r: any) => r.state)).toEqual(['withdrawn']);
    expect((await rpc('ListRelations', { state: 'bogus' })).body.error.code).toBe(-32602);
  });

  it('takes the same methods at the A2A endpoint', async () => {
    const res = await rpc('ListRelations', { state: 'revoked' }, { url: `${beings.base}/a/${desk.agent.handle}/a2a` });
    expect(res.body.result.relations.map((r: any) => r.id)).toEqual([consults]);
  });

  it('says which methods it does not offer yet', async () => {
    for (const method of ['CounterRelation', 'AmendRelation', 'ProveRelation', 'Introduce', 'Escalate', 'NotifyRelationEvent']) {
      expect((await rpc(method, {})).body.error.code, method).toBe(-32004);
    }
  });

  it('hides a private agent’s relations endpoint', async () => {
    const quiet = await createAgent(dana, 'Dana Quiet', 'other');
    const url = `${beings.base}/a/${quiet.agent.handle}/relations`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'a2a-extensions': ENTENTE, authorization: `Bearer ${caller.connection_token}` },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ListRelations', params: {} }),
    });
    expect(res.status).toBe(404);
  });
});
