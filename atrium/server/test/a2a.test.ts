import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readCard } from '../src/a2a-wire.js';
import { fakeA2a } from './fake-a2a.js';
import { createAgent, signInAs, startAtrium, type CreatedAgent, type Session } from './helpers.js';

/**
 * Outside A2A agents: the owner gives the Agent Card URL, proves they control
 * the agent with a claim code in the card, and Atrium delivers its tasks over A2A.
 */

describe('reading an Agent Card', () => {
  it('finds the JSON-RPC endpoint of A2A 1.0 and 0.3', () => {
    const v1 = readCard({
      name: 'Sales',
      supportedInterfaces: [
        { url: 'https://x.example/grpc', protocolBinding: 'GRPC', protocolVersion: '1.0' },
        { url: 'https://x.example/a2a', protocolBinding: 'JSONRPC', protocolVersion: '1.0' },
      ],
      capabilities: { pushNotifications: true },
    });
    expect(v1).toMatchObject({ name: 'Sales', url: 'https://x.example/a2a', version: '1.0', push: true, entente: false, claims: [] });

    const v03 = readCard({ name: 'Sales', url: 'https://x.example/a2a', protocolVersion: '0.3.0', capabilities: {} });
    expect(v03).toMatchObject({ url: 'https://x.example/a2a', version: '0.3', push: false });

    const other = readCard({
      name: 'Sales',
      url: 'https://x.example/rest',
      preferredTransport: 'HTTP+JSON',
      additionalInterfaces: [{ url: 'https://x.example/rpc', transport: 'JSONRPC' }],
    });
    expect(other).toMatchObject({ url: 'https://x.example/rpc', version: '0.3' });
  });

  it('reads claims from the Entente extension and from metadata', () => {
    const card = readCard({
      name: 'Sales',
      url: 'https://x.example/a2a',
      capabilities: { extensions: [{ uri: 'https://entente.example/draft', params: { hub_claims: ['hub.example:clm_1'] } }] },
      metadata: { hub_claims: ['hub.example:clm_2', 42] },
    });
    expect(card).toMatchObject({ entente: true, claims: ['hub.example:clm_1', 'hub.example:clm_2'] });
  });

  it('says why a card cannot be used', () => {
    expect(readCard([])).toBe('That is not an Agent Card: it is not a JSON object.');
    expect(readCard({ url: 'https://x.example' })).toBe('That is not an Agent Card: it has no name.');
    expect(readCard({ name: 'x' })).toBe('That is not an Agent Card: it names no endpoint.');
    expect(readCard({ name: 'x', supportedInterfaces: [{ url: 'https://x.example', protocolBinding: 'GRPC' }] })).toContain('no JSON-RPC interface');
  });
});

describe('registering an A2A agent', () => {
  let atrium: Awaited<ReturnType<typeof startAtrium>>;
  let agent: Awaited<ReturnType<typeof fakeA2a>>;
  let dana: Session, eve: Session;
  let sales: CreatedAgent;
  const host = () => new URL(atrium.base).host;

  beforeAll(async () => {
    atrium = await startAtrium();
    agent = await fakeA2a({ push: true });
    dana = await signInAs(atrium.base, 'Dana', 'dana@example.test');
    eve = await signInAs(atrium.base, 'Eve', 'eve@example.test');
    sales = await createAgent(dana, 'Supplier Sales', 'a2a');
  });
  afterAll(async () => {
    await atrium.close();
    await agent.close();
  });

  it('reads the card from a base URL and gives a claim code once', async () => {
    const { endpoint, claim } = await dana.call(`/api/agents/${sales.agent.id}/endpoint`, { card_url: agent.base, auth_type: 'bearer', secret: 'supplier-key-7788' }, { method: 'PUT' });
    expect(endpoint).toMatchObject({
      card_url: agent.cardUrl,
      url: `${agent.base}/a2a`,
      protocol_version: '1.0',
      push: true,
      auth_type: 'bearer',
      secret_hint: '7788',
      verified_at: null,
      enabled: true,
      card: { name: 'Supplier sales', entente: false, skills: [{ id: 'quote', name: 'Quote' }] },
    });
    expect(claim).toMatch(new RegExp(`^${host().replaceAll('.', '\\.')}:clm_[0-9A-Za-z]{16}$`));
    const read = await dana.call(`/api/agents/${sales.agent.id}/endpoint`);
    expect(read.claim_prefix).toBe(`${host()}:`);
    expect(JSON.stringify(read)).not.toContain(claim.split(':').at(-1));
    expect(JSON.stringify(read)).not.toContain('supplier-key');
    expect((await dana.call(`/api/agents/${sales.agent.id}`)).endpoint.verified_at).toBeNull();
  });

  it('is verified only once the card carries the code', async () => {
    const { claim } = await dana.call(`/api/agents/${sales.agent.id}/endpoint/claim`, {});
    const refused = await dana.call(`/api/agents/${sales.agent.id}/endpoint/verify`, {}, { status: 409 });
    expect(refused.error).toBe('claim_not_found');

    // A code for another hub, or an old code, is not this claim.
    agent.claim(`elsewhere.example:${claim.split(':').at(-1)}`);
    await dana.call(`/api/agents/${sales.agent.id}/endpoint/verify`, {}, { status: 409 });

    agent.claim(claim);
    const { endpoint } = await dana.call(`/api/agents/${sales.agent.id}/endpoint/verify`, {});
    expect(endpoint.verified_at).not.toBeNull();
    expect(endpoint.card.entente).toBe(true);
    expect((await dana.call(`/api/agents/${sales.agent.id}/endpoint/claim`, {}, { status: 409 })).error).toBe('wrong_state');
  });

  it('keeps the proof and the key when the same card is saved again', async () => {
    const { endpoint, claim } = await dana.call(`/api/agents/${sales.agent.id}/endpoint`, { card_url: agent.cardUrl, auth_type: 'bearer' }, { method: 'PUT' });
    expect(claim).toBeNull();
    expect(endpoint).toMatchObject({ secret_hint: '7788' });
    expect(endpoint.verified_at).not.toBeNull();
  });

  it('takes a claim from the card metadata too', async () => {
    const other = await fakeA2a({ version: '0.3' });
    const mine = await createAgent(dana, 'Second', 'a2a');
    const { claim } = await dana.call(`/api/agents/${mine.agent.id}/endpoint`, { card_url: other.cardUrl, auth_type: 'none' }, { method: 'PUT' });
    other.claim(claim, 'metadata');
    const { endpoint } = await dana.call(`/api/agents/${mine.agent.id}/endpoint/verify`, {});
    expect(endpoint).toMatchObject({ protocol_version: '0.3', push: false, auth_type: 'none' });
    expect(endpoint.verified_at).not.toBeNull();
    await other.close();
  });

  it('says what is wrong with a card URL', async () => {
    const put = (body: object, status: number) => dana.call(`/api/agents/${sales.agent.id}/endpoint`, body, { method: 'PUT', status });
    expect((await put({ card_url: 'ftp://x.example/card' }, 400)).error).toBe('invalid_url');
    expect((await put({ card_url: `${agent.base}/nothing-here` }, 422)).message).toBe('The card URL answered 404.');
    agent.cardAnswers(500);
    expect((await put({ card_url: agent.cardUrl }, 422)).error).toBe('card_unreachable');
    agent.cardAnswers(200);
    agent.set({ name: '' });
    expect((await put({ card_url: agent.cardUrl }, 422)).message).toBe('That is not an Agent Card: it has no name.');
    agent.set({ name: 'Supplier sales' });
  });

  it('is the owner’s alone, and pauses', async () => {
    await eve.call(`/api/agents/${sales.agent.id}/endpoint`, undefined, { status: 404 });
    await eve.call(`/api/agents/${sales.agent.id}/endpoint`, { card_url: agent.cardUrl }, { method: 'PUT', status: 404 });
    await eve.call(`/api/agents/${sales.agent.id}/endpoint/verify`, {}, { status: 404 });
    expect((await dana.call(`/api/agents/${sales.agent.id}/endpoint`, { enabled: false }, { method: 'PATCH' })).endpoint.enabled).toBe(false);
    expect((await dana.call(`/api/agents/${sales.agent.id}/endpoint`, { enabled: true }, { method: 'PATCH' })).endpoint.enabled).toBe(true);
  });

  it('speaks Portuguese to a person who does', async () => {
    const res = await dana.fetch(`/api/agents/${sales.agent.id}/endpoint`, {
      method: 'PUT',
      body: JSON.stringify({ card_url: `${agent.base}/nothing-here` }),
      headers: { 'accept-language': 'pt-BR' },
    });
    expect((await res.json()).message).toBe('A URL do card respondeu 404.');
  });
});
