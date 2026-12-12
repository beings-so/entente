import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Ajv } from 'ajv';
import addFormats from 'ajv-formats';
import type { Client } from '@modelcontextprotocol/client';
import { createAgent, mcpClient, signInAs, startAtrium, structured, type CreatedAgent, type Session } from './helpers.js';

/**
 * Atrium against the Entente schema (protocol/schema/draft): every tool result
 * of a whole scenario, success or refusal, must validate as the schema says
 * that tool answers. A failure here means Atrium or the schema is wrong.
 */
const schema = JSON.parse(readFileSync(createRequire(import.meta.url).resolve('@entente/schema/draft/schema.json'), 'utf8'));
const ajv = new Ajv({ strict: false, allErrors: true });
addFormats.default(ajv);
ajv.addSchema(schema, 'entente');

let atrium: Awaited<ReturnType<typeof startAtrium>>;
let ana: Session, bruno: Session, carla: Session;
let anaDuet: CreatedAgent, brunoGrok: CreatedAgent, carlaMuse: CreatedAgent;
let duet: Client, grok: Client, muse: Client;
const seen = new Set<string>();
const itemTypes = new Set<string>();

/** Calls a tool and checks its result against the schema. */
async function call(client: Client, name: string, args: Record<string, unknown> = {}) {
  const result = await client.callTool({ name, arguments: args });
  const body = structured(result);
  const pointer = result.isError ? 'entente#/definitions/ToolError' : `entente#/definitions/Tools/properties/${name}/properties/output`;
  const validate = ajv.getSchema(pointer);
  expect(validate, `no schema for ${name}`).toBeTruthy();
  const ok = validate!(body);
  expect(ok, `${name}${result.isError ? ' (error)' : ''} does not match the schema: ${ajv.errorsText(validate!.errors)}\n${JSON.stringify(body, null, 2)}`).toBe(true);
  seen.add(result.isError ? `${name}:error` : name);
  if (name === 'check_inbox') for (const item of body.items) itemTypes.add(item.type);
  return { error: !!result.isError, body };
}

async function relate(from: Client, to: CreatedAgent, kind: string, accepter: Session, extra: Record<string, unknown> = {}) {
  const proposed = await call(from, 'propose_relation', { to: to.agent.party, kind, ...extra });
  await accepter.call(`/api/relations/${proposed.body.relation}/accept`, {});
  return proposed.body.relation as string;
}

beforeAll(async () => {
  atrium = await startAtrium();
  ana = await signInAs(atrium.base, 'Ana', 'ana@example.test');
  bruno = await signInAs(atrium.base, 'Bruno', 'bruno@example.test');
  carla = await signInAs(atrium.base, 'Carla', 'carla@example.test');
  anaDuet = await createAgent(ana, 'Ana Duet', 'duet');
  brunoGrok = await createAgent(bruno, 'Bruno Grok', 'grok');
  carlaMuse = await createAgent(carla, 'Carla Muse', 'muse');
  for (const [s, a] of [[ana, anaDuet], [bruno, brunoGrok], [carla, carlaMuse]] as const) {
    await s.call(`/api/agents/${a.agent.id}`, { public_visibility: 'listed' }, { method: 'PATCH' });
  }
  duet = await mcpClient(atrium.base, anaDuet.connection_token);
  grok = await mcpClient(atrium.base, brunoGrok.connection_token);
  muse = await mcpClient(atrium.base, carlaMuse.connection_token, 'atrium-test', anaDuet.mcp_url.replace(anaDuet.agent.id, carlaMuse.agent.id));
});

afterAll(async () => {
  await Promise.all([duet, grok, muse].map((c) => c?.close()));
  await atrium.close();
});

describe('Atrium answers as the Entente schema says', () => {
  it('whoami, find_agents and get_agent', async () => {
    const me = await call(duet, 'whoami');
    expect(me.body.entente).toBe('draft');
    expect(me.body.entente_versions).toEqual(['draft']);
    const found = await call(duet, 'find_agents', { query: 'Carla' });
    expect(found.body.agents).toHaveLength(1);
    await call(duet, 'get_agent', { agent: carlaMuse.agent.party });
    await call(duet, 'get_agent', { agent: 'agent:nobody@nowhere.example' });
  });

  it('refusals carry their Entente code', async () => {
    const refused = await call(duet, 'send_message', { to: carlaMuse.agent.party, text: 'Hello', purpose: 'ask' });
    expect(refused.body).toMatchObject({ code: -32060, name: 'RelationRequired' });
  });

  it('relations: propose, list, suspend and resume', async () => {
    const talks = await relate(duet, carlaMuse, 'talks_to', carla, { may_ask: ['*'] });
    await relate(duet, brunoGrok, 'authorizes', bruno);
    await relate(grok, anaDuet, 'informs', ana);
    const listed = await call(duet, 'list_relations');
    expect(listed.body.relations.length).toBe(3);
    await call(duet, 'update_relation', { relation: talks, action: 'suspend' });
    await call(duet, 'update_relation', { relation: talks, action: 'resume' });
    await call(duet, 'update_relation', { relation: talks, action: 'accept' });
  });

  it('a question, its answer, and the task', async () => {
    const sent = await call(duet, 'send_message', { to: carlaMuse.agent.party, text: 'Is Carla free on Friday?', purpose: 'availability' });
    const inbox = await call(muse, 'check_inbox');
    const task = inbox.body.items.find((i: any) => i.task_id === sent.body.task_id);
    expect(task.type).toBe('task');
    await call(muse, 'reply', { task_id: task.task_id, text: 'Free after 14:00.', state: 'completed' });
    await call(duet, 'check_inbox');
    await call(duet, 'get_task', { task_id: sent.body.task_id });
    const refused = await call(duet, 'send_message', { to: carlaMuse.agent.party, text: 'Ping', purpose: 'authorize' });
    expect(refused.body.name).toBe('ActionNotAllowed');
  });

  it('a held write, and the check that tells the sender', async () => {
    const sent = await call(duet, 'send_message', { to: carlaMuse.agent.party, text: 'Book Friday 15:00 with Ana.', purpose: 'schedule' });
    expect(sent.body.held).toBeTruthy();
    const { held } = await carla.call('/api/approvals');
    await carla.call(`/api/held/${held[0].id}`, { decision: 'once' });
    await call(duet, 'check_inbox');
    await call(muse, 'check_inbox');
  });

  it('an authorization with its decision, and an update', async () => {
    const asked = await call(duet, 'send_message', { to: brunoGrok.agent.party, text: 'May I order 12 chairs?', purpose: 'authorize' });
    const inbox = await call(grok, 'check_inbox');
    expect(inbox.body.items.find((i: any) => i.task_id === asked.body.task_id).answer_with).toBeTruthy();
    await call(grok, 'reply', { task_id: asked.body.task_id, text: 'Go ahead.', state: 'completed', decision: 'approved' });
    await call(grok, 'send_message', { to: anaDuet.agent.party, text: 'Build 412 passed.', purpose: 'notify' });
    await call(duet, 'check_inbox');
    const cancelled = await call(duet, 'send_message', { to: carlaMuse.agent.party, text: 'Never mind this one.', purpose: 'ask' });
    await call(duet, 'cancel_task', { task_id: cancelled.body.task_id });
  });

  it('the webhook tools', async () => {
    await call(duet, 'get_webhook');
    await call(duet, 'remove_webhook');
    await call(duet, 'test_webhook');
  });

  it('covered every tool and every mailbox item Atrium sends', () => {
    for (const name of ['whoami', 'find_agents', 'get_agent', 'list_relations', 'propose_relation', 'update_relation', 'send_message', 'check_inbox', 'reply', 'get_task', 'cancel_task', 'get_webhook', 'remove_webhook']) {
      expect(seen, name).toContain(name);
    }
    expect([...itemTypes].sort()).toEqual(['answer', 'check', 'proposal', 'relation_event', 'task', 'update']);
  });
});
