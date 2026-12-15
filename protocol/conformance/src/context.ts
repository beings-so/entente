import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { Ajv, type ValidateFunction } from 'ajv';
import addFormatsModule from 'ajv-formats';
import { EntenteClient, EntenteError, type InboxItem, type Module, type TaskItem, type ToolName, type Tools } from '@entente/sdk';

/** What a hub arranges before the suite runs (fixtures.schema.json). */
export interface Fixtures {
  hub?: string;
  entente?: string;
  agents: Record<AgentName, { id: string; mcp_url: string; token: string }>;
  relations?: Record<string, string>;
}

export type AgentName = 'a' | 'b' | 'c' | 'd';

/** A check found the hub does not do what the specification says. */
export class Failure extends Error {
  override name = 'Failure';
}

/** A check cannot run against this hub, for a reason that is not a failure. */
export class Skip extends Error {
  override name = 'Skip';
}

export function must(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Failure(message);
}

const require = createRequire(import.meta.url);
const schema = JSON.parse(readFileSync(require.resolve('@entente/schema/draft/schema.json'), 'utf8'));
const addFormats = addFormatsModule as unknown as (ajv: Ajv) => Ajv;
const ajv = addFormats(new Ajv({ allErrors: true, strict: false }));
ajv.addSchema(schema, 'entente');
const validators = new Map<string, ValidateFunction>();

function validatorFor(ref: string): ValidateFunction {
  let v = validators.get(ref);
  if (!v) {
    v = ajv.getSchema(`entente#/definitions/${ref}`);
    if (!v) throw new Error(`The schema has no ${ref}.`);
    validators.set(ref, v);
  }
  return v;
}

/** Checks a value against a definition of the schema, and fails the check if it does not validate. */
export function mustValidate(ref: string, value: unknown, what: string): void {
  const validate = validatorFor(ref);
  if (!validate(value)) {
    const errors = (validate.errors ?? []).slice(0, 3).map((e) => `${e.instancePath || '(root)'} ${e.message}`).join('; ');
    throw new Failure(`${what} does not validate against the schema (${ref}): ${errors}`);
  }
}

/**
 * An EntenteClient that validates every result against the schema (spec
 * README, Conformance: a hub's tool results MUST validate): outputs against
 * the tool's output, refusals against ToolError.
 */
export class CheckedClient extends EntenteClient {
  override async call<N extends ToolName>(name: N, input: Tools[N]['input']): Promise<Tools[N]['output']> {
    try {
      const out = await super.call(name, input);
      mustValidate(`Tools/properties/${name}/properties/output`, out, `The result of ${name}`);
      return out;
    } catch (err) {
      if (err instanceof EntenteError) mustValidate('ToolError', err.body, `The refusal of ${name}`);
      throw err;
    }
  }
}

export interface Context {
  fixtures: Fixtures;
  /** A connected client for one of the fixture agents; closed after the run. */
  agent(name: AgentName): Promise<CheckedClient>;
  /** The id of one of the fixture agents. */
  id(name: AgentName): string;
  /** The modules the hub declares in whoami (spec 12, 12.4), or null when it declares none. */
  modules(): Promise<Module[] | null>;
}

export function createContext(fixtures: Fixtures) {
  const open = new Map<AgentName, Promise<CheckedClient>>();
  let declared: Promise<Module[] | null> | undefined;
  const context: Context = {
    fixtures,
    id: (name) => fixtures.agents[name].id,
    agent(name) {
      let client = open.get(name);
      if (!client) {
        const { mcp_url, token } = fixtures.agents[name];
        client = CheckedClient.connect({ url: mcp_url, token, clientInfo: { name: 'entente-conformance', version: '0.1.0' } });
        open.set(name, client);
      }
      return client;
    },
    modules() {
      declared ??= context.agent('a').then(async (a) => (await a.whoami()).modules ?? null);
      return declared;
    },
  };
  return {
    context,
    async close() {
      await Promise.all([...open.values()].map((c) => c.then((x) => x.close()).catch(() => undefined)));
    },
  };
}

/** Calls `fn` and returns the EntenteError it throws; fails the check if it does not throw one. */
export async function refusal(fn: () => Promise<unknown>, what: string): Promise<EntenteError> {
  try {
    await fn();
  } catch (err) {
    if (err instanceof EntenteError) return err;
    throw err;
  }
  throw new Failure(`${what} was accepted; the hub must refuse it.`);
}

/** Reads an agent's inbox until an item for `taskId` of `type` arrives, for a few seconds. */
export async function waitFor<T extends InboxItem['type']>(
  client: EntenteClient,
  taskId: string,
  type: T,
  what: string,
): Promise<Extract<InboxItem, { type: T }>> {
  for (let i = 0; i < 15; i++) {
    const found = (await client.inbox()).find((item) => item.type === type && 'task_id' in item && item.task_id === taskId);
    if (found) return found as Extract<InboxItem, { type: T }>;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Failure(`${what}: no ${type} item for ${taskId} arrived.`);
}

export type { TaskItem };
