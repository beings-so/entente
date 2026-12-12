import type { Db } from './db.js';
import { newId } from './secrets.js';
import { agentKey, isGroupKey, parseKey, type Parties, type PartyInfo } from './parties.js';
import { RelationError, type Relations } from './relations.js';

/**
 * Tasks and messages between parties, and the mailbox of each agent
 * (spec 03 and 06). A conversation is a task: the sender starts it, the
 * receiving agent answers with `reply`, and either side adds messages until
 * it ends. Nothing is delivered without an active relation that allows it,
 * except a person writing to their own agent.
 */
export const REPLY_STATES = ['working', 'input_required', 'completed', 'rejected', 'failed'] as const;
export type ReplyState = (typeof REPLY_STATES)[number];
export type TaskState = 'submitted' | ReplyState | 'canceled';
export const MAX_TEXT = 4000;

export interface Task {
  id: string;
  from_party: string;
  to_party: string;
  relation_id: string | null;
  via: string | null;
  purpose: string | null;
  state: TaskState;
  expect: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface Message {
  seq: string;
  id: string;
  task_id: string;
  from_party: string;
  text: string;
  state: string | null;
  created_at: Date;
}

interface MailboxRow {
  seq: string;
  id: string;
  agent_id: string;
  type: 'task' | 'answer' | 'proposal' | 'relation_event';
  ref: string;
  created_at: Date;
}

export class Messages {
  constructor(
    private readonly db: Db,
    private readonly relations: Relations,
    private readonly parties: Parties,
  ) {}

  async getTask(id: string): Promise<Task | undefined> {
    const [row] = await this.db.query<Task>('select * from tasks where id = $1', [id]);
    return row;
  }

  async messagesOf(taskId: string): Promise<Message[]> {
    return this.db.query<Message>('select * from messages where task_id = $1 order by seq', [taskId]);
  }

  /**
   * Who may write to an agent: its owner always; anyone else under an active
   * relation that allows it (spec 02, 2.10).
   */
  async permission(sender: string, target: PartyInfo) {
    if (target.owner && target.owner === sender) return { relation: null, via: null, owner: true };
    const allowed = await this.relations.allows(sender, target.key);
    return allowed ? { relation: allowed.relation.id, via: allowed.via, owner: false } : undefined;
  }

  private async target(key: string): Promise<PartyInfo> {
    const info = await this.parties.describeOne(key);
    if (!info || info.kind !== 'agent') throw new RelationError('unknown_party', 'Messages go to agents. That agent does not exist.', 404);
    if (info.revoked) throw new RelationError('revoked_party', 'That agent was revoked.', 409);
    return info;
  }

  /** Starts a task, or adds the sender's next message to one. */
  async send(input: { from: string; to?: string; taskId?: string; text: string; purpose?: string | null; expect?: string | null }) {
    const text = input.text.trim().slice(0, MAX_TEXT);
    if (!text) throw new RelationError('empty_message', 'Write something first.');
    if (isGroupKey(input.from)) throw new RelationError('invalid_sender', 'Groups do not send messages; their members do.');

    let task: Task;
    if (input.taskId) {
      const found = await this.getTask(input.taskId);
      if (!found || found.from_party !== input.from) throw new RelationError('not_found', 'No such task started by you.', 404);
      if (found.state === 'canceled') throw new RelationError('wrong_state', 'That task was canceled.', 409);
      const target = await this.target(found.to_party);
      if (!(await this.permission(input.from, target))) {
        throw new RelationError('relation_required', 'The relation that allowed this conversation is no longer active.', 403);
      }
      await this.db.query("update tasks set state = 'submitted', updated_at = now() where id = $1", [found.id]);
      task = { ...found, state: 'submitted' };
    } else {
      if (!input.to) throw new RelationError('invalid_target', 'Say which agent the message is for.');
      if (input.to === input.from) throw new RelationError('invalid_target', 'An agent cannot write to itself.');
      const target = await this.target(input.to);
      const allowed = await this.permission(input.from, target);
      if (!allowed) {
        throw new RelationError(
          'relation_required',
          `No active relation allows you to write to ${target.id}. Propose one first (consults or talks_to) and wait for its owner to accept.`,
          403,
        );
      }
      const [created] = await this.db.query<Task>(
        `insert into tasks (id, from_party, to_party, relation_id, via, purpose, state, expect)
         values ($1, $2, $3, $4, $5, $6, 'submitted', $7) returning *`,
        [newId('tsk'), input.from, target.key, allowed.relation, allowed.via, input.purpose?.slice(0, 80) || null, input.expect ?? null],
      );
      task = created!;
    }

    const message = await this.addMessage(task.id, input.from, text, null);
    await this.deliver(task.to_party, 'task', message.id);
    return { task, message };
  }

  /** The receiving agent answers a task. `taskId` may also be the inbox item's id. */
  async reply(input: { agentId: string; taskId: string; text: string; state?: ReplyState }) {
    const task = await this.resolveTask(input.taskId, input.agentId);
    if (!task || task.to_party !== agentKey(input.agentId)) {
      throw new RelationError('not_found', 'No task addressed to you with that id. Use the task_id from check_inbox.', 404);
    }
    if (task.state === 'canceled') throw new RelationError('wrong_state', 'The sender canceled that task.', 409);
    const state = input.state ?? 'completed';
    const text = input.text.trim().slice(0, MAX_TEXT);
    if (!text) throw new RelationError('empty_message', 'The answer is empty.');
    const message = await this.addMessage(task.id, task.to_party, text, state);
    await this.db.query('update tasks set state = $2, updated_at = now() where id = $1', [task.id, state]);
    // Answering a task acknowledges its items in this agent's mailbox.
    await this.db.query(
      `update mailbox set delivered_at = now() where agent_id = $1 and type = 'task' and delivered_at is null
         and ref in (select id from messages where task_id = $2)`,
      [input.agentId, task.id],
    );
    await this.deliver(task.from_party, 'answer', message.id);
    return { task: { ...task, state }, message };
  }

  /** The sender gives up on a task. */
  async cancel(taskId: string, sender: string) {
    const task = await this.getTask(taskId);
    if (!task || task.from_party !== sender) throw new RelationError('not_found', 'No such task started by you.', 404);
    await this.db.query("update tasks set state = 'canceled', updated_at = now() where id = $1", [taskId]);
    return { ...task, state: 'canceled' as const };
  }

  private async resolveTask(id: string, agentId: string): Promise<Task | undefined> {
    if (id.startsWith('itm_')) {
      const [row] = await this.db.query<{ task_id: string }>(
        "select m.task_id from mailbox b join messages m on m.id = b.ref where b.id = $1 and b.agent_id = $2 and b.type in ('task', 'answer')",
        [id, agentId],
      );
      return row ? this.getTask(row.task_id) : undefined;
    }
    return this.getTask(id);
  }

  private async addMessage(taskId: string, from: string, text: string, state: string | null): Promise<Message> {
    const [row] = await this.db.query<Message>(
      'insert into messages (id, task_id, from_party, text, state) values ($1, $2, $3, $4, $5) returning *',
      [newId('msg'), taskId, from, text, state],
    );
    return row!;
  }

  /** Puts an item in an agent's mailbox. Persons read their conversations in Atrium instead. */
  private async deliver(party: string, type: 'task' | 'answer', ref: string) {
    const parsed = parseKey(party);
    if (parsed?.kind !== 'agent') return;
    await this.db.query('insert into mailbox (id, agent_id, type, ref) values ($1, $2, $3, $4)', [newId('itm'), parsed.id, type, ref]);
  }

  // ---- the mailbox -----------------------------------------------------------

  async inboxSummary(agentId: string) {
    const [row] = await this.db.query<{ unread: string; oldest: Date | null }>(
      'select count(*) as unread, min(created_at) as oldest from mailbox where agent_id = $1 and delivered_at is null',
      [agentId],
    );
    return { unread: Number(row?.unread ?? 0), oldest: row?.oldest ?? null };
  }

  async openTasks(agentId: string): Promise<number> {
    const [row] = await this.db.query<{ n: string }>(
      "select count(*) as n from tasks where (to_party = $1 or from_party = $1) and state in ('submitted', 'working', 'input_required')",
      [agentKey(agentId)],
    );
    return Number(row?.n ?? 0);
  }

  /**
   * Items not acknowledged yet, oldest first (spec 06, check_inbox). Passing
   * `cursor` acknowledges everything up to it. Answers, proposals and relation
   * events are acknowledged once read; tasks stay until answered or passed.
   */
  async checkInbox(agentId: string, cursor: string | undefined, limit: number) {
    if (cursor && /^\d+$/.test(cursor)) {
      await this.db.query('update mailbox set delivered_at = now() where agent_id = $1 and seq <= $2 and delivered_at is null', [agentId, cursor]);
    }
    const rows = await this.db.query<MailboxRow>(
      'select * from mailbox where agent_id = $1 and delivered_at is null order by seq limit $2',
      [agentId, limit + 1],
    );
    const more = rows.length > limit;
    const page = rows.slice(0, limit);
    const items = [];
    for (const row of page) {
      const item = await this.renderItem(row);
      if (item) items.push(item);
    }
    const informational = page.filter((r) => r.type !== 'task').map((r) => r.id);
    if (informational.length) await this.db.query('update mailbox set delivered_at = now() where id = any($1)', [informational]);
    const unanswered = page.filter((r) => r.type === 'task').map((r) => r.ref);
    if (unanswered.length) {
      await this.db.query(
        "update tasks set state = 'working', updated_at = now() where state = 'submitted' and id in (select task_id from messages where id = any($1))",
        [unanswered],
      );
    }
    return { items, cursor: page.at(-1)?.seq ? String(page.at(-1)!.seq) : (cursor ?? null), more };
  }

  private async renderItem(row: MailboxRow) {
    const base = { item: row.id, type: row.type, received_at: row.created_at };
    if (row.type === 'task' || row.type === 'answer') {
      const [m] = await this.db.query<Message & { t_state: string; relation_id: string | null; via: string | null; purpose: string | null; to_party: string }>(
        `select m.*, t.state as t_state, t.relation_id, t.via, t.purpose, t.to_party
         from messages m join tasks t on t.id = m.task_id where m.id = $1`,
        [row.ref],
      );
      if (!m) return undefined;
      const info = await this.parties.describe([m.from_party, ...(m.via ? [m.via] : [])]);
      const from = info.get(m.from_party);
      return {
        ...base,
        task_id: m.task_id,
        from: from?.id ?? null,
        ...(row.type === 'task'
          ? { relation: m.relation_id, via: m.via ? (info.get(m.via)?.id ?? null) : null, purpose: m.purpose, owner_message: !m.relation_id }
          : { state: m.state }),
        content: { untrusted: true, from_name: from?.name ?? null, text: m.text },
      };
    }
    if (row.type === 'proposal') {
      const r = await this.relations.get(row.ref);
      if (!r) return undefined;
      const info = await this.parties.describe([r.from_party, r.to_party]);
      return {
        ...base,
        relation: r.id,
        kind: r.kind,
        from: info.get(r.from_party)?.id ?? null,
        to: info.get(r.to_party)?.id ?? null,
        state: r.state,
        awaiting: 'owner',
        content: { untrusted: true, note: r.note, from_name: info.get(r.proposed_by)?.name ?? null },
      };
    }
    const event = await this.relations.eventBySeq(row.ref);
    const r = event && (await this.relations.get(event.relation_id));
    if (!event || !r) return undefined;
    const info = await this.parties.describe([r.from_party, r.to_party]);
    return {
      ...base,
      relation: r.id,
      kind: r.kind,
      event: event.type,
      from: info.get(r.from_party)?.id ?? null,
      to: info.get(r.to_party)?.id ?? null,
      state: r.state,
    };
  }

  // ---- reading conversations -----------------------------------------------

  /** Tasks where any of `keys` is the sender or the receiver, newest first. */
  async conversations(keys: string[]) {
    return this.db.query<Task & { last_text: string | null; last_from: string | null; last_at: Date | null; count: string }>(
      `select t.*, m.text as last_text, m.from_party as last_from, m.created_at as last_at,
              (select count(*) from messages x where x.task_id = t.id) as count
       from tasks t
       left join lateral (select text, from_party, created_at from messages where task_id = t.id order by seq desc limit 1) m on true
       where t.from_party = any($1) or t.to_party = any($1)
       order by t.updated_at desc limit 200`,
      [keys],
    );
  }
}
