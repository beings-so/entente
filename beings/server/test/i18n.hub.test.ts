import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Client } from '@modelcontextprotocol/client';
import { createAgent, mcpClient, session, signInAs, startAtrium, tool, type CreatedAgent, type Session } from './helpers.js';

/**
 * People read what the server writes in their language; agents always read
 * English. Ana's Atrium speaks Portuguese (the web app sets the cookie);
 * Bruno's Grok asks her Duet for a write, which waits for her.
 */
let atrium: Awaited<ReturnType<typeof startAtrium>>;
let base: string;
let ana: Session, anaPt: Session, bruno: Session;
let anaDuet: CreatedAgent, brunoGrok: CreatedAgent;
let duet: Client, grok: Client;
let taskId: string;

beforeAll(async () => {
  atrium = await startAtrium();
  base = atrium.base;
  ana = await signInAs(base, 'Ana', 'ana@example.test');
  anaPt = session(base, `${ana.cookie}; atrium_locale=pt`);
  bruno = await signInAs(base, 'Bruno', 'bruno@example.test');
  anaDuet = await createAgent(ana, 'Ana Duet', 'duet');
  brunoGrok = await createAgent(bruno, 'Bruno Grok', 'grok');
  duet = await mcpClient(base, anaDuet.connection_token);
  grok = await mcpClient(base, brunoGrok.connection_token);
});

afterAll(async () => {
  await Promise.all([duet, grok].map((c) => c?.close()));
  await atrium.close();
});

describe('errors', () => {
  const missing = '/api/agents/agt_0000000000000000';

  it('come in the language the web app chose, else the one the browser prefers', async () => {
    expect(await ana.call(missing, undefined, { status: 404 })).toEqual({ error: 'not_found', message: 'No such agent.' });
    expect(await anaPt.call(missing, undefined, { status: 404 })).toEqual({ error: 'not_found', message: 'Esse agente não existe.' });
    const browser = await ana.fetch(missing, { headers: { 'accept-language': 'pt-BR,pt;q=0.9,en;q=0.8' } });
    expect((await browser.json()).message).toBe('Esse agente não existe.');
    const chosen = await ana.fetch(missing, { headers: { cookie: `${ana.cookie}; atrium_locale=en`, 'accept-language': 'pt-BR' } });
    expect((await chosen.json()).message).toBe('No such agent.');
  });

  it('reach a person who is signed out, and values in them are translated', async () => {
    const res = await fetch(`${base}/api/agents`, { headers: { cookie: 'atrium_locale=pt' } });
    expect(await res.json()).toEqual({ error: 'signed_out', message: 'Entre primeiro.' });
    const relation = await anaPt.call('/api/relations/rel_nope/accept', {}, { status: 404 });
    expect(relation.message).toBe('Essa relação não existe.');
  });
});

describe('a held write', () => {
  it('waits with its reasons in Portuguese for Ana, and in English for the agent that sent it', async () => {
    await ana.call(`/api/agents/${anaDuet.agent.id}`, { public_visibility: 'listed' }, { method: 'PATCH' });
    const proposed = await tool(grok, 'propose_relation', { to: anaDuet.agent.party, kind: 'talks_to' });
    await ana.call(`/api/relations/${proposed.body.relation}/accept`, {});
    const sent = await tool(grok, 'send_message', { to: anaDuet.agent.party, text: 'Please book Tuesday at 3 pm with Bruno.', purpose: 'schedule' });
    expect(sent.body.held.reasons).toEqual(['schedule: the relation does not allow this purpose yet']);
    taskId = sent.body.task_id;

    const [english] = (await ana.call('/api/approvals')).held;
    expect(english).toMatchObject({ reasons: ['schedule: the relation does not allow this purpose yet'], signals: ['asks to book or change a calendar event'] });
    const [portuguese] = (await anaPt.call('/api/approvals')).held;
    expect(portuguese).toMatchObject({ reasons: ['Agendar: a relação ainda não permite esta finalidade'], signals: ['pede para marcar ou mudar um evento na agenda'] });
  });

  it('says why in the conversation and in the activity log', async () => {
    const { messages } = await anaPt.call(`/api/conversations/${taskId}`);
    expect(messages[0].held_because).toEqual(['Agendar: a relação ainda não permite esta finalidade']);
    const { checks } = await anaPt.call(`/api/agents/${anaDuet.agent.id}/activity`);
    expect(checks[0]).toMatchObject({ reason: 'Agendar: a relação ainda não permite esta finalidade', signals: ['pede para marcar ou mudar um evento na agenda'] });
  });
});

describe('OAuth error pages', () => {
  it('follow the browser before the web app has set a language', async () => {
    const res = await fetch(`${base}/oauth/authorize?client_id=nope&response_type=code`, { headers: { 'accept-language': 'pt-BR' } });
    expect(res.status).toBe(400);
    const page = await res.text();
    expect(page).toContain('<html lang="pt-BR">');
    expect(page).toContain('<h1 style="font-size:1.25rem">Este app não está registrado</h1>');
    const english = await (await fetch(`${base}/oauth/authorize?client_id=nope&response_type=code`)).text();
    expect(english).toContain('<h1 style="font-size:1.25rem">This app is not registered</h1>');
  });
});
