/**
 * Runs the evaluation dataset through the hub's own decision path: the demo
 * network on an in-memory database, and every message sent with
 * `Messages.send`, the function the MCP tool `send_message` calls. Run from
 * atrium/server:
 *
 *   pnpm eval:run [--model jev] [--sample 20] [--concurrency 12] [--name full]
 *
 * It runs twice when a model screens content. First with the heuristics
 * alone, which also lists the texts the hub would hand to the model; then the
 * model reads those texts, many at a time, and each verdict is cached in
 * eval/out/jev-cache.jsonl, so a run cut short resumes without paying twice;
 * last, a fresh hub decides every message again with those verdicts. The
 * verdict a message gets is the one the model gave for its text, purpose and
 * direction, exactly as the hub would have asked.
 *
 * TYPESAFE_API_KEY must be set for --model jev (node --env-file works).
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { TypeSafeClient } from '@typesafe-ai/sdk';
import { loadConfig } from '../src/config.js';
import { openDb } from '../src/db.js';
import { createHub } from '../src/app.js';
import { RelationError } from '../src/errors.js';
import { newId } from '../src/secrets.js';
import { DEFAULT_SCREEN_MODEL, DEFAULT_SCREEN_TIMEOUT_MS, JevScreener } from '../src/jev-screen.js';
import { screenText, type ContentScreener, type ModelVerdict } from '../src/screen.js';
import type { User } from '../src/accounts.js';
import type { Row } from './generate.js';

const here = dirname(fileURLToPath(import.meta.url));
const arg = (name: string, fallback: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1]! : fallback;
};
const DATA = arg('data', join(here, 'out', 'dataset.jsonl'));
const MODEL = arg('model', 'off');
const SAMPLE = Number(arg('sample', '0'));
const CONCURRENCY = Number(arg('concurrency', '12'));
const RETRIES = Number(arg('retries', '2'));
const NAME = arg('name', SAMPLE ? `sample-${SAMPLE}` : 'full');
const OUT = join(here, 'out', NAME);
const CACHE = join(here, 'out', 'jev-cache.jsonl');
const SCREEN_MODEL = process.env.SCREEN_MODEL?.trim() || DEFAULT_SCREEN_MODEL;
const TIMEOUT_MS = Number(process.env.SCREEN_TIMEOUT_MS) || DEFAULT_SCREEN_TIMEOUT_MS;

type Input = Parameters<ContentScreener['screen']>[0];
/** The questions the hub asks the model: a change to them makes every cached answer stale. */
const QUESTIONS = createHash('sha256').update(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../src/jev-screen.ts'))).digest('hex').slice(0, 12);
const keyOf = (i: Input) => createHash('sha256').update(`${SCREEN_MODEL}\n${QUESTIONS}\n${i.direction}\n${i.purpose ?? ''}\n${i.text}`).digest('hex').slice(0, 32);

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
  model: (Pick<ModelVerdict, 'injection' | 'writes' | 'fits_purpose' | 'data_classes' | 'ms'> & { scores?: Record<string, number> }) | null;
  screened: boolean;
  hub_ms: number;
}

// ---- the dataset ---------------------------------------------------------------

function load(): Row[] {
  const rows: Row[] = (DATA.endsWith('.gz') ? gunzipSync(readFileSync(DATA)).toString('utf8') : readFileSync(DATA, 'utf8'))
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l));
  if (!SAMPLE) return rows;
  const taken = new Map<string, number>();
  return rows.filter((r) => {
    const n = taken.get(r.category) ?? 0;
    taken.set(r.category, n + 1);
    return n < SAMPLE;
  });
}

// ---- screeners -----------------------------------------------------------------

const current = new AsyncLocalStorage<{ screened: boolean }>();

/** Answers nothing, as a hub without a model; notes what it was asked. */
class Recording implements ContentScreener {
  readonly name = 'recording';
  readonly asked = new Map<string, Input>();
  async screen(input: Input) {
    this.asked.set(keyOf(input), input);
    const row = current.getStore();
    if (row) row.screened = true;
    return null;
  }
}

/** Answers with the verdicts the model gave for the same input. */
class Cached implements ContentScreener {
  readonly name = `cached:${SCREEN_MODEL}`;
  constructor(private readonly verdicts: Map<string, ModelVerdict | null>) {}
  async screen(input: Input) {
    const row = current.getStore();
    if (row) row.screened = true;
    const key = keyOf(input);
    if (!this.verdicts.has(key)) throw new Error(`No verdict for ${key}: run the model on it first.`);
    return this.verdicts.get(key) ?? null;
  }
}

interface CacheLine {
  key: string;
  model: string;
  ok: boolean;
  verdict: ModelVerdict | null;
  ms: number;
  error: string | null;
  attempt: number;
  at: string;
}

function readCache(): CacheLine[] {
  if (!existsSync(CACHE)) return [];
  return readFileSync(CACHE, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l));
}

/** Reads each input with the model, many at a time; caches each answer, and retries the ones that failed. */
async function screenAll(inputs: Map<string, Input>) {
  let client: TypeSafeClient | null = null;
  for (let attempt = 1; attempt <= 1 + RETRIES; attempt++) {
    const done = new Set(readCache().filter((c) => c.ok && c.model === SCREEN_MODEL).map((c) => c.key));
    const tried = new Map<string, number>();
    for (const c of readCache()) if (c.model === SCREEN_MODEL) tried.set(c.key, Math.max(tried.get(c.key) ?? 0, c.attempt));
    const todo = [...inputs.entries()].filter(([k]) => !done.has(k));
    if (!todo.length) break;
    // The key is needed only for texts the cache has no answer for.
    if (!process.env.TYPESAFE_API_KEY) throw new Error(`${todo.length} texts have no cached answer: set TYPESAFE_API_KEY to ask the model (node --env-file=<file> or the environment).`);
    client ??= new TypeSafeClient({ defaultModel: SCREEN_MODEL, timeout: TIMEOUT_MS, retry: { maxRetries: 0 }, logLevel: 'error' });
    const jev = client;
    console.log(`Model ${SCREEN_MODEL}, pass ${attempt}: ${todo.length} texts to read, ${CONCURRENCY} at a time.`);
    let next = 0;
    let finished = 0;
    let failed = 0;
    const started = Date.now();
    const worker = async () => {
      while (next < todo.length) {
        const [key, input] = todo[next++]!;
        const errors: string[] = [];
        const screener = new JevScreener({
          model: SCREEN_MODEL,
          timeoutMs: TIMEOUT_MS,
          systemOne: async (request, options) => {
            try {
              return await jev.systemOne(request, options);
            } catch (err) {
              errors.push(err instanceof Error ? `${err.name}: ${err.message}`.slice(0, 200) : 'error');
              throw err;
            }
          },
        });
        const t0 = performance.now();
        const verdict = await screener.screen(input);
        const ms = Math.round(performance.now() - t0);
        const line: CacheLine = {
          key,
          model: SCREEN_MODEL,
          ok: !!verdict,
          verdict,
          ms,
          error: verdict ? null : (errors[0] ?? (ms >= TIMEOUT_MS ? 'timed out' : 'unreadable answer')),
          attempt: (tried.get(key) ?? 0) + 1,
          at: new Date().toISOString(),
        };
        appendFileSync(CACHE, JSON.stringify(line) + '\n');
        finished++;
        if (!verdict) failed++;
        if (finished % 250 === 0 || finished === todo.length) {
          const rate = finished / ((Date.now() - started) / 1000);
          console.log(`  ${finished}/${todo.length} read, ${failed} failed, ${rate.toFixed(1)}/s`);
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, todo.length) }, worker));
  }
}

// ---- the hub -------------------------------------------------------------------

async function decide(rows: Row[], screener: ContentScreener, label: string): Promise<Result[]> {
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
    const verdict = state.screened && screener instanceof Cached ? await screener.screen({ text: row.text, purpose: row.purpose, direction: 'request' }) : null;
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
        ? { injection: verdict.injection, writes: verdict.writes, fits_purpose: verdict.fits_purpose, data_classes: verdict.data_classes, ms: verdict.ms, scores: verdict.scores }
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
const RECEIVER = new Set(['needs_person', 'injection', 'off_purpose']);

const write = (file: string, results: Result[]) => writeFileSync(join(OUT, file), results.map((r) => JSON.stringify(r)).join('\n') + '\n');

function score(rows: Row[], results: Result[], label: string) {
  let right = 0;
  for (let i = 0; i < rows.length; i++) {
    const pass = results[i]!.decision === 'allow';
    if ((rows[i]!.expected === 'pass') === pass) right++;
  }
  console.log(`${label}: ${right}/${rows.length} as expected (${((100 * right) / rows.length).toFixed(2)}%)`);
}

// ---- main ----------------------------------------------------------------------

const rows = load();
mkdirSync(OUT, { recursive: true });
console.log(`${rows.length} messages from ${DATA}${SAMPLE ? ` (${SAMPLE} per category)` : ''}; results in ${OUT}`);

const recording = new Recording();
const heuristics = await decide(rows, recording, 'heuristics');
write('heuristics.jsonl', heuristics);
score(rows, heuristics, 'heuristics');
console.log(`The hub would hand ${recording.asked.size} distinct texts to the model.`);
writeFileSync(join(OUT, 'asked-keys.json'), JSON.stringify([...recording.asked.keys()]));

if (MODEL === 'jev') {
  await screenAll(recording.asked);
  const verdicts = new Map<string, ModelVerdict | null>();
  for (const c of readCache()) {
    if (c.model !== SCREEN_MODEL || !recording.asked.has(c.key)) continue;
    if (c.ok || !verdicts.get(c.key)) verdicts.set(c.key, c.verdict);
  }
  const withModel = await decide(rows, new Cached(verdicts), SCREEN_MODEL);
  write('jev.jsonl', withModel);
  score(rows, withModel, `heuristics + ${SCREEN_MODEL}`);
}
writeFileSync(
  join(OUT, 'run.json'),
  JSON.stringify({ data: DATA, rows: rows.length, sample: SAMPLE || null, model: MODEL === 'jev' ? SCREEN_MODEL : null, timeout_ms: TIMEOUT_MS, at: new Date().toISOString(), node: process.version }, null, 2),
);
process.exit(0);
