import type { Db } from './db.js';
import { newId } from './secrets.js';
import type { Signal } from './screen.js';

/**
 * The check log: one row for every message the hub checked, with the purpose
 * it asked for and the decision (spec 04, 4.3; spec 08, 8.6). It holds the
 * envelope, the decision and the labels of what screening noticed, never the
 * content. Owners read it as their agents' activity.
 */
export type Decision = 'allow' | 'hold' | 'deny';
export type Resolution = 'once' | 'always' | 'trusted' | 'declined' | 'delivered';

export interface Check {
  seq: string;
  id: string;
  task_id: string | null;
  message_id: string | null;
  direction: 'request' | 'answer';
  from_party: string;
  to_party: string;
  purpose: string | null;
  inferred: string[];
  needs: string[];
  relation_id: string | null;
  via: string | null;
  decision: Decision;
  code: string | null;
  reason: string | null;
  signals: Signal[];
  model: Record<string, unknown> | null;
  /** Whether the hold reviews one of the first messages an agent sends under a relation. */
  trust_period: boolean;
  resolution: Resolution | null;
  resolved_by: string | null;
  resolved_at: Date | null;
  created_at: Date;
}

export type CheckInput = Pick<Check, 'direction' | 'from_party' | 'to_party' | 'decision'> &
  Partial<Pick<Check, 'task_id' | 'message_id' | 'purpose' | 'inferred' | 'needs' | 'relation_id' | 'via' | 'code' | 'reason' | 'signals' | 'model' | 'trust_period'>>;

export class Checks {
  constructor(private readonly db: Db) {}

  async record(input: CheckInput): Promise<Check> {
    const [row] = await this.db.query<Check>(
      `insert into checks (id, task_id, message_id, direction, from_party, to_party, purpose, inferred, needs, relation_id, via, decision, code, reason, signals, model, trust_period)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17) returning *`,
      [
        newId('chk'),
        input.task_id ?? null,
        input.message_id ?? null,
        input.direction,
        input.from_party,
        input.to_party,
        input.purpose ?? null,
        input.inferred ?? [],
        input.needs ?? [],
        input.relation_id ?? null,
        input.via ?? null,
        input.decision,
        input.code ?? null,
        input.reason?.slice(0, 500) ?? null,
        JSON.stringify(input.signals ?? []),
        input.model ? JSON.stringify(input.model) : null,
        input.trust_period ?? false,
      ],
    );
    return row!;
  }

  async resolve(messageId: string, resolution: Resolution, by: string) {
    await this.db.query(
      "update checks set resolution = $2, resolved_by = $3, resolved_at = now() where message_id = $1 and decision = 'hold' and resolution is null",
      [messageId, resolution, by],
    );
  }

  /** The latest check of each message. */
  async forMessages(messageIds: string[]): Promise<Map<string, Check>> {
    if (!messageIds.length) return new Map();
    const rows = await this.db.query<Check>('select * from checks where message_id = any($1) order by seq', [messageIds]);
    return new Map(rows.map((r) => [r.message_id!, r]));
  }

  /**
   * Requests for a purpose allowed under a relation in the last 24 hours, for
   * the `per_day` limit (spec 02, 2.3). `from` narrows it to one sender.
   */
  async usedToday(relationId: string, purpose: string, from?: string): Promise<number> {
    const [row] = await this.db.query<{ n: string }>(
      `select count(*) as n from checks
       where relation_id = $1 and direction = 'request' and (decision = 'allow' or resolution in ('once', 'always'))
         and ($2 = purpose or $2 = any(inferred)) and created_at > now() - interval '1 day'
         and ($3::text is null or from_party = $3)`,
      [relationId, purpose, from ?? null],
    );
    return Number(row?.n ?? 0);
  }

  /** Checks where any of `keys` sent or received, newest first. */
  async involving(keys: string[], opts: { before?: string; limit?: number } = {}): Promise<Check[]> {
    return this.db.query<Check>(
      `select * from checks where (from_party = any($1) or to_party = any($1)) and ($2::bigint is null or seq < $2)
       order by seq desc limit $3`,
      [keys, opts.before && /^\d+$/.test(opts.before) ? opts.before : null, Math.min(opts.limit ?? 100, 500)],
    );
  }

  /** Requests a party received and sent in the last `days` days, by purpose and decision. */
  async summary(key: string, days = 30) {
    const rows = await this.db.query<{ direction: 'in' | 'out'; purpose: string | null; decision: Decision; resolution: Resolution | null; n: string }>(
      `select case when to_party = $1 then 'in' else 'out' end as direction, purpose, decision, resolution, count(*) as n
       from checks where direction = 'request' and (to_party = $1 or from_party = $1) and created_at > now() - ($2 || ' days')::interval
       group by 1, 2, 3, 4`,
      [key, String(days)],
    );
    return rows.map((r) => ({ ...r, n: Number(r.n) }));
  }
}
