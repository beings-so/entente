import type { Db } from './db.js';
import type { User } from './accounts.js';
import { newId } from './secrets.js';
import { agentKey, isGroupKey, parseKey, personKey, type Parties, type PartyInfo } from './parties.js';
import { RelationError, type Candidate, type Relation, type Relations } from './relations.js';
import type { Checks } from './checks.js';
import { screenText, type ContentScreener, type ModelVerdict, type Signal } from './screen.js';
import {
  DECISIONS,
  DEFAULT_DATA,
  PURPOSES,
  WHY_WORDS,
  dataAllowed,
  dataProblem,
  isDecisionPurpose,
  isPurpose,
  isWrite,
  judge,
  type DataClass,
  type Decision,
  type Limit,
  type Purpose,
  type Side,
  type Verdict,
  type Why,
} from './purposes.js';
import { decisionProblem } from '@entente/sdk/rules';

/**
 * Tasks and messages between parties, and the mailbox of each agent
 * (spec 03, 04 and 06). A conversation is a task: the sender starts it, the
 * receiving agent answers with `reply`, and either side adds messages until
 * it ends.
 *
 * Every message is checked before it is delivered (spec 04, 4.3): it needs an
 * active relation that allows its purpose, a secret never passes, and a write
 * the relation does not allow yet, or text that tries to instruct the
 * receiver, waits for a person (spec 02, 2.12). A person writing to their
 * own agent is not checked.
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
  awaiting: 'owner' | null;
  expect: string | null;
  /** The answer's decision, for authorize and review tasks (spec 04, 4.11). */
  decision: Decision | null;
  /** Who delegated or approved what this task carries out (spec 04, 4.2). */
  origin: OriginHop[];
  created_at: Date;
  updated_at: Date;
}

/** A hop before the sender's own `sent` hop. */
export interface OriginHop {
  act: 'delegated' | 'authorized';
  party: string;
  /** The task that carried the delegation or the approval. */
  task_id: string;
  at: string;
}

export type MessageStatus = 'delivered' | 'held' | 'blocked';
export interface Message {
  seq: string;
  id: string;
  task_id: string;
  from_party: string;
  text: string;
  state: string | null;
  status: MessageStatus;
  purpose: string | null;
  decision: Decision | null;
  hold_for: string | null;
  /** Who decides after `hold_for`, and on what, when a hold has two steps. */
  next_hold: Stage | null;
  approved_by: string | null;
  approved_at: Date | null;
  /** What the sender declared the text carries (spec 02, 2.3); null before this was kept. */
  data_classes: string[] | null;
  created_at: Date;
}

/** One person's part of a hold: who decides, why, and what Always would allow. */
export interface Stage {
  decided_by: string;
  reasons: string[];
  /** Writes the receiving side's person may allow, or data classes the sending side's person may let out. */
  needs: string[];
  /** The ledger's code for it. */
  code: string;
  /** One of the first messages an agent sends under a relation: the person may trust it from now on. */
  trust?: boolean;
}

/** Why a message waits for a person, for the sender and for the person. */
export interface Held {
  /** Writes that need the receiving side's person. */
  purposes: Purpose[];
  /** Every reason, for both steps. */
  reasons: string[];
  /** The person who decides first. */
  decided_by: string;
  /** What the first person decides on. */
  needs: string[];
  code: string;
  trust: boolean;
  /** The receiving side's person, who decides once the sending side's person released it. */
  next: Stage | null;
}

/**
 * A hold in at most two steps (spec 02, 2.12; spec 08, 8.2): first the
 * sender's own person, for what would leave their side, then the receiving
 * side's person, for what is asked of it. One person deciding both decides once.
 */
function holdOf(own: Stage | null, theirs: Stage | null, purposes: Purpose[]): Held | null {
  if (own && theirs && own.decided_by === theirs.decided_by) {
    own = { ...own, reasons: [...own.reasons, ...theirs.reasons], needs: [...own.needs, ...theirs.needs], code: own.trust && !own.needs.length ? theirs.code : own.code };
    theirs = null;
  }
  const first = own ?? theirs;
  if (!first) return null;
  return {
    purposes,
    reasons: [...(own?.reasons ?? []), ...(theirs?.reasons ?? [])],
    decided_by: first.decided_by,
    needs: first.needs,
    code: first.code,
    trust: first.trust ?? false,
    next: own ? theirs : null,
  };
}

/**
 * Adds the review of an agent's first messages to its own person's stage
 * (the hub's own rule: spec 02, 2.3 lets a side ask a person more often than
 * the terms require).
 */
function withTrust(own: Stage | null, trial: Trial | null, owner: string | null): Stage | null {
  if (!trial || !owner) return own;
  const reason = `one of the first messages your agent sends under this relation (${trial.sent + 1} of ${trial.of})`;
  if (own) return { ...own, reasons: [...own.reasons, reason], trust: true };
  return { decided_by: owner, reasons: [reason], needs: [], code: 'trust_period', trust: true };
}

/** Where an agent stands in the review of its first messages under a relation. */
interface Trial {
  sent: number;
  of: number;
}

/** The data classes the model read that may not leave the sender's side. */
const leaking = (v: ModelVerdict | null, shareable: readonly string[]) => (v?.data_classes ?? []).filter((c) => !shareable.includes(c));

const dataReasons = (classes: string[]) => classes.map((c) => `carries ${c}, which this relation does not let leave its side`);

interface MailboxRow {
  seq: string;
  id: string;
  agent_id: string;
  type: 'task' | 'answer' | 'proposal' | 'relation_event' | 'check';
  ref: string;
  created_at: Date;
}

interface Judged {
  purpose: Purpose;
  verdict: Verdict;
  why: Why;
  candidate: Candidate | null;
}

const unique = <T>(list: T[]) => [...new Set(list)];

/** Why a push agent's task ended without its answer: not delivered, answer refused, or lost by the agent. */
export const UNDELIVERED_CODES = ['undelivered', 'answer_refused', 'lost'] as const;
export type UndeliveredCode = (typeof UNDELIVERED_CODES)[number];
const isUndelivered = (code: string | null): code is UndeliveredCode => !!code && (UNDELIVERED_CODES as readonly string[]).includes(code);

/** A credential the model reads, which the heuristics did not (spec 08, 8.3): refused as a secret. */
const MODEL_CREDENTIAL = 'a credential';
const CREDENTIAL_SIGNAL: Signal = { kind: 'model', label: 'model: the text carries credentials' };

/** What the ledger keeps of a model's verdict: its view and the numbers, never the text. */
const noteOf = (v: ModelVerdict | null): Record<string, unknown> | null =>
  v
    ? {
        model: v.model,
        injection: v.injection,
        writes: v.writes,
        fits_purpose: v.fits_purpose,
        data_classes: v.data_classes,
        credentials: v.credentials,
        reason: v.reason,
        ms: v.ms,
        ...(v.scores ? { scores: v.scores } : {}),
      }
    : null;

/** The data classes a message declares; text when it declares none. */
const declaredData = (given: string[] | null | undefined): string[] => (given?.length ? unique(given) : [...DEFAULT_DATA]);

export class Messages {
  /** Told when a task or an answer lands in an agent's mailbox (to wake the agent). */
  onDeliver?: (agentId: string) => void;
  /** Told when a sender cancels a task (to cancel it where it was delivered). */
  onCancel?: (taskId: string) => void;

  constructor(
    private readonly db: Db,
    private readonly relations: Relations,
    private readonly parties: Parties,
    private readonly checks: Checks,
    private readonly screener?: ContentScreener,
    /** The hub's default for agents.trust_review. */
    private readonly trustReview = 3,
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
   * relation that lets them ask it something (spec 02, 2.10).
   */
  async permission(sender: string, target: PartyInfo) {
    if (target.owner && target.owner === sender) return { relation: null, via: null, owner: true };
    const allowed = await this.relations.allows(sender, target.key);
    return allowed ? { relation: allowed.relation.id, via: allowed.via, owner: false } : undefined;
  }

  /**
   * What `sender` may ask the agent `target` now: purposes allowed without a
   * person, and writes that would be held for one (spec 02, 2.12).
   */
  async purposesFor(sender: string, target: string, cands?: Candidate[]): Promise<{ allowed: Purpose[]; ask_first: Purpose[] }> {
    const info = await this.parties.describeOne(target);
    if (info?.owner && info.owner === sender) return { allowed: [...PURPOSES], ask_first: [] };
    const judged = await this.judgeAll(sender, cands ?? (await this.relations.candidates(sender, target)), [...PURPOSES]);
    return {
      allowed: judged.filter((j) => j.verdict === 'allow').map((j) => j.purpose),
      ask_first: judged.filter((j) => j.verdict === 'person').map((j) => j.purpose),
    };
  }

  /** Each purpose against every relation that covers the pair; `may_not` anywhere wins. */
  private async judgeAll(sender: string, cands: Candidate[], purposes: Purpose[]): Promise<Judged[]> {
    const out: Judged[] = [];
    for (const purpose of purposes) {
      let found: Judged | undefined;
      let person: Judged | undefined;
      let deny: Judged | undefined;
      for (const c of cands) {
        const limit = c.relation.terms.limits?.[purpose];
        const usedToday = limit?.per_day !== undefined ? await this.checks.usedToday(c.relation.id, purpose, c.direct ? sender : undefined) : 0;
        const j = judge({ kind: c.relation.kind, terms: c.relation.terms, side: c.side, direct: c.direct, purpose, usedToday });
        const entry = { purpose, ...j, candidate: c };
        if (j.why === 'may_not') {
          found = entry;
          break;
        }
        if (j.verdict === 'allow') found ??= entry;
        else if (j.verdict === 'person') person ??= entry;
        else deny ??= entry;
      }
      out.push(found ?? person ?? deny ?? { purpose, verdict: 'deny', why: 'not_named', candidate: null });
    }
    return out;
  }

  private async target(key: string): Promise<PartyInfo> {
    const info = await this.parties.describeOne(key);
    if (!info || info.kind !== 'agent') throw new RelationError('unknown_party', 'Messages go to agents. That agent does not exist.', 404);
    if (info.revoked) throw new RelationError('revoked_party', 'That agent was revoked.', 409);
    return info;
  }

  private purposeError(given: unknown) {
    const list = PURPOSES.join(', ');
    return new RelationError(
      'invalid_purpose',
      given ? `Unknown purpose "${String(given).slice(0, 40)}". Use one of ${list}.` : `Say what the message is for: purpose is one of ${list}.`,
      400,
      { purposes: [...PURPOSES] },
    );
  }

  /** The model's view, when a model screens content. Never throws: heuristics stand on their own. */
  private async modelVerdict(text: string, purpose: string | null, direction: 'request' | 'answer'): Promise<ModelVerdict | null> {
    if (!this.screener) return null;
    try {
      return await this.screener.screen({ text, purpose, direction });
    } catch {
      return null;
    }
  }

  /** The model's view of injection, as a signal; it holds the message only when high. */
  private injectionSignal(v: ModelVerdict | null): Signal[] {
    return v && v.injection !== 'none' ? [{ kind: 'model', label: `model: ${v.injection} risk of injection` }] : [];
  }

  private modelSignals(v: ModelVerdict | null): Signal[] {
    if (!v) return [];
    const out: Signal[] = [...this.injectionSignal(v)];
    for (const p of v.writes) out.push({ kind: 'model', label: `model: the text asks to ${p}`, purpose: p });
    if (v.fits_purpose === 'unsure' || v.fits_purpose === 'no') out.push({ kind: 'model', label: `model: the text ${v.fits_purpose === 'no' ? 'goes' : 'may go'} beyond its purpose` });
    if (v.data_classes.length) out.push({ kind: 'model', label: `model: the text carries ${v.data_classes.join(', ')}` });
    return out;
  }

  /** Starts a task, or adds the sender's next message to one. */
  async send(input: {
    from: string;
    to?: string;
    taskId?: string;
    text: string;
    purpose?: string | null;
    expect?: string | null;
    /** An approved authorize task the sender sent, which this request acts on. */
    authorization?: string | null;
    /** A task delegated to the sender, which this request carries out. */
    delegatedTask?: string | null;
    /** What the text carries (spec 02, 2.3); text when not given. */
    dataClasses?: string[] | null;
  }) {
    const text = input.text.trim().slice(0, MAX_TEXT);
    if (!text) throw new RelationError('empty_message', 'Write something first.');
    if (isGroupKey(input.from)) throw new RelationError('invalid_sender', 'Groups do not send messages; their members do.');

    let found: Task | undefined;
    let target: PartyInfo;
    if (input.taskId) {
      found = await this.getTask(input.taskId);
      if (!found || found.from_party !== input.from) throw new RelationError('not_found', 'No such task started by you.', 404);
      if (found.state === 'canceled') throw new RelationError('wrong_state', 'That task was canceled.', 409);
      if (found.decision) throw new RelationError('wrong_state', `A decision (${found.decision}) closed that task. Start a new one.`, 409);
      if (input.authorization || input.delegatedTask) throw new RelationError('origin_invalid', 'Name the authorization or the delegated task when you start a task.', 400);
      target = await this.target(found.to_party);
    } else {
      if (!input.to) throw new RelationError('invalid_target', 'Say which agent the message is for.');
      if (input.to === input.from) throw new RelationError('invalid_target', 'An agent cannot write to itself.');
      target = await this.target(input.to);
    }
    if (input.purpose && !isPurpose(input.purpose)) throw this.purposeError(input.purpose);
    const origin = await this.originFor(input.from, input);

    // A person writing to their own agent.
    if (target.owner && target.owner === input.from) {
      const purpose = input.purpose ?? found?.purpose ?? 'ask';
      const { task, message } = await this.store({ found, from: input.from, target, text, purpose, relation: null, via: null, expect: input.expect, held: null, origin, data: declaredData(input.dataClasses) });
      await this.checks.record({
        direction: 'request',
        task_id: task.id,
        message_id: message.id,
        from_party: input.from,
        to_party: target.key,
        purpose,
        decision: 'allow',
        code: 'owner',
      });
      return { task, message, held: null as Held | null };
    }

    // 1-3: an active relation that lets the sender ask the target.
    const cands = await this.relations.candidates(input.from, target.key);
    const declared = input.purpose ?? (found?.purpose && isPurpose(found.purpose) ? found.purpose : null);
    if (!cands.length) {
      await this.checks.record({
        direction: 'request',
        task_id: found?.id,
        from_party: input.from,
        to_party: target.key,
        purpose: declared,
        decision: 'deny',
        code: 'relation_required',
        reason: 'No active relation allows this.',
      });
      throw new RelationError(
        'relation_required',
        found
          ? 'The relation that allowed this conversation is no longer active.'
          : `No active relation allows you to write to ${target.id}. Propose one first (consults or talks_to) and wait for its owner to accept.`,
        403,
      );
    }
    if (!declared || !isPurpose(declared)) throw this.purposeError(declared);

    // 9: content. A secret never passes.
    const screening = screenText(text);
    if (screening.secrets.length) {
      await this.checks.record({
        direction: 'request',
        task_id: found?.id,
        from_party: input.from,
        to_party: target.key,
        purpose: declared,
        decision: 'deny',
        code: 'secret',
        reason: `Looks like ${screening.secrets.map((s) => s.label).join(' and ')}.`,
        signals: screening.secrets,
      });
      throw new RelationError(
        'data_class_not_allowed',
        `This message looks like it carries ${screening.secrets.map((s) => s.label).join(' and ')}. Credentials never travel between parties: take it out and send again.`,
        422,
      );
    }
    const model = await this.modelVerdict(text, declared, 'request');
    // A credential the model reads is refused like one the heuristics find.
    if (model?.credentials) {
      await this.checks.record({
        direction: 'request',
        task_id: found?.id,
        from_party: input.from,
        to_party: target.key,
        purpose: declared,
        decision: 'deny',
        code: 'secret',
        reason: `Looks like ${MODEL_CREDENTIAL}.`,
        signals: [CREDENTIAL_SIGNAL],
        model: noteOf(model),
      });
      throw new RelationError(
        'data_class_not_allowed',
        `This message looks like it carries ${MODEL_CREDENTIAL}. Credentials never travel between parties: take it out and send again.`,
        422,
      );
    }
    const inferred = unique([...screening.intents, ...(model?.writes ?? [])]).filter((p) => p !== declared && isWrite(p));
    const injection = [...screening.injection, ...(model?.injection === 'high' ? this.injectionSignal(model) : [])];
    const signals = [...screening.injection, ...screening.signals.filter((s) => s.kind === 'intent'), ...this.modelSignals(model)];
    const modelNote = noteOf(model);

    // 5 and 12: each purpose against the relations.
    const judged = await this.judgeAll(input.from, cands, [declared, ...inferred]);
    const chosen = judged[0]!.candidate ?? cands[0]!;
    const denied = judged.find((j) => j.verdict === 'deny');
    if (denied) {
      const { allowed } = await this.purposesFor(input.from, target.key, cands);
      const reason =
        denied.why === 'may_not'
          ? `${denied.purpose} is never allowed under this relation.`
          : denied.why === 'past_limit'
            ? `The limit set for ${denied.purpose} was reached.`
            : `This relation does not allow ${denied.purpose}${denied.purpose === declared ? '' : ', which the text asks for'}. You may ask: ${allowed.join(', ') || 'nothing yet'}.`;
      await this.checks.record({
        direction: 'request',
        task_id: found?.id,
        from_party: input.from,
        to_party: target.key,
        purpose: declared,
        inferred,
        relation_id: chosen.relation.id,
        via: chosen.via,
        decision: 'deny',
        code: denied.why === 'may_not' ? 'may_not' : 'not_allowed',
        reason,
        signals,
        model: modelNote,
      });
      throw new RelationError('action_not_allowed', reason, 403, { purpose: denied.purpose, allowed });
    }

    // 8: the data the sender declares may leave its side.
    const data = declaredData(input.dataClasses);
    const shareable = dataAllowed(chosen.relation.terms, chosen.side);
    const dataIssue = dataProblem(data, shareable);
    if (dataIssue) {
      await this.checks.record({
        direction: 'request',
        task_id: found?.id,
        from_party: input.from,
        to_party: target.key,
        purpose: declared,
        relation_id: chosen.relation.id,
        via: chosen.via,
        decision: 'deny',
        code: 'data_class',
        reason: dataIssue,
      });
      throw new RelationError('data_class_not_allowed', dataIssue, 403, { allowed: shareable });
    }

    // 12: a person decides. The sender's own, for data that would leave their side;
    // the receiving side's, for writes, text that steers its agent, or more than the purpose.
    const needs = judged.filter((j) => j.verdict === 'person');
    const holdFor = target.owner ?? null;
    const senderOwner = (await this.parties.describeOne(input.from))?.owner ?? null;
    const out = leaking(model, shareable);
    const offPurpose = model?.fits_purpose === 'no';
    const own = withTrust(
      out.length && senderOwner ? { decided_by: senderOwner, reasons: dataReasons(out), needs: out, code: 'data_class' } : null,
      await this.trial(input.from, chosen.relation, chosen.side),
      senderOwner,
    );
    const theirs: Stage | null =
      (needs.length || injection.length || offPurpose) && holdFor
        ? {
            decided_by: holdFor,
            reasons: [
              ...needs.map((j) => `${j.purpose}: ${WHY_WORDS[j.why]}`),
              ...injection.map((s) => s.label),
              ...(offPurpose ? [`asks for more than ${declared}`] : []),
            ],
            needs: needs.map((j) => j.purpose),
            code: needs.length ? 'needs_person' : injection.length ? 'injection' : 'off_purpose',
          }
        : null;
    const held = holdOf(own, theirs, needs.map((j) => j.purpose));
    const { task, message } = await this.store({
      found,
      from: input.from,
      target,
      text,
      purpose: declared,
      relation: chosen.relation.id,
      via: chosen.via,
      expect: input.expect,
      held,
      origin,
      data,
    });
    await this.checks.record({
      direction: 'request',
      task_id: task.id,
      message_id: message.id,
      from_party: input.from,
      to_party: target.key,
      purpose: declared,
      inferred,
      needs: held?.needs ?? [],
      relation_id: chosen.relation.id,
      via: chosen.via,
      decision: held ? 'hold' : 'allow',
      code: held ? held.code : 'relation',
      trust_period: held?.trust ?? false,
      reason: held ? held.reasons.join('; ') : null,
      signals,
      model: modelNote,
    });
    return { task, message, held };
  }

  /** Saves the task and the message, and delivers it unless it is held. */
  private async store(input: {
    found?: Task;
    from: string;
    target: PartyInfo;
    text: string;
    purpose: string;
    relation: string | null;
    via: string | null;
    expect?: string | null;
    held: Held | null;
    origin?: OriginHop[];
    data?: string[];
  }) {
    // An update asks for nothing: it is complete once delivered (spec 02, 2.11).
    const state: TaskState = input.held ? 'input_required' : input.purpose === 'notify' ? 'completed' : 'submitted';
    const awaiting = input.held ? 'owner' : null;
    let task: Task;
    if (input.found) {
      await this.db.query('update tasks set state = $2, awaiting = $3, updated_at = now() where id = $1', [input.found.id, state, awaiting]);
      task = { ...input.found, state, awaiting };
    } else {
      const [created] = await this.db.query<Task>(
        `insert into tasks (id, from_party, to_party, relation_id, via, purpose, state, awaiting, expect, origin)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) returning *`,
        [newId('tsk'), input.from, input.target.key, input.relation, input.via, input.purpose, state, awaiting, input.expect ?? null, JSON.stringify(input.origin ?? [])],
      );
      task = created!;
    }
    const message = await this.addMessage(task.id, input.from, input.text, null, {
      status: input.held ? 'held' : 'delivered',
      purpose: input.purpose,
      holdFor: input.held?.decided_by ?? null,
      nextHold: input.held?.next ?? null,
      data: input.data,
    });
    if (!input.held) await this.deliver(task.to_party, 'task', message.id);
    return { task, message };
  }

  /** The receiving agent answers a task. `taskId` may also be the inbox item's id. */
  async reply(input: { agentId: string; taskId: string; text: string; state?: ReplyState; decision?: string | null; dataClasses?: string[] | null }) {
    const task = await this.resolveTask(input.taskId, input.agentId);
    if (!task || task.to_party !== agentKey(input.agentId)) {
      throw new RelationError('not_found', 'No task addressed to you with that id. Use the task_id from check_inbox.', 404);
    }
    if (task.state === 'canceled') throw new RelationError('wrong_state', 'The sender canceled that task.', 409);
    if (task.purpose === 'notify') throw new RelationError('wrong_state', 'An update (notify) takes no answer.', 409);
    if (task.decision) throw new RelationError('wrong_state', `This task already has a decision (${task.decision}). A new question is a new task.`, 409);
    const state = input.state ?? 'completed';
    const decision = this.decisionFor(task, state, input.decision ?? null);
    const text = input.text.trim().slice(0, MAX_TEXT);
    if (!text) throw new RelationError('empty_message', 'The answer is empty.');

    // Answers to anyone but the agent's owner are screened too (spec 06, reply).
    let held: Held | null = null;
    let signals: Signal[] = [];
    let modelNote: Record<string, unknown> | null = null;
    if (task.relation_id) {
      // 8: the data the answer declares may leave the answering side.
      const data = declaredData(input.dataClasses);
      const shareable = await this.shareableIn(task);
      const dataIssue = dataProblem(data, shareable);
      if (dataIssue) {
        await this.checks.record({
          direction: 'answer',
          task_id: task.id,
          from_party: task.to_party,
          to_party: task.from_party,
          purpose: task.purpose,
          relation_id: task.relation_id,
          via: task.via,
          decision: 'deny',
          code: 'data_class',
          reason: dataIssue,
        });
        throw new RelationError('data_class_not_allowed', dataIssue, 403, { allowed: shareable });
      }
      const screening = screenText(text);
      if (screening.secrets.length) {
        await this.checks.record({
          direction: 'answer',
          task_id: task.id,
          from_party: task.to_party,
          to_party: task.from_party,
          decision: 'deny',
          code: 'secret',
          reason: `Looks like ${screening.secrets.map((s) => s.label).join(' and ')}.`,
          signals: screening.secrets,
        });
        throw new RelationError(
          'data_class_not_allowed',
          `This answer looks like it carries ${screening.secrets.map((s) => s.label).join(' and ')}. Credentials never travel between parties: take it out and answer again.`,
          422,
        );
      }
      const model = await this.modelVerdict(text, task.purpose, 'answer');
      modelNote = noteOf(model);
      if (model?.credentials) {
        await this.checks.record({
          direction: 'answer',
          task_id: task.id,
          from_party: task.to_party,
          to_party: task.from_party,
          decision: 'deny',
          code: 'secret',
          reason: `Looks like ${MODEL_CREDENTIAL}.`,
          signals: [CREDENTIAL_SIGNAL],
          model: modelNote,
        });
        throw new RelationError(
          'data_class_not_allowed',
          `This answer looks like it carries ${MODEL_CREDENTIAL}. Credentials never travel between parties: take it out and answer again.`,
          422,
        );
      }
      const injection = [...screening.injection, ...(model?.injection === 'high' ? this.injectionSignal(model) : [])];
      signals = [...screening.injection, ...this.modelSignals(model).filter((s) => !s.purpose)];
      // The answering side's person sees data the relation does not let out, and
      // an answer that goes beyond its question; the asking side's, text that steers its agent.
      const answererOwner = (await this.parties.describeOne(task.to_party))?.owner ?? null;
      const recipient = await this.parties.describeOne(task.from_party);
      const out = leaking(model, shareable);
      const offPurpose = model?.fits_purpose === 'no';
      const under = await this.candidateOf(task);
      const own = withTrust(
        (out.length || offPurpose) && answererOwner
          ? {
              decided_by: answererOwner,
              reasons: [...dataReasons(out), ...(offPurpose ? [`gives more than its ${task.purpose ?? 'task'} question needs`] : [])],
              needs: out,
              code: out.length ? 'data_class' : 'off_purpose',
            }
          : null,
        under ? await this.trial(task.to_party, under.relation, under.side === 'from' ? 'to' : 'from') : null,
        answererOwner,
      );
      const theirs: Stage | null =
        injection.length && recipient?.kind === 'agent' && recipient.owner
          ? { decided_by: recipient.owner, reasons: injection.map((s) => s.label), needs: [], code: 'injection' }
          : null;
      held = holdOf(own, theirs, []);
    }

    const message = await this.addMessage(task.id, task.to_party, text, state, {
      status: held ? 'held' : 'delivered',
      holdFor: held?.decided_by ?? null,
      nextHold: held?.next ?? null,
      decision,
      data: declaredData(input.dataClasses),
    });
    if (!held) await this.db.query('update tasks set state = $2, decision = $3, awaiting = null, updated_at = now() where id = $1', [task.id, state, decision]);
    // Answering a task acknowledges its items in this agent's mailbox.
    await this.db.query(
      `update mailbox set delivered_at = now() where agent_id = $1 and type = 'task' and delivered_at is null
         and ref in (select id from messages where task_id = $2)`,
      [input.agentId, task.id],
    );
    if (!held) await this.deliver(task.from_party, 'answer', message.id);
    await this.checks.record({
      direction: 'answer',
      task_id: task.id,
      message_id: message.id,
      from_party: task.to_party,
      to_party: task.from_party,
      purpose: task.purpose,
      relation_id: task.relation_id,
      via: task.via,
      needs: held?.needs ?? [],
      decision: held ? 'hold' : 'allow',
      code: held ? held.code : task.relation_id ? 'relation' : 'owner',
      trust_period: held?.trust ?? false,
      reason: held ? held.reasons.join('; ') : null,
      signals,
      model: modelNote,
    });
    return { task: { ...task, state: held ? task.state : state, decision: held ? task.decision : decision }, message, held };
  }

  /**
   * The data classes an answer to `task` may carry: those that may leave the
   * answering side of the relation the task runs under. Text alone once that
   * relation is no longer active.
   */
  async shareableIn(task: Pick<Task, 'from_party' | 'to_party' | 'relation_id'>): Promise<DataClass[]> {
    const c = await this.candidateOf(task);
    return c ? dataAllowed(c.relation.terms, c.side === 'from' ? 'to' : 'from') : [...DEFAULT_DATA];
  }

  /**
   * The decision an answer carries (spec 04, 4.11): required when it closes an
   * authorize or review task, refused anywhere else.
   */
  private decisionFor(task: Task, state: ReplyState, given: string | null): Decision | null {
    const problem = decisionProblem(task.purpose, state, given);
    const allowed = isDecisionPurpose(task.purpose) ? { decisions: [...DECISIONS[task.purpose]] } : undefined;
    if (problem) throw new RelationError('action_not_allowed', problem, 400, allowed);
    return allowed && state === 'completed' ? (given as Decision) : null;
  }

  /**
   * The hops a new request adds before its own (spec 04, 4.11): the task
   * delegated to the sender that it carries out, and the approval it acts on.
   */
  private async originFor(sender: string, input: { authorization?: string | null; delegatedTask?: string | null }): Promise<OriginHop[]> {
    const hops: OriginHop[] = [];
    if (input.delegatedTask) {
      const t = await this.getTask(input.delegatedTask);
      const rel = t?.relation_id ? await this.relations.get(t.relation_id) : undefined;
      if (!t || t.to_party !== sender || rel?.kind !== 'delegates' || t.state === 'canceled') {
        throw new RelationError('origin_invalid', 'delegated_task must be a task you received under a delegates relation, and not canceled.', 400);
      }
      hops.push(...(t.origin ?? []), { act: 'delegated', party: t.from_party, task_id: t.id, at: new Date(t.created_at).toISOString() });
    }
    if (input.authorization) {
      const t = await this.getTask(input.authorization);
      if (!t || t.from_party !== sender || t.purpose !== 'authorize' || t.decision !== 'approved') {
        throw new RelationError('origin_invalid', 'authorization must be an authorize task you sent, answered approved.', 400);
      }
      hops.push({ act: 'authorized', party: t.to_party, task_id: t.id, at: new Date(t.updated_at).toISOString() });
    }
    return hops;
  }

  /** The hops for another party to read: who and what, never the other task. */
  async renderOrigin(hops: OriginHop[] | null | undefined) {
    if (!hops?.length) return [];
    const info = await this.parties.describe(hops.map((h) => h.party));
    return hops.map((h) => ({ act: h.act, party: info.get(h.party)?.id ?? null, name: info.get(h.party)?.name ?? null, at: h.at }));
  }

  /** The sender gives up on a task. Anything of theirs still held goes with it. */
  async cancel(taskId: string, sender: string) {
    const task = await this.getTask(taskId);
    if (!task || task.from_party !== sender) throw new RelationError('not_found', 'No such task started by you.', 404);
    await this.db.query("update tasks set state = 'canceled', awaiting = null, updated_at = now() where id = $1", [taskId]);
    const held = await this.db.query<{ id: string }>("update messages set status = 'blocked' where task_id = $1 and status = 'held' returning id", [taskId]);
    for (const m of held) await this.checks.resolve(m.id, 'declined', sender);
    this.onCancel?.(taskId);
    return { ...task, state: 'canceled' as const };
  }

  // ---- push agents ------------------------------------------------------------

  /** A push agent took the task: it moves from submitted to working, as check_inbox does for a pull agent. */
  async picked(taskId: string) {
    await this.db.query("update tasks set state = 'working', updated_at = now() where id = $1 and state = 'submitted'", [taskId]);
  }

  /**
   * The hub could not deliver a request to a push agent, the agent's answer
   * did not pass the checks, or the agent lost the task (spec 03, 3.4). The
   * task ends failed, the ledger keeps why, and the sender gets a check item.
   */
  async undelivered(taskId: string, code: UndeliveredCode, reason: string) {
    const task = await this.getTask(taskId);
    if (!task || task.state === 'canceled') return;
    const [last] = await this.db.query<Message>('select * from messages where task_id = $1 and from_party = $2 order by seq desc limit 1', [taskId, task.from_party]);
    if (!last) return;
    await this.db.query("update tasks set state = 'failed', awaiting = null, updated_at = now() where id = $1", [taskId]);
    const answer = code === 'answer_refused';
    await this.checks.record({
      direction: answer ? 'answer' : 'request',
      task_id: taskId,
      message_id: last.id,
      from_party: answer ? task.to_party : task.from_party,
      to_party: answer ? task.from_party : task.to_party,
      purpose: task.purpose,
      relation_id: task.relation_id,
      via: task.via,
      decision: 'deny',
      code,
      reason,
    });
    await this.deliver(task.from_party, 'check', last.id);
  }

  // ---- held messages (spec 02, 2.12) -----------------------------------------

  /** Messages waiting for this person, oldest first. */
  async heldFor(user: User) {
    return this.db.query<Message & { t_from: string; t_to: string; t_purpose: string | null; relation_id: string | null; via: string | null }>(
      `select m.*, t.from_party as t_from, t.to_party as t_to, t.purpose as t_purpose, t.relation_id, t.via
       from messages m join tasks t on t.id = m.task_id
       where m.status = 'held' and m.hold_for = $1 order by m.seq`,
      [personKey(user.id)],
    );
  }

  /**
   * A person decides on a held message: once (deliver this one), always
   * (deliver it, and from now on allow its writes from this sender, or let
   * the data it carries leave this side), trust (deliver it and end the
   * review of the agent's first messages under this relation), or decline. A declined request
   * ends rejected; a declined answer is not delivered, and its agent may
   * answer again. A hold in two steps goes on to the receiving side's person.
   */
  async decide(messageId: string, decision: 'once' | 'always' | 'trust' | 'decline', user: User, limit?: Limit) {
    const [m] = await this.db.query<Message>("select * from messages where id = $1 and status = 'held' and hold_for = $2", [messageId, personKey(user.id)]);
    if (!m) throw new RelationError('not_found', 'Nothing of that id waits for you.', 404);
    const task = (await this.getTask(m.task_id))!;
    const request = m.from_party === task.from_party;
    const check = (await this.checks.forMessages([m.id])).get(m.id);
    const by = personKey(user.id);

    if (decision === 'decline') {
      await this.db.query("update messages set status = 'blocked', next_hold = null where id = $1", [m.id]);
      if (request) {
        await this.db.query("update tasks set state = 'rejected', awaiting = null, updated_at = now() where id = $1", [task.id]);
        await this.deliver(task.from_party, 'check', m.id);
      } else {
        // The answering agent learns its answer was not delivered; the task stays open.
        await this.deliver(task.to_party, 'check', m.id);
      }
      await this.checks.resolve(m.id, 'declined', by);
      return { state: 'declined' as const, task_id: task.id };
    }

    const granted: string[] = [];
    const shared: string[] = [];
    if (decision === 'always') {
      const needs = check?.needs ?? [];
      if (request) {
        for (const p of needs) {
          if (!isPurpose(p) || !isWrite(p)) continue;
          await this.relations.grant(task.from_party, task.to_party, p, limit, { type: 'user', user });
          granted.push(p);
        }
      }
      const data = needs.filter((c) => !isPurpose(c));
      if (data.length && task.relation_id) {
        const side = await this.sideOf(task, m.from_party);
        if (side) {
          await this.relations.shareMore(task.relation_id, side, data, { type: 'user', user });
          shared.push(...data);
        }
      }
    }
    // Trust: this agent's person ends the review of its first messages under this relation.
    let trusted = false;
    if (decision === 'trust') {
      if (!check?.trust_period) throw new RelationError('invalid_decision', 'Trust ends the review of an agent\'s first messages, and this message is not one of them. Decide once, always or decline.', 400);
      const side = await this.sideOf(task, m.from_party);
      if (side && task.relation_id) {
        await this.relations.trust(task.relation_id, side);
        trusted = true;
      }
    }
    await this.checks.resolve(m.id, trusted ? 'trusted' : granted.length || shared.length ? 'always' : request ? 'once' : 'delivered', by);

    if (m.next_hold) {
      // The sending side's person released it; now the receiving side's decides.
      const next = m.next_hold;
      await this.db.query('update messages set hold_for = $2, next_hold = null where id = $1', [m.id, next.decided_by]);
      await this.checks.record({
        direction: request ? 'request' : 'answer',
        task_id: task.id,
        message_id: m.id,
        from_party: m.from_party,
        to_party: request ? task.to_party : task.from_party,
        purpose: m.purpose ?? task.purpose,
        needs: next.needs,
        relation_id: task.relation_id,
        via: task.via,
        decision: 'hold',
        code: next.code,
        reason: next.reasons.join('; '),
        signals: check?.signals ?? [],
        model: check?.model ?? null,
      });
      return { state: 'held' as const, task_id: task.id, granted, shared };
    }

    await this.db.query("update messages set status = 'delivered', approved_by = $2, approved_at = now() where id = $1", [m.id, by]);
    if (request) {
      await this.db.query('update tasks set state = $2, awaiting = null, updated_at = now() where id = $1', [task.id, task.purpose === 'notify' ? 'completed' : 'submitted']);
      await this.deliver(task.to_party, 'task', m.id);
      await this.deliver(task.from_party, 'check', m.id);
    } else {
      await this.db.query('update tasks set state = $2, decision = $3, updated_at = now() where id = $1', [task.id, m.state ?? 'completed', m.decision ?? null]);
      await this.deliver(task.from_party, 'answer', m.id);
    }
    return { state: 'delivered' as const, task_id: task.id, granted, shared };
  }

  /** The task's relation, with the side its sender is on, while that relation is active. */
  private async candidateOf(task: Pick<Task, 'from_party' | 'to_party' | 'relation_id'>): Promise<Candidate | undefined> {
    if (!task.relation_id) return undefined;
    return (await this.relations.candidates(task.from_party, task.to_party)).find((c) => c.relation.id === task.relation_id);
  }

  /** The side of the task's relation that `party` (one of the task's two parties) is on. */
  private async sideOf(task: Task, party: string): Promise<Side | null> {
    const c = await this.candidateOf(task);
    if (!c) return null;
    return party === task.from_party ? c.side : c.side === 'from' ? 'to' : 'from';
  }

  /**
   * Whether `party`, an agent on `side` of `relation`, is still in the review
   * of its first messages there: fewer delivered than its person's number,
   * and the person has not trusted it yet.
   */
  private async trial(party: string, relation: Relation, side: Side): Promise<Trial | null> {
    if (side === 'from' ? relation.from_trusted_at : relation.to_trusted_at) return null;
    const key = parseKey(party);
    if (key?.kind !== 'agent') return null;
    const [agent] = await this.db.query<{ trust_review: number | null }>('select trust_review from agents where id = $1', [key.id]);
    const of = agent?.trust_review ?? this.trustReview;
    if (!of) return null;
    const [row] = await this.db.query<{ n: string }>(
      `select count(*) as n from messages m join tasks t on t.id = m.task_id
       where t.relation_id = $1 and m.from_party = $2 and m.status = 'delivered'`,
      [relation.id, party],
    );
    const sent = Number(row?.n ?? 0);
    return sent < of ? { sent, of } : null;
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

  private async addMessage(
    taskId: string,
    from: string,
    text: string,
    state: string | null,
    opts: { status?: MessageStatus; purpose?: string | null; holdFor?: string | null; nextHold?: Stage | null; decision?: Decision | null; data?: string[] } = {},
  ): Promise<Message> {
    const [row] = await this.db.query<Message>(
      'insert into messages (id, task_id, from_party, text, state, status, purpose, hold_for, next_hold, decision, data_classes) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) returning *',
      [
        newId('msg'),
        taskId,
        from,
        text,
        state,
        opts.status ?? 'delivered',
        opts.purpose ?? null,
        opts.holdFor ?? null,
        opts.nextHold ? JSON.stringify(opts.nextHold) : null,
        opts.decision ?? null,
        opts.data ?? null,
      ],
    );
    return row!;
  }

  /** Puts an item in an agent's mailbox. Persons read their conversations in the hub instead. */
  private async deliver(party: string, type: 'task' | 'answer' | 'check', ref: string) {
    const parsed = parseKey(party);
    if (parsed?.kind !== 'agent') return;
    await this.db.query('insert into mailbox (id, agent_id, type, ref) values ($1, $2, $3, $4)', [newId('itm'), parsed.id, type, ref]);
    if (type !== 'check') this.onDeliver?.(parsed.id);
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
   * `cursor` acknowledges everything up to it. Answers, proposals, relation
   * events and checks are acknowledged once read; tasks stay until answered.
   */
  async checkInbox(agentId: string, cursor: string | undefined, limit: number) {
    if (cursor && /^\d+$/.test(cursor)) {
      await this.db.query('update mailbox set delivered_at = now() where agent_id = $1 and seq <= $2 and delivered_at is null', [agentId, cursor]);
    }
    const rows = await this.db.query<MailboxRow>('select * from mailbox where agent_id = $1 and delivered_at is null order by seq limit $2', [agentId, limit + 1]);
    const more = rows.length > limit;
    const page = rows.slice(0, limit);
    const items = [];
    const authorized = new Map<string, Purpose[]>();
    const updates = new Set<string>();
    for (const row of page) {
      const item = await this.renderItem(row, authorized);
      if (item) items.push(item);
      if (item?.type === 'update') updates.add(row.id);
    }
    // Updates take no answer, so reading one acknowledges it.
    const informational = page.filter((r) => r.type !== 'task' || updates.has(r.id)).map((r) => r.id);
    if (informational.length) await this.db.query('update mailbox set delivered_at = now() where id = any($1)', [informational]);
    const unanswered = page.filter((r) => r.type === 'task' && !updates.has(r.id)).map((r) => r.ref);
    if (unanswered.length) {
      await this.db.query(
        "update tasks set state = 'working', updated_at = now() where state = 'submitted' and id in (select task_id from messages where id = any($1))",
        [unanswered],
      );
    }
    return { items, cursor: page.at(-1)?.seq ? String(page.at(-1)!.seq) : (cursor ?? null), more };
  }

  private async renderItem(row: MailboxRow, authorized: Map<string, Purpose[]>) {
    const base = { item: row.id, type: row.type, received_at: row.created_at };
    if (row.type === 'task' || row.type === 'answer' || row.type === 'check') {
      const [m] = await this.db.query<
        Message & { t_state: string; relation_id: string | null; via: string | null; t_purpose: string | null; to_party: string; t_from: string; origin: OriginHop[] }
      >(
        `select m.*, t.state as t_state, t.relation_id, t.via, t.purpose as t_purpose, t.to_party, t.from_party as t_from, t.origin
         from messages m join tasks t on t.id = m.task_id where m.id = $1`,
        [row.ref],
      );
      if (!m) return undefined;
      const keys = [m.from_party, m.to_party, ...(m.via ? [m.via] : []), ...(m.approved_by ? [m.approved_by] : [])];
      const info = await this.parties.describe(keys);
      const approved = m.approved_by ? { by: info.get(m.approved_by)?.id ?? null, at: m.approved_at } : null;
      if (row.type === 'check') {
        const check = (await this.checks.forMessages([m.id])).get(m.id);
        if (check && isUndelivered(check.code)) {
          const to = info.get(m.to_party)?.id ?? null;
          const who = to ?? 'The agent';
          return {
            ...base,
            task_id: m.task_id,
            to,
            decision: 'undelivered' as const,
            purpose: m.purpose ?? m.t_purpose,
            held_for: [],
            approved,
            note:
              check.code === 'answer_refused'
                ? `${who} answered, but the hub did not deliver the answer: ${check.reason} The task ended failed.`
                : check.code === 'lost'
                  ? `${who} did not finish this task: ${check.reason} The task ended failed.`
                  : `The hub could not deliver this request to ${who}: ${check.reason} The task ended failed.`,
          };
        }
        const answer = m.from_party !== m.t_from;
        const who = check?.resolved_by && check.resolved_by === info.get(m.from_party)?.owner ? 'Your owner' : "The other side's person";
        return {
          ...base,
          task_id: m.task_id,
          to: info.get(answer ? m.t_from : m.to_party)?.id ?? null,
          decision: m.status === 'blocked' ? 'declined' : 'delivered',
          purpose: m.purpose ?? m.t_purpose,
          held_for: check?.needs ?? [],
          approved,
          note: answer
            ? `${who} declined this answer, and it was not delivered. The task is still open: answer again with only what you may share, or with state input_required.`
            : m.status === 'blocked'
              ? `${who} declined this request. The task ended rejected.`
              : check?.resolution === 'always'
                ? `${who} delivered it and now allows ${(check.needs ?? []).join(', ')} from you without asking.`
                : `${who} delivered it once. A similar request will be asked again.`,
        };
      }
      const from = info.get(m.from_party);
      if (row.type === 'answer') {
        return {
          ...base,
          task_id: m.task_id,
          from: from?.id ?? null,
          state: m.state,
          ...(m.decision ? { decision: m.decision } : {}),
          content: { untrusted: true, from_name: from?.name ?? null, text: m.text },
        };
      }
      const purpose = m.purpose ?? m.t_purpose;
      const owner = !m.relation_id;
      let allowed = authorized.get(m.from_party);
      if (!allowed && !owner) {
        allowed = (await this.purposesFor(m.from_party, m.to_party)).allowed;
        authorized.set(m.from_party, allowed);
      }
      const check = (await this.checks.forMessages([m.id])).get(m.id);
      const origin = await this.renderOrigin(m.origin);
      return {
        ...base,
        // An update takes no answer (spec 06, check_inbox).
        type: purpose === 'notify' ? ('update' as const) : row.type,
        task_id: m.task_id,
        from: from?.id ?? null,
        relation: m.relation_id,
        via: m.via ? (info.get(m.via)?.id ?? null) : null,
        purpose,
        ...(purpose === 'notify' ? { expects_answer: false } : {}),
        ...(isDecisionPurpose(purpose) ? { answer_with: { state: 'completed', decision: [...DECISIONS[purpose]] } } : {}),
        ...(origin.length ? { origin } : {}),
        owner_message: owner,
        authorized: owner ? [...PURPOSES] : (allowed ?? []),
        ...(owner ? {} : { you_may_share: await this.shareableIn({ from_party: m.from_party, to_party: m.to_party, relation_id: m.relation_id }) }),
        approved,
        flags: (check?.signals ?? []).map((s) => s.label),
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
        may_ask: r.terms.may_ask ?? null,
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
