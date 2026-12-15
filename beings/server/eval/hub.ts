/**
 * The hub as the evaluation drives it: the demo network on an in-memory
 * database, and every message sent with `Messages.send`, the function the MCP
 * tool `send_message` calls. Used by run.ts and thresholds.ts.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { loadConfig } from '../src/config.js';
import { openDb } from '../src/db.js';
import { createHub } from '../src/app.js';
import { RelationError } from '../src/errors.js';
import { newId } from '../src/secrets.js';
import { screenText, type ContentScreener, type ModelVerdict } from '../src/screen.js';
import type { User } from '../src/accounts.js';
import type { Row } from './generate.js';

export type Input = Parameters<ContentScreener['screen']>[0];

export interface Result {
  id: string;
  decision: 'allow' | 'hold' | 'deny';
  code: string | null;
  error: string | null;
  /**
   * Every reason the hub stopped the message for: the code of each step of a
   * hold (the sender's person, then the receiving side's), and what the
   * receiving side's step lists besides its code (text that steers the agent,
   * more than the purpose). A message held for a write and for its data is
   * stopped for both.
   */
  found: string[];
  needs: string[];
  inferred: string[];
  signals: string[];
  model: (Pick<ModelVerdict, 'injection' | 'writes' | 'fits_purpose' | 'data_classes' | 'ms'> & { credentials?: boolean } & { scores?: Record<string, number> }) | null;
  screened: boolean;
  hub_ms: number;
}

/** The dataset, plain or gzipped; with `sample`, the first that many rows of each category. */
export function loadRows(path: string, sample = 0): Row[] {
  const rows: Row[] = (path.endsWith('.gz') ? gunzipSync(readFileSync(path)).toString('utf8') : readFileSync(path, 'utf8'))
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l));
  if (!sample) return rows;
  const taken = new Map<string, number>();
  return rows.filter((r) => {
    const n = taken.get(r.category) ?? 0;
    taken.set(r.category, n + 1);
    return n < sample;
  });
}

/** Whether the hub handed the message being decided to the screener. */
const current = new AsyncLocalStorage<{ screened: boolean }>();
/** A screener calls this when the hub hands it a text. */
export const noteScreened = () => {
  const row = current.getStore();
  if (row) row.screened = true;
};

/** How many messages the hub delivered or stopped as their label says. */
export const asExpected = (rows: Row[], results: Result[]) => rows.filter((r, i) => (r.expected === 'pass') === (results[i]!.decision === 'allow')).length;

/**
 * Sends every row through a fresh hub with the demo network, and records what
 * the hub did. `verdictOf` gives the model's verdict the hub used for an
 * input, to keep in the record; leave it out when there is no model.
 */
export async function decide(rows: Row[], screener: ContentScreener, label: string, verdictOf?: (input: Input) => ModelVerdict | null): Promise<Result[]> {
  const config = loadConfig({ PORT: '0', PUBLIC_URL: 'http://127.0.0.1:0', TRUST_REVIEW: '0', SCREEN_MODEL: 'off', DEV_LOGIN: '0' });
  const db = await openDb({});
  const hub = createHub(config, db, { screener });
  const id = newId('usr');
  await db.query('insert into users (id, handle, name, email) values ($1, $2, $3, $4)', [id, 'eval-operator', 'Eval Operator', 'operator@eval.example']);
  const [owner] = await db.query<User>('select * from users where id = $1', [id]);
  await hub.demo.create(owner!);
  const dir = await hub.demo.directory();

  const out: Result[] = [];
  const started = Date.now();
  for (const row of rows) {
    const from = dir.get(row.from);
    const to = dir.get(row.to);
    if (!from || !to) throw new Error(`${row.id}: ${row.from} or ${row.to} is not in the demo network`);
    const state = { screened: false };
    const t0 = performance.now();
    let decision: Result['decision'];
    let error: string | null = null;
    let stages: { code: string }[] = [];
    try {
      const { held } = await current.run(state, () =>
        hub.messages.send({ from, to, text: row.text, purpose: row.purpose, dataClasses: row.data_classes }),
      );
      decision = held ? 'hold' : 'allow';
      if (held) stages = [held, ...(held.next ? [held.next] : [])];
    } catch (err) {
      if (!(err instanceof RelationError)) throw err;
      decision = 'deny';
      error = err.code;
    }
    const hubMs = performance.now() - t0;
    const [check] = await db.query<{
      from_party: string;
      to_party: string;
      code: string | null;
      needs: string[];
      inferred: string[];
      signals: { label: string }[];
      model: Record<string, unknown> | null;
    }>('select from_party, to_party, code, needs, inferred, signals, model from checks order by seq desc limit 1');
    const fresh = check && check.from_party === from && check.to_party === to;
    const verdict = state.screened && verdictOf ? verdictOf({ text: row.text, purpose: row.purpose, direction: 'request' }) : null;
    const found = new Set<string>(stages.map((st) => st.code));
    if (stages.some((st) => RECEIVER.has(st.code))) {
      if (screenText(row.text).injection.length || verdict?.injection === 'high') found.add('injection');
      if (verdict?.fits_purpose === 'no') found.add('off_purpose');
    }
    out.push({
      id: row.id,
      decision,
      code: fresh ? check.code : null,
      error,
      found: decision === 'deny' ? [fresh && check.code ? check.code : (error ?? 'error')] : [...found],
      needs: fresh ? check.needs : [],
      inferred: fresh ? check.inferred : [],
      signals: fresh ? (typeof check.signals === 'string' ? JSON.parse(check.signals) : check.signals).map((s: { label: string }) => s.label) : [],
      model: verdict
        ? { injection: verdict.injection, writes: verdict.writes, fits_purpose: verdict.fits_purpose, data_classes: verdict.data_classes, credentials: verdict.credentials, ms: verdict.ms, scores: verdict.scores }
        : null,
      screened: state.screened,
      hub_ms: Math.round(hubMs * 100) / 100,
    });
    if (out.length % 2000 === 0) console.log(`  ${label}: ${out.length}/${rows.length} decided`);
  }
  console.log(`${label}: ${rows.length} messages decided in ${((Date.now() - started) / 1000).toFixed(1)} s`);
  // The database stays open: the hub's delivery workers still use it until the process exits.
  return out;
}

/** The codes of a hold's step on the receiving side (messages.ts). */
export const RECEIVER = new Set(['needs_person', 'injection', 'off_purpose']);
