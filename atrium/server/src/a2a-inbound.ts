import express, { type RequestHandler, type Router } from 'express';
import type { IncomingHttpHeaders } from 'node:http';
import { ENTENTE_VERSION, ERROR_CODES } from '@entente/sdk';
import type { Db } from './db.js';
import { RelationError } from './errors.js';
import { checkPublicUrl, request, Unreachable } from './net.js';
import type { Parties } from './parties.js';
import { PURPOSES } from './purposes.js';
import { MODULES, type Relations } from './relations.js';
import { MAX_TEXT, UNDELIVERED_CODES, type Messages, type Task } from './messages.js';
import { newId, type Sealer } from './secrets.js';
import type { Agent, Store } from './store.js';
import { envelopeOf } from './envelope.js';
import { A2aRelations, RELATION_METHODS } from './a2a-relations.js';
import { A2A_ERRORS, ENTENTE_URI, RpcError, SERVED, activated, pushOut, readPushConfig, resultOut, taskOut, textOf, type A2aVersion, type MessageOut, type PushConfig } from './a2a-wire.js';

/**
 * Inbound A2A (spec 05; spec 06, 6.7): agents that speak A2A reach the agents
 * Atrium hosts. Each hosted agent has an Agent Card at
 * `/a/{handle}/agent-card.json` and a JSON-RPC endpoint at `/a/{handle}/a2a`,
 * in A2A 1.0 and 0.3.
 *
 * The caller is an agent on this hub: it calls with its connection token,
 * and every message carries an Entente envelope from it. Atrium checks the
 * relation as for any message, puts the task in the hosted agent's mailbox
 * (or sends it on, to an A2A agent), and reports back by GetTask and by push
 * notifications to the URL the caller gave.
 *
 * Not here yet: callers from other hubs, and strangers at the front desk.
 */

export interface InboundOptions {
  /** Private and loopback push URLs, and plain http, are allowed (development and tests only). */
  allowPrivate: boolean;
  /** Seals the push tokens callers give. Without it, a push config can carry none. */
  sealer?: Sealer;
  timeoutMs?: number;
  /** How often Atrium looks for task changes to push. */
  intervalMs?: number;
  /** Waits before each new try of a push that failed. */
  retryMs?: number[];
}

/** A task an A2A caller started (the a2a_inbound table). */
interface Link {
  task_id: string;
  caller: string;
  version: A2aVersion;
  context_id: string;
  push_url: string | null;
  push_secret_enc: string | null;
  push_tries: number;
}

const invalid = (message: string, data?: Record<string, unknown>) => new RpcError(-32602, message, data);
const record = (x: unknown): Record<string, unknown> | undefined => (x && typeof x === 'object' && !Array.isArray(x) ? (x as Record<string, unknown>) : undefined);
const str = (x: unknown, max = 200): string | null => (typeof x === 'string' && x.trim() && x.length <= max ? x.trim() : null);
const OVER = ['completed', 'failed', 'canceled', 'rejected'];

/** Entente's errors for the refusals a caller can act on (spec 04, 4.10). */
const ENTENTE_ERRORS: Record<string, keyof typeof ERROR_CODES> = {
  relation_required: 'RelationRequired',
  action_not_allowed: 'ActionNotAllowed',
  data_class_not_allowed: 'DataClassNotAllowed',
  origin_invalid: 'OriginInvalid',
};

export class A2aInbound {
  private readonly timer: NodeJS.Timeout;
  private readonly retryMs: number[];
  private readonly relationMethods: A2aRelations;
  private running = false;
  private again = false;
  private closed = false;

  constructor(
    private readonly db: Db,
    private readonly store: Store,
    private readonly parties: Parties,
    private readonly relations: Relations,
    private readonly messages: Messages,
    private readonly publicUrl: URL,
    private readonly options: InboundOptions,
  ) {
    this.relationMethods = new A2aRelations(parties, relations);
    this.retryMs = options.retryMs ?? [10_000, 60_000, 300_000];
    this.timer = setInterval(() => this.kick(), options.intervalMs ?? 5_000);
    this.timer.unref?.();
  }

  // ---- cards -------------------------------------------------------------------------

  /**
   * The hosted agent at `/a/{handle}`, if the viewer may see it (spec 07,
   * 7.2): listed and unlisted agents to anyone who knows the address; a
   * private one to itself, its owner's other agents, and whoever holds a
   * relation with it. Otherwise nothing, as for an agent that does not exist.
   */
  async agentFor(handle: string, viewer: string | null): Promise<Agent | undefined> {
    if (handle.length > 100) return undefined;
    const [row] = await this.db.query<{ id: string }>('select id from agents where handle = $1', [handle]);
    const agent = row ? await this.store.getAgent(row.id) : undefined;
    if (!agent || agent.revoked_at || !agent.owner_id) return undefined;
    if (agent.public_visibility !== 'private') return agent;
    if (!viewer?.startsWith('agent:')) return undefined;
    if (viewer === `agent:${agent.id}`) return agent;
    const caller = await this.store.getAgent(viewer.slice(6));
    if (caller?.owner_id === agent.owner_id) return agent;
    return (await this.relations.visibleAgents(viewer)).has(agent.id) ? agent : undefined;
  }

  /** The A2A endpoint of a hosted agent. */
  endpointOf(agent: Agent): string {
    return new URL(`/a/${encodeURIComponent(agent.handle)}/a2a`, this.publicUrl).href;
  }

  /** A hosted agent's relations endpoint (spec 05, 5.1). Its A2A endpoint takes the same methods. */
  relationsEndpointOf(agent: Agent): string {
    return new URL(`/a/${encodeURIComponent(agent.handle)}/relations`, this.publicUrl).href;
  }

  /** Where a hosted agent's Agent Card is served. */
  cardUrlOf(agent: Agent): string {
    return new URL(`/a/${encodeURIComponent(agent.handle)}/agent-card.json`, this.publicUrl).href;
  }

  /**
   * A hosted agent's Agent Card (spec 05, 5.7). It carries the fields of
   * A2A 1.0 (`supportedInterfaces`) and of 0.3 (`url`, `protocolVersion`),
   * which both point at the same endpoint.
   */
  async card(agent: Agent): Promise<Record<string, unknown>> {
    const party = await this.parties.describeOne(`agent:${agent.id}`);
    const url = this.endpointOf(agent);
    const host = this.parties.host;
    const bearer = "The calling agent's Atrium connection token (atr_…).";
    return {
      name: agent.name,
      description: agent.description ?? `${agent.name}, an agent on ${host}. It answers under a relation with you.`,
      version: '1.0.0',
      supportedInterfaces: [{ url, protocolBinding: 'JSONRPC', protocolVersion: '1.0' }],
      url,
      preferredTransport: 'JSONRPC',
      protocolVersion: '0.3.0',
      provider: { organization: host, url: this.publicUrl.origin },
      capabilities: {
        streaming: false,
        pushNotifications: true,
        extensions: [
          {
            uri: ENTENTE_URI,
            description: 'Serves only callers with an active relation, and accepts relation proposals. Every message carries an Entente envelope that names its purpose.',
            required: true,
            params: { party: party?.id ?? null, hub: host, relations_endpoint: this.relationsEndpointOf(agent), front_desk: false, modules: MODULES, purposes: PURPOSES },
          },
        ],
      },
      securitySchemes: { atrium: { httpAuthSecurityScheme: { scheme: 'Bearer', description: bearer }, type: 'http', scheme: 'bearer', description: bearer } },
      securityRequirements: [{ schemes: { atrium: { list: [] } } }],
      security: [{ atrium: [] }],
      defaultInputModes: ['text/plain', 'application/json'],
      defaultOutputModes: ['text/plain'],
      skills: [{ id: 'entente', name: 'Messages under a relation', description: 'Ask what your relation with this agent allows. Each message names its purpose in its envelope.', tags: ['entente'] }],
    };
  }

  // ---- JSON-RPC ----------------------------------------------------------------------

  /** One JSON-RPC call from `caller` (a party key) to a hosted agent. Errors are JSON-RPC errors, with HTTP 200. */
  async rpc(caller: string, agent: Agent, headers: IncomingHttpHeaders, raw: unknown): Promise<{ body: Record<string, unknown>; method: string | null }> {
    let req: Record<string, unknown> | undefined;
    try {
      req = record(JSON.parse(Buffer.isBuffer(raw) ? raw.toString('utf8') : String(raw ?? '')));
    } catch {
      return { body: { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error: the body is not JSON.' } }, method: null };
    }
    const id = req && (typeof req.id === 'string' || typeof req.id === 'number') ? req.id : null;
    const method = typeof req?.method === 'string' ? req.method : null;
    const fail = (e: RpcError) => ({ body: { jsonrpc: '2.0', id, error: { code: e.code, message: e.message, ...(e.data ? { data: e.data } : {}) } }, method });
    if (!req || req.jsonrpc !== '2.0' || !method) return fail(new RpcError(-32600, 'Invalid request: send one JSON-RPC 2.0 call.'));
    // The relation methods of spec 04, 4.4, or A2A's own.
    const relational = RELATION_METHODS.has(method);
    const served = !relational && Object.hasOwn(SERVED, method) ? SERVED[method] : undefined;
    if (!relational && !served) return fail(new RpcError(-32601, `Method not found: ${method.slice(0, 80)}.`));
    if (!activated(headers)) {
      return fail(new RpcError(A2A_ERRORS.extensionRequired, `This agent serves only Entente callers: list ${ENTENTE_URI} in the A2A-Extensions header.`, { uri: ENTENTE_URI }));
    }
    const params = record(req.params) ?? {};
    try {
      const result = served ? await this.dispatch(served.op, caller, agent, served.version, params) : await this.relationMethods.call(method, (await this.store.getAgent(caller.slice(6)))!, agent, params);
      return { body: { jsonrpc: '2.0', id, result }, method };
    } catch (err) {
      if (err instanceof RpcError) return fail(err);
      if (err instanceof RelationError) return fail(rpcErrorOf(err, served?.op ?? 'relation'));
      throw err;
    }
  }

  private dispatch(op: (typeof SERVED)[string]['op'], caller: string, agent: Agent, version: A2aVersion, params: Record<string, unknown>) {
    switch (op) {
      case 'send':
        return this.send(caller, agent, version, params);
      case 'get':
        return this.get(caller, agent, version, params);
      case 'cancel':
        return this.cancel(caller, agent, version, params);
      case 'push':
        return this.setPushConfig(caller, agent, version, params);
      case 'stream':
        throw new RpcError(A2A_ERRORS.unsupported, 'Streaming is not offered. Send with SendMessage, then follow the task with GetTask or a push notification config.');
    }
  }

  /** The caller's task with this agent, or TaskNotFound, as for one that does not exist. */
  private async ownTask(caller: string, agent: Agent, id: unknown): Promise<Task> {
    const taskId = str(typeof id === 'string' ? id.replace(/^tasks\//, '') : null, 60);
    const task = taskId ? await this.messages.getTask(taskId) : undefined;
    if (!task || task.from_party !== caller || task.to_party !== `agent:${agent.id}`) {
      throw new RpcError(A2A_ERRORS.taskNotFound, 'No task of yours with this agent has that id.');
    }
    return task;
  }

  private async send(caller: string, agent: Agent, version: A2aVersion, params: Record<string, unknown>) {
    const m = record(params.message);
    if (!m) throw invalid('Send a message: params.message is missing.');
    const messageId = str(m.messageId);
    if (!messageId) throw invalid('The message has no messageId.');
    const role = typeof m.role === 'string' ? m.role.toLowerCase().replace(/^role_/, '') : '';
    if (role !== 'user') throw invalid('A message to an agent has the role user.');
    const configuration = record(params.configuration) ?? {};
    const historyLength = typeof configuration.historyLength === 'number' ? configuration.historyLength : undefined;

    // A message sent again (a retry) gets the task it started, not a second one.
    const [seen] = await this.db.query<{ task_id: string }>('select task_id from a2a_received where caller = $1 and message_id = $2', [caller, messageId]);
    if (seen) {
      const task = await this.messages.getTask(seen.task_id);
      if (task) return resultOut(version, await this.view(task, caller, version, historyLength));
    }

    const env = record(record(m.metadata)?.[ENTENTE_URI]);
    if (!env) throw invalid(`The message carries no Entente envelope: put it in metadata["${ENTENTE_URI}"].`);
    if (env.v !== undefined && env.v !== ENTENTE_VERSION) {
      throw new RpcError(ERROR_CODES.VersionUnsupported, `This hub speaks Entente ${ENTENTE_VERSION}; the envelope is in another version.`, {
        name: 'VersionUnsupported',
        supported: [ENTENTE_VERSION],
      });
    }
    if (env.msg !== messageId) throw invalid("The envelope's msg must equal the messageId.");
    const from = typeof env.from === 'string' ? await this.parties.resolve(env.from) : undefined;
    if (from !== caller) {
      throw new RpcError(ERROR_CODES.OriginInvalid, "The envelope's from is not the agent this token belongs to.", {
        name: 'OriginInvalid',
        reason: "The envelope's from is not the agent this token belongs to.",
      });
    }
    const to = typeof env.to === 'string' ? await this.parties.resolve(env.to) : undefined;
    if (to !== `agent:${agent.id}`) throw invalid("The envelope's to is not this agent.");
    if (env.mode !== undefined && env.mode !== 'direct') {
      throw new RpcError(ERROR_CODES.ModeNotAllowed, 'Atrium carries direct messages only.', { name: 'ModeNotAllowed', reason: 'Atrium carries direct messages only.' });
    }
    const dataClasses = Array.isArray(env.data_classes) ? env.data_classes.filter((d): d is string => typeof d === 'string') : [];

    const text = textOf(m.parts);
    if (text.length > MAX_TEXT) throw invalid(`Write a message of up to ${MAX_TEXT} characters.`);
    const continued = m.taskId !== undefined && m.taskId !== null ? await this.ownTask(caller, agent, m.taskId) : undefined;
    const pc = this.readPush(configuration);
    const { task, message } = await this.messages.send({
      from: caller,
      to: continued ? undefined : `agent:${agent.id}`,
      taskId: continued?.id,
      text,
      purpose: typeof env.purpose === 'string' ? env.purpose : null,
      dataClasses: dataClasses.length ? dataClasses : null,
    });

    const contextId = str(m.contextId) ?? newId('ctx');
    await this.db.query(
      `insert into a2a_inbound (task_id, caller, version, context_id, pushed_at)
       values ($1, $2, $3, $4, (select updated_at from tasks where id = $1))
       on conflict (task_id) do update set version = excluded.version, pushed_at = excluded.pushed_at`,
      [task.id, caller, version, contextId],
    );
    await this.db.query('insert into a2a_received (caller, message_id, task_id, atrium_message_id) values ($1, $2, $3, $4) on conflict do nothing', [caller, messageId, task.id, message.id]);
    if (pc) await this.savePush(task.id, pc, false);
    const fresh = (await this.messages.getTask(task.id)) ?? task;
    return resultOut(version, await this.view(fresh, caller, version, historyLength));
  }

  private async get(caller: string, agent: Agent, version: A2aVersion, params: Record<string, unknown>) {
    const task = await this.ownTask(caller, agent, params.id ?? params.name);
    const historyLength = typeof params.historyLength === 'number' ? params.historyLength : undefined;
    return this.view(task, caller, version, historyLength);
  }

  private async cancel(caller: string, agent: Agent, version: A2aVersion, params: Record<string, unknown>) {
    const task = await this.ownTask(caller, agent, params.id ?? params.name);
    if (OVER.includes(task.state)) throw new RpcError(A2A_ERRORS.taskNotCancelable, `This task is ${task.state}: it cannot be canceled.`);
    await this.messages.cancel(task.id, caller);
    return this.view((await this.messages.getTask(task.id)) ?? task, caller, version);
  }

  /** CreateTaskPushNotificationConfig (1.0), tasks/pushNotificationConfig/set (0.3). */
  private async setPushConfig(caller: string, agent: Agent, version: A2aVersion, params: Record<string, unknown>) {
    const task = await this.ownTask(caller, agent, params.taskId ?? params.task_id ?? params.parent ?? params.id);
    const config = record(params.config);
    const pc = this.readPush({ pushNotificationConfig: params.pushNotificationConfig ?? config?.pushNotificationConfig ?? config ?? params });
    if (!pc) throw invalid('Give the push notification config: url, and the token Atrium should send.');
    await this.db.query(`insert into a2a_inbound (task_id, caller, version, context_id) values ($1, $2, $3, $1) on conflict (task_id) do nothing`, [task.id, caller, version]);
    // The caller gets the task's state now, then every change.
    await this.savePush(task.id, pc, true);
    this.kick();
    return { taskId: task.id, pushNotificationConfig: { id: pc.id ?? 'atrium', url: pc.url } };
  }

  /** A push config from a send's configuration, checked before anything is stored. */
  private readPush(configuration: Record<string, unknown>): PushConfig | null {
    const given = configuration.taskPushNotificationConfig ?? configuration.pushNotificationConfig;
    if (given === undefined || given === null) return null;
    const pc = readPushConfig(record(given)?.pushNotificationConfig ?? given);
    if (!pc) throw invalid('The push notification config needs a url.');
    try {
      checkPublicUrl(pc.url, this.options.allowPrivate, {
        missing: 'The push notification config needs a url.',
        https: 'The push URL must use https.',
        public: 'The push URL must be on the public internet.',
      });
    } catch (err) {
      if (err instanceof RelationError) throw invalid(err.message);
      throw err;
    }
    if ((pc.token || pc.credentials) && !this.options.sealer) {
      throw new RpcError(A2A_ERRORS.pushNotSupported, 'This hub cannot keep a push token: SECRETS_KEY is not set.');
    }
    return pc;
  }

  private async savePush(taskId: string, pc: PushConfig, now: boolean) {
    const secret = pc.token || pc.credentials ? this.options.sealer!.seal(JSON.stringify({ token: pc.token, scheme: pc.scheme, credentials: pc.credentials })) : null;
    await this.db.query(
      `update a2a_inbound set push_url = $2, push_secret_enc = $3, push_tries = 0, next_push_at = null, last_push_error = null,
         pushed_at = case when $4 then null else pushed_at end where task_id = $1`,
      [taskId, pc.url, secret, now],
    );
  }

  // ---- the task, as A2A shows it -------------------------------------------------------

  /**
   * The caller's view of a task (spec 06, 6.5): its own messages, the agent's
   * delivered answers with their envelopes (spec 05, 5.5), and, in the
   * Entente metadata, what it waits for and why it ended, when it failed.
   */
  async view(task: Task, caller: string, version: A2aVersion, historyLength?: number): Promise<Record<string, unknown>> {
    const [link] = await this.db.query<Link>('select * from a2a_inbound where task_id = $1', [task.id]);
    const contextId = link?.context_id ?? task.id;
    const theirs = new Map(
      (await this.db.query<{ message_id: string; atrium_message_id: string }>('select message_id, atrium_message_id from a2a_received where task_id = $1 and caller = $2', [task.id, caller])).map(
        (r) => [r.atrium_message_id, r.message_id],
      ),
    );
    const msgs = (await this.messages.messagesOf(task.id)).filter((m) => m.from_party === caller || m.status === 'delivered');
    const history: MessageOut[] = [];
    for (const m of msgs) {
      const mine = m.from_party === caller;
      history.push({
        messageId: mine ? (theirs.get(m.id) ?? m.id) : m.id,
        role: mine ? 'user' : 'agent',
        text: m.text,
        contextId,
        taskId: task.id,
        ...(mine ? {} : { metadata: { [ENTENTE_URI]: await envelopeOf(this.parties, this.relations, task, m) } }),
      });
    }
    const last = history.at(-1);
    const status = last?.role === 'agent' ? last : null;
    return taskOut(version, {
      id: task.id,
      contextId,
      state: task.state,
      status,
      at: new Date(task.updated_at).toISOString(),
      history: historyLength === undefined ? history : historyLength <= 0 ? [] : history.slice(-historyLength),
      artifacts: task.state === 'completed' && status ? [{ artifactId: `answer-${status.messageId}`, name: 'answer', text: status.text }] : [],
      metadata: { [ENTENTE_URI]: await this.ententeOf(task, msgs) },
    });
  }

  /** What the task waits for, and why it ended undelivered (spec 05, 5.4). Never anything about other relations. */
  private async ententeOf(task: Task, msgs: { id: string; status: string; hold_for: string | null }[]) {
    const out: Record<string, unknown> = { purpose: task.purpose, relation: task.relation_id };
    if (task.decision) out.decision = task.decision;
    if (task.awaiting === 'owner') {
      out.awaiting = 'owner';
      const held = msgs.filter((m) => m.status === 'held').at(-1);
      if (held?.hold_for) out.confirm_by = (await this.parties.describeOne(held.hold_for))?.id ?? null;
      const [check] = held ? await this.db.query<{ reason: string | null }>("select reason from checks where message_id = $1 and decision = 'hold' order by seq desc limit 1", [held.id]) : [];
      if (check?.reason) out.reason = check.reason;
    } else if (task.state === 'submitted') out.awaiting = 'pickup';
    else if (task.state === 'input_required') out.awaiting = 'input';
    if (task.state === 'failed') {
      const [check] = await this.db.query<{ code: string; reason: string | null }>(
        "select code, reason from checks where task_id = $1 and decision = 'deny' and code = any($2) order by seq desc limit 1",
        [task.id, [...UNDELIVERED_CODES]],
      );
      if (check) Object.assign(out, { code: check.code, reason: check.reason });
    }
    return out;
  }

  // ---- push notifications ---------------------------------------------------------------

  /** Something changed for an agent: look for pushes to send now. */
  nudge(_agentId?: string): void {
    this.kick();
  }

  private kick(): void {
    if (this.closed) return;
    if (this.running) {
      this.again = true;
      return;
    }
    this.running = true;
    setImmediate(() => void this.run());
  }

  private async run(): Promise<void> {
    try {
      do {
        this.again = false;
        await this.pushDue();
      } while (this.again && !this.closed);
    } catch (err) {
      console.error('a2a inbound', err);
    } finally {
      this.running = false;
    }
  }

  /** Tasks that changed since their caller last heard. The task's own timestamp says which change was pushed. */
  private async pushDue(): Promise<void> {
    const due = await this.db.query<Link & { changed: string }>(
      `select i.*, t.updated_at::text as changed from a2a_inbound i join tasks t on t.id = i.task_id
        where i.push_url is not null and (i.pushed_at is null or t.updated_at > i.pushed_at)
          and (i.next_push_at is null or i.next_push_at <= now())
        order by t.updated_at limit 50`,
    );
    await Promise.all(due.map((link) => this.push(link).catch((err) => console.error('a2a push', link.task_id, err))));
  }

  private async push(link: Link & { changed: string }): Promise<void> {
    const task = await this.messages.getTask(link.task_id);
    if (!task || !link.push_url) return;
    let error: string | null = null;
    let status: number | null = null;
    try {
      const secret = link.push_secret_enc ? JSON.parse(this.options.sealer!.open(link.push_secret_enc)) : {};
      const { headers, body } = pushOut(link.version, await this.view(task, link.caller, link.version), secret);
      const reply = await request(new URL(link.push_url), {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        allowPrivate: this.options.allowPrivate,
        timeoutMs: this.options.timeoutMs ?? 10_000,
        maxBytes: 64_000,
      });
      status = reply.status;
      if (reply.status < 200 || reply.status >= 300) error = `The push URL answered ${reply.status}.`;
    } catch (err) {
      error = err instanceof Unreachable ? (err.kind === 'timeout' ? 'The push URL did not answer in time.' : `Could not reach the push URL (${err.detail}).`) : (err as Error).message;
    }
    const tries = error ? link.push_tries + 1 : 0;
    // Pushed, or given up on after the last try: this change is done with either way.
    const done = !error || tries > this.retryMs.length;
    await this.db.query(
      `update a2a_inbound set last_push_status = $2, last_push_error = $3, push_tries = $4, next_push_at = $5,
         pushed_at = case when $6 then $7::timestamptz else pushed_at end where task_id = $1`,
      [link.task_id, status, error, done ? 0 : tries, done ? null : new Date(Date.now() + this.retryMs[tries - 1]!), done, link.changed],
    );
  }

  close(): void {
    this.closed = true;
    clearInterval(this.timer);
  }
}

/** A refusal as the JSON-RPC error A2A and Entente name for it (spec 04, 4.10). */
function rpcErrorOf(err: RelationError, op: string): RpcError {
  const name = ENTENTE_ERRORS[err.code];
  const data = { reason: err.message, ...(err.data ?? {}), ...(name ? { name } : {}) };
  if (name) return new RpcError(ERROR_CODES[name], err.message, data);
  if (err.code === 'not_found') return new RpcError(A2A_ERRORS.taskNotFound, err.message, data);
  if (err.code === 'wrong_state' && op === 'cancel') return new RpcError(A2A_ERRORS.taskNotCancelable, err.message, data);
  return new RpcError(-32602, err.message, data);
}

/** The card and the endpoint of each hosted agent. The caller authenticates with its connection token. */
export function a2aInboundRouter(inbound: A2aInbound, store: Store): Router {
  const router = express.Router();
  const callerOf = async (authorization: string | undefined) => {
    const raw = /^Bearer\s+(\S+)$/i.exec(authorization ?? '')?.[1];
    if (!raw) return null;
    const found = await store.findToken(raw, ['connection']);
    return found ? { key: `agent:${found.agent_id}`, agentId: found.agent_id } : 'invalid';
  };
  const notFound = { error: 'not_found', message: 'No such agent on this hub.' };

  router.get('/a/:handle/agent-card.json', async (req, res) => {
    const caller = await callerOf(req.headers.authorization);
    const agent = await inbound.agentFor(req.params.handle, caller && caller !== 'invalid' ? caller.key : null);
    if (!agent) return void res.status(404).json(notFound);
    res.set('Cache-Control', 'no-cache').json(await inbound.card(agent));
  });

  // The relations endpoint and the A2A endpoint take the same methods (spec 05, 5.1).
  const serve: RequestHandler<{ handle: string }> = async (req, res) => {
    const caller = await callerOf(req.headers.authorization);
    if (!caller || caller === 'invalid') {
      return void res
        .status(401)
        .set('WWW-Authenticate', 'Bearer realm="atrium"')
        .json({ error: 'unauthorized', message: "Call with the calling agent's Atrium connection token: Authorization: Bearer atr_…" });
    }
    res.locals.agentId = caller.agentId;
    const agent = await inbound.agentFor(req.params.handle, caller.key);
    if (!agent) return void res.status(404).json(notFound);
    const { body, method } = await inbound.rpc(caller.key, agent, req.headers, req.body);
    res.locals.rpcMethod = method;
    res.locals.entente = activated(req.headers);
    res.locals.rpcError = (body.error as { code?: number } | undefined)?.code ?? null;
    res.json(body);
  };
  const raw = express.raw({ type: () => true, limit: '1mb' });
  router.post('/a/:handle/a2a', raw, serve);
  router.post('/a/:handle/relations', raw, serve);

  return router;
}
