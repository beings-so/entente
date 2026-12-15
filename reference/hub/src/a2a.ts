import type { Db } from './db.js';
import { RelationError } from './errors.js';
import { newId, newToken, safeEqual, sha256, type Sealer } from './secrets.js';
import { checkPublicUrl, request, Unreachable } from './net.js';
import { credentialHeaders, readCredentials, type AuthType } from './credentials.js';
import type { Parties } from './parties.js';
import type { Relations } from './relations.js';
import { A2aRelations } from './a2a-relations.js';
import type { Message, Messages, ReplyState } from './messages.js';
import { envelopeOf } from './envelope.js';
import {
  METHODS,
  TERMINAL,
  callHeaders,
  cardAddress,
  ententeOf,
  readCard,
  readResult,
  readTask,
  sendParams,
  type A2aVersion,
  type CardInfo,
  type RemoteMessage,
  type RemoteState,
  type RemoteTask,
  type Skill,
} from './a2a-wire.js';

/**
 * Outside A2A agents (spec 05; connecting-agents.md, 3.7). An agent that
 * serves an A2A endpoint is a push agent: the hub sends it each task over A2A
 * instead of keeping it for check_inbox.
 *
 * The owner gives the agent's Agent Card URL and the key the hub calls it
 * with. Before anything is sent, they prove they control the agent: the hub
 * gives a one-time code, the owner puts `<hub host>:<code>` in the card's
 * `hub_claims` (in the Entente extension's params, or in the card's
 * `metadata`), and the hub reads the card again.
 *
 * Delivery: the mailbox is the queue. A task for a verified agent is sent
 * with SendMessage, its Entente envelope in the message's metadata, and the
 * item counts as delivered once the agent took it; failed sends are tried
 * again, then the task ends undelivered. The hub asks for the agent's task
 * back at once and follows it: by push notification when the card offers
 * them, and by GetTask on a widening schedule. When the agent's task needs
 * input, finishes, fails or is rejected, its words become the answer, through
 * the same checks as any agent's `reply`.
 *
 * Relations: an agent whose card declares the Entente extension hears of its
 * relations as they move. Each proposal and relation event in its mailbox is
 * sent as a NotifyRelationEvent call (spec 04, 4.4) to the relations
 * endpoint its card names, or to its JSON-RPC endpoint, and is tried again
 * like a task. For any other agent they stay with its owner, who decides in
 * Needs you.
 */

export interface EndpointView {
  card_url: string;
  /** The agent's JSON-RPC endpoint, from its card. */
  url: string;
  protocol_version: A2aVersion;
  /** The card says the agent sends push notifications. */
  push: boolean;
  /** `relations_endpoint`: where the card's Entente extension takes relation methods, when it names a place of its own. */
  card: { name: string; description: string | null; skills: Skill[]; entente: boolean; relations_endpoint: string | null };
  auth_type: AuthType;
  header_name: string | null;
  secret_hint: string | null;
  /** When the owner proved they control the agent; nothing is sent before. */
  verified_at: Date | null;
  claim_issued_at: Date | null;
  enabled: boolean;
  created_at: Date;
  updated_at: Date;
  last_called_at: Date | null;
  last_status: number | null;
  last_error: string | null;
  last_ok_at: Date | null;
}

export interface EndpointRow extends EndpointView {
  agent_id: string;
  secret_enc: string | null;
  claim_hash: string | null;
}

export interface A2aOptions {
  /** Private and loopback addresses, and plain http, are allowed (development and tests only). */
  allowPrivate: boolean;
  /** Seals keys at rest. Without it, an endpoint can be saved only without a key. */
  sealer?: Sealer;
  /** Where agents post push notifications: this hub's public URL. */
  publicUrl: URL;
  timeoutMs?: number;
  /** How often the hub looks for work: tasks to send, agents' tasks to ask about. */
  intervalMs?: number;
  /** Waits before each new try of a send that failed for a reason that may pass. */
  retryMs?: number[];
  /** Waits between GetTask calls on one task; the last repeats. */
  pollMs?: number[];
  /** How long the hub follows an agent's task before it gives up on it (spec 03, 3.4: 72 hours). */
  deadlineMs?: number;
}

/** One task delivered over A2A (the a2a_tasks table). */
interface Link {
  task_id: string;
  agent_id: string;
  remote_task_id: string | null;
  context_id: string | null;
  remote_state: RemoteState | null;
  answered: string | null;
  callback_id: string;
  callback_hash: string | null;
  polls: number;
  next_poll_at: Date | null;
  sent_at: Date | null;
}

/** A mailbox item waiting for an agent with an endpoint. */
interface Item {
  item_id: string;
  agent_id: string;
  type: 'task' | 'proposal' | 'relation_event';
  /** The message of a task; the relation of a proposal; the event's seq of a relation event. */
  ref: string;
  /** The task of a task item. */
  task_id: string | null;
}

/** The outcome of one call: the result, or why there is none and whether trying again may help. */
type CallOutcome = { ok: true; result: unknown } | { ok: false; retry: boolean; error: string; rpcCode?: number };

/** The answer state for each state of the agent's task. */
const REPLY_FOR: Partial<Record<RemoteState, ReplyState>> = {
  completed: 'completed',
  input_required: 'input_required',
  auth_required: 'input_required',
  failed: 'failed',
  canceled: 'failed',
  rejected: 'rejected',
};

/** What to say when the agent ends in a state without words. */
const SILENT: Partial<Record<RemoteState, string>> = {
  completed: '[The agent finished the task without a text answer.]',
  input_required: '[The agent needs more from you to go on.]',
  auth_required: '[The agent needs credentials to go on.]',
  failed: '[The agent could not do the task.]',
  canceled: '[The agent canceled the task.]',
  rejected: '[The agent rejected the task.]',
};

/** Checks an Agent Card or A2A URL as the owner typed it, or as a card gives it. */
export function checkAgentUrl(input: unknown, allowPrivate: boolean): URL {
  return checkPublicUrl(input, allowPrivate, {
    missing: 'Paste the Agent Card URL.',
    https: 'The agent must use https.',
    public: 'The agent must be on the public internet.',
  });
}

/** Checks the relations endpoint a card names, under the rules of its A2A endpoint. */
function checkRelationsUrl(input: unknown, allowPrivate: boolean): URL {
  return checkPublicUrl(input, allowPrivate, {
    missing: "The card's relations_endpoint is not a URL.",
    https: "The card's relations_endpoint must use https.",
    public: "The card's relations_endpoint must be on the public internet.",
  });
}

export class A2aAgents {
  private readonly sealer?: Sealer;
  /** This hub's host, which a claim names: `<host>:<code>`. */
  private readonly host: string;
  private readonly timeoutMs: number;
  private readonly retryMs: number[];
  private readonly pollMs: number[];
  private readonly deadlineMs: number;
  private readonly timer: NodeJS.Timeout;
  /** How relations read in Entente's words, for NotifyRelationEvent. */
  private readonly words: A2aRelations;
  /** Sends that failed for a reason that may pass: tries so far, and when to try again. */
  private readonly backoff = new Map<string, { tries: number; at: number }>();
  private running = false;
  private again = false;
  private closed = false;

  constructor(
    private readonly db: Db,
    private readonly parties: Parties,
    private readonly messages: Messages,
    private readonly relations: Relations,
    private readonly options: A2aOptions,
  ) {
    this.sealer = options.sealer;
    this.host = parties.host;
    this.timeoutMs = options.timeoutMs ?? 15_000;
    this.retryMs = options.retryMs ?? [5_000, 30_000, 120_000, 600_000];
    this.pollMs = options.pollMs ?? [2_000, 5_000, 15_000, 30_000, 60_000, 120_000, 300_000, 600_000];
    this.deadlineMs = options.deadlineMs ?? 72 * 3600_000;
    this.timer = setInterval(() => this.kick(), options.intervalMs ?? 5_000);
    this.timer.unref?.();
    this.words = new A2aRelations(parties, relations);
  }

  // ---- the endpoint ----------------------------------------------------------------

  private view(row: EndpointRow): EndpointView {
    const { agent_id: _a, secret_enc: _s, claim_hash: _c, ...rest } = row;
    return rest;
  }

  async row(agentId: string): Promise<EndpointRow | undefined> {
    const [row] = await this.db.query<EndpointRow>('select * from agent_endpoints where agent_id = $1', [agentId]);
    return row;
  }

  async get(agentId: string): Promise<EndpointView | null> {
    const row = await this.row(agentId);
    return row ? this.view(row) : null;
  }

  /** What a claim looks like for this hub, with the code. */
  claimFor(code: string): string {
    return `${this.host}:${code}`;
  }

  /** Fetches and reads the card. Throws, with the reason for the owner, when it is not one the hub can use. */
  private async fetchCard(cardUrl: URL): Promise<CardInfo> {
    let status: number;
    let body: string;
    try {
      ({ status, body } = await request(cardUrl, {
        method: 'GET',
        headers: { accept: 'application/json', 'user-agent': 'Entente-Hub-A2A/1' },
        allowPrivate: this.options.allowPrivate,
        timeoutMs: this.timeoutMs,
        maxBytes: 256_000,
      }));
    } catch (err) {
      const why = err instanceof Unreachable ? err : new Unreachable('connection', (err as Error).message);
      const reason =
        why.kind === 'not_public'
          ? 'The address is not on the public internet.'
          : why.kind === 'timeout'
            ? 'The card URL did not answer in time.'
            : why.kind === 'too_large'
              ? 'The card is too large.'
              : `Could not reach the card URL (${why.detail}).`;
      throw new RelationError('card_unreachable', reason, 422);
    }
    if (status !== 200) throw new RelationError('card_unreachable', `The card URL answered ${status}.`, 422);
    let json: unknown;
    try {
      json = JSON.parse(body);
    } catch {
      throw new RelationError('invalid_card', 'The card URL did not return JSON.', 422);
    }
    const card = readCard(json);
    if (typeof card === 'string') throw new RelationError('invalid_card', card, 422);
    checkAgentUrl(card.url, this.options.allowPrivate);
    if (card.relations) card.relations = checkRelationsUrl(card.relations, this.options.allowPrivate).href;
    return card;
  }

  /**
   * Saves the agent's endpoint from its card. A new card URL needs a new
   * claim; the same card URL keeps a proof already made, or the claim that
   * waits. Returns the claim when there is a new one: it is shown once.
   */
  async save(agentId: string, input: Record<string, unknown>): Promise<{ endpoint: EndpointView; claim: string | null }> {
    const cardUrl = cardAddress(checkAgentUrl(input.card_url, this.options.allowPrivate));
    const existing = await this.row(agentId);
    const auth = readCredentials({ auth_type: 'none', ...input }, existing, this.sealer);
    const card = await this.fetchCard(cardUrl);
    const enabled = input.enabled === undefined ? (existing?.enabled ?? true) : input.enabled === true;
    // The same card keeps its proof, or the claim that waits for it.
    const keeps = !!existing && existing.card_url === cardUrl.href && !!(existing.verified_at || existing.claim_hash);
    const code = keeps ? null : newId('clm');
    const [row] = await this.db.query<EndpointRow>(
      `insert into agent_endpoints (agent_id, card_url, url, protocol_version, push, card, auth_type, header_name, secret_enc, secret_hint,
         claim_hash, claim_issued_at, verified_at, enabled)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, case when $11::text is null then null else now() end, $12, $13)
       on conflict (agent_id) do update set card_url = excluded.card_url, url = excluded.url, protocol_version = excluded.protocol_version,
         push = excluded.push, card = excluded.card, auth_type = excluded.auth_type, header_name = excluded.header_name,
         secret_enc = excluded.secret_enc, secret_hint = excluded.secret_hint,
         claim_hash = case when $11::text is null then agent_endpoints.claim_hash else excluded.claim_hash end,
         claim_issued_at = case when $11::text is null then agent_endpoints.claim_issued_at else excluded.claim_issued_at end,
         verified_at = excluded.verified_at, enabled = excluded.enabled, updated_at = now()
       returning *`,
      [
        agentId,
        cardUrl.href,
        card.url,
        card.version,
        card.push,
        JSON.stringify(cardView(card)),
        auth.auth_type,
        auth.header_name,
        auth.secret_enc,
        auth.secret_hint,
        code ? sha256(code) : null,
        keeps ? existing!.verified_at : null,
        enabled,
      ],
    );
    return { endpoint: this.view(row!), claim: code && this.claimFor(code) };
  }

  /**
   * Reads the card again. While a claim waits, it must carry it; once the
   * agent is verified, this brings what the hub knows of the card up to date.
   */
  async verify(agentId: string): Promise<EndpointView> {
    const row = await this.row(agentId);
    if (!row) throw new RelationError('not_found', 'This agent has no A2A endpoint.', 404);
    const card = await this.fetchCard(new URL(row.card_url));
    if (!row.verified_at) {
      const codes = card.claims.filter((c) => c.startsWith(`${this.host}:`)).map((c) => sha256(c.slice(this.host.length + 1)));
      if (!row.claim_hash || !codes.includes(row.claim_hash)) {
        throw new RelationError(
          'claim_not_found',
          `The card does not carry the code yet. Put "${this.host}:" followed by the code in hub_claims, publish the card, and check again.`,
          409,
        );
      }
    }
    const [saved] = await this.db.query<EndpointRow>(
      `update agent_endpoints set url = $2, protocol_version = $3, push = $4, card = $5,
         verified_at = coalesce(verified_at, now()), claim_hash = null, updated_at = now()
       where agent_id = $1 returning *`,
      [agentId, card.url, card.version, card.push, JSON.stringify(cardView(card))],
    );
    // Tasks that waited for the proof go now.
    this.kick();
    return this.view(saved!);
  }

  /** A new code for a claim that was lost before the card carried it. */
  async newClaim(agentId: string): Promise<{ endpoint: EndpointView; claim: string }> {
    const row = await this.row(agentId);
    if (!row) throw new RelationError('not_found', 'This agent has no A2A endpoint.', 404);
    if (row.verified_at) throw new RelationError('wrong_state', 'This agent is verified already.', 409);
    const code = newId('clm');
    const [saved] = await this.db.query<EndpointRow>(
      'update agent_endpoints set claim_hash = $2, claim_issued_at = now(), updated_at = now() where agent_id = $1 returning *',
      [agentId, sha256(code)],
    );
    return { endpoint: this.view(saved!), claim: this.claimFor(code) };
  }

  /** Pauses or resumes delivery. Tasks wait in the mailbox while it is paused. */
  async setEnabled(agentId: string, enabled: boolean): Promise<EndpointView> {
    const [row] = await this.db.query<EndpointRow>('update agent_endpoints set enabled = $2, updated_at = now() where agent_id = $1 returning *', [agentId, enabled]);
    if (!row) throw new RelationError('not_found', 'This agent has no A2A endpoint.', 404);
    if (enabled) this.kick();
    return this.view(row);
  }

  async remove(agentId: string): Promise<boolean> {
    const rows = await this.db.query('delete from agent_endpoints where agent_id = $1 returning agent_id', [agentId]);
    // Its tasks stay where they are; the hub stops asking about them.
    await this.db.query('update a2a_tasks set next_poll_at = null where agent_id = $1', [agentId]);
    return rows.length > 0;
  }

  // ---- delivery ----------------------------------------------------------------------

  /** Something landed in an agent's mailbox, or an agent's task changed: look for work now. */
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
        await this.sendDue();
        await this.pollDue();
      } while (this.again && !this.closed);
    } catch (err) {
      console.error('a2a', err);
    } finally {
      this.running = false;
    }
  }

  /**
   * What waits in verified agents' mailboxes, oldest first; each agent's in
   * order, agents side by side. Tasks, and for an agent that speaks Entente,
   * its proposals and relation events.
   */
  private async sendDue(): Promise<void> {
    // Anything else is for the agent's owner, who decides proposals in Needs you.
    await this.db.query(
      `update mailbox b set delivered_at = now() from agent_endpoints e
        where e.agent_id = b.agent_id and e.verified_at is not null and e.enabled and b.delivered_at is null and b.type <> 'task'
          and not (b.type in ('proposal', 'relation_event') and coalesce((e.card->>'entente')::boolean, false))`,
    );
    const rows = await this.db.query<Item>(
      `select b.id as item_id, b.agent_id, b.type, b.ref, m.task_id
         from mailbox b
         join agent_endpoints e on e.agent_id = b.agent_id and e.verified_at is not null and e.enabled
         left join messages m on b.type = 'task' and m.id = b.ref
        where b.delivered_at is null
          and (m.id is not null or (b.type in ('proposal', 'relation_event') and coalesce((e.card->>'entente')::boolean, false)))
        order by b.seq limit 100`,
    );
    const queues = await this.queuesOf(rows);
    const byAgent = new Map<string, Item[]>();
    for (const r of rows) byAgent.set(r.agent_id, [...(byAgent.get(r.agent_id) ?? []), r]);
    await Promise.all(
      [...byAgent.values()].map(async (items) => {
        // An item waits behind an earlier one of its task, or of its relation, so the agent reads them in order.
        const waiting = new Set<string>();
        for (const item of items) {
          const queue = queues.get(item.item_id)!;
          if (this.closed || waiting.has(queue)) continue;
          const b = this.backoff.get(item.item_id);
          if (b && b.at > Date.now()) {
            waiting.add(queue);
            continue;
          }
          const sent = await (item.type === 'task' ? this.sendOne(item) : this.notifyOne(item)).catch((err) => {
            console.error('a2a send', item.item_id, err);
            return false;
          });
          if (!sent) waiting.add(queue);
        }
      }),
    );
  }

  /** What each item waits behind: its task, or its relation. */
  private async queuesOf(items: Item[]): Promise<Map<string, string>> {
    const seqs = items.filter((i) => i.type === 'relation_event' && /^\d+$/.test(i.ref)).map((i) => i.ref);
    const events = seqs.length
      ? await this.db.query<{ seq: string; relation_id: string }>('select seq::text as seq, relation_id from relation_events where seq = any($1::bigint[])', [seqs])
      : [];
    const relationOf = new Map(events.map((e) => [e.seq, e.relation_id]));
    return new Map(
      items.map((i) => [i.item_id, i.type === 'task' ? `task:${i.task_id}` : `relation:${i.type === 'proposal' ? i.ref : (relationOf.get(i.ref) ?? i.ref)}`]),
    );
  }

  private async link(taskId: string): Promise<Link | undefined> {
    const [row] = await this.db.query<Link>('select * from a2a_tasks where task_id = $1', [taskId]);
    return row;
  }

  private async acknowledge(itemId: string) {
    this.backoff.delete(itemId);
    await this.db.query('update mailbox set delivered_at = now() where id = $1 and delivered_at is null', [itemId]);
  }

  /** Puts off a send that failed for a reason that may pass. False once its tries are used up. */
  private later(itemId: string): boolean {
    const tries = (this.backoff.get(itemId)?.tries ?? 0) + 1;
    if (tries > this.retryMs.length) return false;
    this.backoff.set(itemId, { tries, at: Date.now() + this.retryMs[tries - 1]! });
    return true;
  }

  /** Sends one message. True when it is done with: delivered, or given up on. */
  private async sendOne(item: Item): Promise<boolean> {
    const endpoint = await this.row(item.agent_id);
    const task = item.task_id ? await this.messages.getTask(item.task_id) : undefined;
    const [message] = await this.db.query<Message>('select * from messages where id = $1', [item.ref]);
    if (!endpoint || !task || !message) return false;
    if (task.state === 'canceled') {
      await this.acknowledge(item.item_id);
      return true;
    }

    let link = await this.link(task.id);
    if (!link) {
      [link] = await this.db.query<Link>('insert into a2a_tasks (task_id, agent_id, callback_id) values ($1, $2, $3) returning *', [task.id, item.agent_id, newId('cbk')]);
    }
    const over = !!link!.remote_state && TERMINAL.includes(link!.remote_state);
    const continues = !!link!.remote_task_id && !over;
    // An update takes no answer: nothing to follow, so no push either.
    const follow = task.purpose !== 'notify';
    const push = follow && endpoint.push && !continues ? { url: new URL(`/callbacks/a2a/${link!.callback_id}`, this.options.publicUrl).href, token: newToken() } : null;
    const params = sendParams(endpoint.protocol_version, {
      messageId: message.id,
      text: message.text,
      envelope: await envelopeOf(this.parties, this.relations, task, message),
      contextId: link!.context_id,
      taskId: continues ? link!.remote_task_id : null,
      referenceTaskId: over ? link!.remote_task_id : null,
      push,
    });

    const outcome = await this.call(endpoint, METHODS[endpoint.protocol_version].send, params);
    if (!outcome.ok) {
      if (outcome.retry && this.later(item.item_id)) {
        await this.db.query('update a2a_tasks set last_error = $2, updated_at = now() where task_id = $1', [task.id, outcome.error]);
        return false;
      }
      await this.acknowledge(item.item_id);
      await this.messages.undelivered(task.id, 'undelivered', outcome.error);
      return true;
    }

    await this.acknowledge(item.item_id);
    await this.db.query('update agents set last_seen_at = now() where id = $1', [item.agent_id]);
    await this.db.query(
      `update a2a_tasks set sent_at = now(), polls = 0, answered = null, last_error = null, updated_at = now(),
         callback_hash = coalesce($2, callback_hash) where task_id = $1`,
      [task.id, push ? sha256(push.token) : null],
    );
    if (!follow) return true;
    const result = readResult(outcome.result);
    if (!result) {
      await this.messages.undelivered(task.id, 'lost', 'The agent took the task but answered with neither a task nor a message.');
      return true;
    }
    if ('message' in result) await this.answerWith(task.id, item.agent_id, result.message);
    else await this.follow(task.id, item.agent_id, result.task, !!push);
    return true;
  }

  // ---- relations ---------------------------------------------------------------------

  /**
   * Tells an agent that speaks Entente of a proposal or a relation event:
   * NotifyRelationEvent at its relations endpoint. A call that fails for a
   * reason that may pass is tried again like a task; after that, or any other
   * refusal, it is given up on, and its owner still decides in the hub. True
   * when it is done with.
   */
  private async notifyOne(item: Item): Promise<boolean> {
    const endpoint = await this.row(item.agent_id);
    if (!endpoint) return false;
    const params = await this.relationEvent(item);
    if (!params) {
      // The relation or its event is gone: nothing to tell.
      await this.acknowledge(item.item_id);
      return true;
    }
    const outcome = await this.call(endpoint, 'NotifyRelationEvent', params, endpoint.card.relations_endpoint ?? endpoint.url);
    if (!outcome.ok && outcome.retry && this.later(item.item_id)) return false;
    await this.acknowledge(item.item_id);
    if (outcome.ok) await this.db.query('update agents set last_seen_at = now() where id = $1', [item.agent_id]);
    return true;
  }

  /**
   * NotifyRelationEvent's params: the event (spec 04, 4.5), with the sides'
   * public ids. A proposal, and a relation granted at once, come with the
   * relation itself: the agent has not seen it before.
   */
  private async relationEvent(item: Item): Promise<Record<string, unknown> | null> {
    if (item.type === 'proposal') {
      const r = await this.relations.get(item.ref);
      const proposed = r && (await this.relations.events(r.id)).find((e) => e.type === 'proposed');
      if (!r || !proposed) return null;
      const [event] = await this.words.events(r, [proposed]);
      return { event, relation: await this.words.document(r) };
    }
    const e = await this.relations.eventBySeq(item.ref);
    const r = e && (await this.relations.get(e.relation_id));
    if (!e || !r) return null;
    const [event] = await this.words.events(r, [e]);
    return { event, ...(e.type === 'granted' ? { relation: await this.words.document(r) } : {}) };
  }

  // ---- following the agent's task --------------------------------------------------

  /** When to ask about a task next: sooner at first, then less often. With push, the hub asks less. */
  private nextPoll(polls: number, push: boolean): Date {
    const i = Math.min(polls + (push ? 3 : 0), this.pollMs.length - 1);
    return new Date(Date.now() + this.pollMs[i]!);
  }

  /** Takes in where the agent's task stands, and answers when it needs the sender or is over. */
  private async follow(taskId: string, agentId: string, remote: RemoteTask, push: boolean): Promise<void> {
    const link = await this.link(taskId);
    if (!link) return;
    await this.db.query(
      'update a2a_tasks set remote_task_id = $2, context_id = coalesce($3, context_id), remote_state = $4, last_error = null, updated_at = now() where task_id = $1',
      [taskId, remote.id, remote.contextId, remote.state],
    );
    const reply = REPLY_FOR[remote.state];
    if (!reply) {
      // Submitted, working, or a state the hub does not know: the agent has it; ask again later.
      await this.messages.picked(taskId);
      await this.db.query('update a2a_tasks set polls = polls + 1, next_poll_at = $2 where task_id = $1', [taskId, this.nextPoll(link.polls, push)]);
      return;
    }
    // Over, or waiting for the sender: nothing to ask until the sender writes again.
    await this.db.query('update a2a_tasks set next_poll_at = null where task_id = $1', [taskId]);
    const status = remote.status?.role === 'user' ? null : remote.status;
    const fingerprint = `${remote.id}|${remote.state}|${status?.messageId ?? remote.statusAt ?? ''}`;
    if (link.answered === fingerprint) return;
    const words = remote.state === 'completed' ? [status?.text ?? '', ...remote.artifacts] : [status?.text ?? ''];
    const said = ententeOf(...[status?.metadata, remote.metadata].filter((m): m is Record<string, unknown> => !!m));
    await this.answer(taskId, agentId, fingerprint, {
      state: reply,
      text: words.filter(Boolean).join('\n\n') || SILENT[remote.state]!,
      decision: said.decision,
      dataClasses: said.data_classes,
    });
  }

  /** The agent answered at once with a message instead of a task: that is its answer, and the task is over. */
  private async answerWith(taskId: string, agentId: string, message: RemoteMessage): Promise<void> {
    await this.db.query(
      "update a2a_tasks set remote_task_id = coalesce($2, remote_task_id), context_id = coalesce($3, context_id), remote_state = 'completed', next_poll_at = null, updated_at = now() where task_id = $1",
      [taskId, message.taskId, message.contextId],
    );
    const said = ententeOf(message.metadata);
    await this.answer(taskId, agentId, `message|${message.messageId ?? ''}`, {
      state: 'completed',
      text: message.text || SILENT.completed!,
      decision: said.decision,
      dataClasses: said.data_classes,
    });
  }

  /**
   * Turns the agent's words into its answer, with the checks of any reply.
   * An answer the checks refuse ends the task: the agent cannot be asked to
   * answer again over A2A.
   */
  private async answer(taskId: string, agentId: string, fingerprint: string, a: { state: ReplyState; text: string; decision: string | null; dataClasses: string[] | null }) {
    await this.db.query('update a2a_tasks set answered = $2 where task_id = $1', [taskId, fingerprint]);
    try {
      await this.messages.reply({ agentId, taskId, text: a.text, state: a.state, decision: a.decision, dataClasses: a.dataClasses });
    } catch (err) {
      if (!(err instanceof RelationError)) throw err;
      // The sender canceled it, or it is closed already: nothing to say.
      if (err.code === 'wrong_state' || err.code === 'not_found') return;
      await this.messages.undelivered(taskId, 'answer_refused', err.message);
    }
  }

  /** Agents' tasks due for a GetTask. */
  private async pollDue(): Promise<void> {
    const due = await this.db.query<Link>('select * from a2a_tasks where next_poll_at <= now() order by next_poll_at limit 50');
    await Promise.all(due.map((link) => this.poll(link).catch((err) => console.error('a2a poll', link.task_id, err))));
  }

  private async poll(link: Link): Promise<void> {
    const endpoint = await this.row(link.agent_id);
    const stop = () => this.db.query('update a2a_tasks set next_poll_at = null where task_id = $1', [link.task_id]);
    if (!endpoint?.verified_at || !link.remote_task_id) return void (await stop());
    const task = await this.messages.getTask(link.task_id);
    if (!task || task.state === 'canceled' || task.state === 'failed') return void (await stop());
    if (link.sent_at && Date.now() - new Date(link.sent_at).getTime() > this.deadlineMs) {
      await stop();
      return this.lose(link, `No answer within ${Math.round(this.deadlineMs / 3600_000)} hours.`);
    }
    if (!endpoint.enabled) {
      await this.db.query('update a2a_tasks set next_poll_at = $2 where task_id = $1', [link.task_id, this.nextPoll(this.pollMs.length, false)]);
      return;
    }
    const outcome = await this.call(endpoint, METHODS[endpoint.protocol_version].get, { id: link.remote_task_id });
    if (outcome.ok) {
      const remote = readTask(outcome.result);
      if (remote) return this.follow(link.task_id, link.agent_id, remote, endpoint.push);
    }
    const error = outcome.ok ? 'The agent answered GetTask with something that is not a task.' : outcome.error;
    // -32001: the agent does not know the task any more.
    if (!outcome.ok && outcome.rpcCode === -32001) {
      await stop();
      return this.lose(link, error);
    }
    await this.db.query('update a2a_tasks set polls = polls + 1, next_poll_at = $2, last_error = $3, updated_at = now() where task_id = $1', [
      link.task_id,
      this.nextPoll(link.polls, endpoint.push),
      error,
    ]);
  }

  private async lose(link: Link, reason: string) {
    await this.messages.undelivered(link.task_id, 'lost', reason);
  }

  /**
   * A push notification from the agent (POST /callbacks/a2a/<id>). The hub does
   * not take the state from the body: it asks the agent with GetTask, with
   * its own key. False when the id or the token is wrong.
   */
  async pushed(callbackId: string, token: string | null): Promise<boolean> {
    if (!token || !/^cbk_[0-9A-Za-z]{16}$/.test(callbackId)) return false;
    const [link] = await this.db.query<Link>('select * from a2a_tasks where callback_id = $1', [callbackId]);
    if (!link?.callback_hash || !safeEqual(sha256(token), link.callback_hash)) return false;
    if (link.remote_state && TERMINAL.includes(link.remote_state) && link.answered) return true;
    await this.db.query('update a2a_tasks set next_poll_at = now() where task_id = $1', [link.task_id]);
    this.kick();
    return true;
  }

  /** The sender canceled a task: cancel the agent's task too, if it is still going. Best effort. */
  async cancelled(taskId: string): Promise<void> {
    const link = await this.link(taskId);
    if (!link) return;
    await this.db.query('update a2a_tasks set next_poll_at = null where task_id = $1', [taskId]);
    if (!link.remote_task_id || (link.remote_state && TERMINAL.includes(link.remote_state))) return;
    const endpoint = await this.row(link.agent_id);
    if (!endpoint?.verified_at || !endpoint.enabled) return;
    const outcome = await this.call(endpoint, METHODS[endpoint.protocol_version].cancel, { id: link.remote_task_id });
    if (outcome.ok) await this.db.query("update a2a_tasks set remote_state = 'canceled' where task_id = $1", [taskId]);
  }

  // ---- calls ---------------------------------------------------------------------------

  /** One JSON-RPC call to the agent, at its endpoint or another URL its card names, recorded on its endpoint for the owner to see. */
  private async call(endpoint: EndpointRow, method: string, params: Record<string, unknown>, url = endpoint.url): Promise<CallOutcome> {
    let outcome: CallOutcome;
    let status: number | null = null;
    try {
      const headers = { ...callHeaders(endpoint.protocol_version), 'user-agent': 'Entente-Hub-A2A/1', ...credentialHeaders(endpoint, this.sealer) };
      const body = JSON.stringify({ jsonrpc: '2.0', id: newId('rpc'), method, params });
      const reply = await request(new URL(url), { method: 'POST', headers, body, allowPrivate: this.options.allowPrivate, timeoutMs: this.timeoutMs, maxBytes: 2_000_000 });
      status = reply.status;
      outcome = readRpc(reply.status, reply.body);
    } catch (err) {
      if (err instanceof Unreachable) {
        const error =
          err.kind === 'not_public'
            ? 'The address is not on the public internet.'
            : err.kind === 'timeout'
              ? 'The agent did not answer in time.'
              : err.kind === 'too_large'
                ? "The agent's answer is too large."
                : `Could not reach the agent (${err.detail}).`;
        outcome = { ok: false, retry: err.kind !== 'too_large', error };
      } else {
        // The key cannot be read: only its owner can fix that.
        outcome = { ok: false, retry: false, error: (err as Error).message };
      }
    }
    await this.db.query(
      `update agent_endpoints set last_called_at = now(), last_status = $2, last_error = $3,
         last_ok_at = case when $4 then now() else last_ok_at end where agent_id = $1`,
      [endpoint.agent_id, status, outcome.ok ? null : outcome.error, outcome.ok],
    );
    return outcome;
  }

  close(): void {
    this.closed = true;
    clearInterval(this.timer);
  }
}

const cardView = (card: CardInfo): EndpointView['card'] => ({
  name: card.name,
  description: card.description,
  skills: card.skills,
  entente: card.entente,
  relations_endpoint: card.relations,
});

/**
 * Reads a JSON-RPC answer. HTTP 429 and 5xx, and an internal error, may pass;
 * anything else the agent refused is final for that message.
 */
function readRpc(status: number, body: string): CallOutcome {
  if (status === 429 || status >= 500) return { ok: false, retry: true, error: `The agent answered ${status}.` };
  let json: Record<string, unknown> | undefined;
  try {
    const parsed: unknown = JSON.parse(body);
    json = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : undefined;
  } catch {
    json = undefined;
  }
  const error = json?.error as { code?: unknown; message?: unknown } | undefined;
  if (error && typeof error === 'object') {
    const code = typeof error.code === 'number' ? error.code : 0;
    const said = typeof error.message === 'string' ? error.message.replace(/\s+/g, ' ').slice(0, 200) : '';
    return { ok: false, retry: code === -32603, error: `The agent refused the call (${code}). ${said}`.trim(), rpcCode: code };
  }
  if (status < 200 || status >= 300) return { ok: false, retry: false, error: `The agent answered ${status}.` };
  if (json?.jsonrpc !== '2.0' || !('result' in json)) return { ok: false, retry: false, error: 'The agent did not answer with JSON-RPC.' };
  return { ok: true, result: json.result };
}
