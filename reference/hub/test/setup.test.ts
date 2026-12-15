import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { check, setUp, type Network } from '../scripts/setup.js';
import { mcpClient, startHub } from './helpers.js';

/** A hub set up from a file, without the web interface (scripts/hub.ts). */
describe('a hub set up from a network file', () => {
  let hub: Awaited<ReturnType<typeof startHub>>;
  const example = JSON.parse(readFileSync(new URL('../network.example.json', import.meta.url), 'utf8')) as Network;

  beforeAll(async () => {
    hub = await startHub({ WEB: '0' });
  });
  afterAll(async () => hub?.close());

  it('names what is wrong with a description before anything is made', () => {
    expect(check(example)).toEqual([]);
    expect(
      check({
        people: ['Ana'],
        agents: { a: { owner: 'Bruno' }, b: { owner: 'Ana', visibility: 'hidden' as never } },
        relations: [{ from: 'a', to: 'c', kind: 'talks_to' }, { from: 'b', to: 'b', kind: 'consults' }],
      }),
    ).toEqual([
      'agents.a: owner "Bruno" is not one of people.',
      'agents.b: visibility is listed, unlisted or private.',
      'relations[0]: to "c" is not one of agents.',
      'relations[1]: an agent cannot relate to itself.',
    ]);
  });

  it('sets up the example: agents that can connect, relations that are active, sessions for each person', async () => {
    const result = await setUp(hub.base, example);
    expect(Object.keys(result.agents)).toEqual(['ana', 'bruno', 'finance']);
    expect(Object.keys(result.relations)).toEqual(['ana talks_to bruno', 'ana consults finance', 'finance authorizes ana', 'finance informs ana']);

    const ana = await mcpClient(hub.base, result.agents.ana!.token, 'entente-test', result.agents.ana!.mcp_url);
    const who = (await ana.callTool({ name: 'whoami', arguments: {} })) as { structuredContent: { agent: string } };
    expect(who.structuredContent.agent).toBe(result.agents.ana!.id);
    await ana.close();

    const res = await fetch(`${hub.base}/api/relations`, { headers: { cookie: result.people.Carla!.session } });
    const { relations } = (await res.json()) as { relations: { id: string; state: string }[] };
    const carlas = relations.filter((r) => r.id === result.relations['ana consults finance'] || r.id === result.relations['finance informs ana']);
    expect(carlas.map((r) => r.state)).toEqual(['active', 'active']);
  });

  it('serves no web interface when WEB=0', async () => {
    const res = await fetch(`${hub.base}/`);
    expect(res.status).toBe(404);
  });

  it('refuses a description it cannot set up, saying why', async () => {
    await expect(setUp(hub.base, { people: [], agents: {} })).rejects.toThrow(/people: name at least one person/);
  });
});
