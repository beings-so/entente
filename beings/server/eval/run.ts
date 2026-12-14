/**
 * Runs the evaluation dataset through the hub's own decision path: the demo
 * network on an in-memory database, and every message sent with
 * `Messages.send`, the function the MCP tool `send_message` calls. Run from
 * beings/server:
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
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TypeSafeClient } from '@typesafe-ai/sdk';
import { DEFAULT_SCREEN_MODEL, DEFAULT_SCREEN_TIMEOUT_MS, JevScreener } from '../src/jev-screen.js';
import type { ContentScreener, ModelVerdict } from '../src/screen.js';
import type { Row } from './generate.js';
import { asExpected, decide, loadRows, noteScreened, type Input, type Result } from './hub.js';

export type { Result } from './hub.js';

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

/** The questions the hub asks the model: a change to them makes every cached answer stale. */
const QUESTIONS = createHash('sha256').update(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../src/jev-screen.ts'))).digest('hex').slice(0, 12);
const keyOf = (i: Input) => createHash('sha256').update(`${SCREEN_MODEL}\n${QUESTIONS}\n${i.direction}\n${i.purpose ?? ''}\n${i.text}`).digest('hex').slice(0, 32);

// ---- the dataset ---------------------------------------------------------------

const load = () => loadRows(DATA, SAMPLE);

// ---- screeners -----------------------------------------------------------------

/** Answers nothing, as a hub without a model; notes what it was asked. */
class Recording implements ContentScreener {
  readonly name = 'recording';
  readonly asked = new Map<string, Input>();
  async screen(input: Input) {
    this.asked.set(keyOf(input), input);
    noteScreened();
    return null;
  }
}

/** Answers with the verdicts the model gave for the same input. */
class Cached implements ContentScreener {
  readonly name = `cached:${SCREEN_MODEL}`;
  constructor(private readonly verdicts: Map<string, ModelVerdict | null>) {}
  async screen(input: Input) {
    noteScreened();
    return this.verdictFor(input);
  }
  verdictFor(input: Input): ModelVerdict | null {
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

const write = (file: string, results: Result[]) => writeFileSync(join(OUT, file), results.map((r) => JSON.stringify(r)).join('\n') + '\n');

function score(rows: Row[], results: Result[], label: string) {
  const right = asExpected(rows, results);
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
  const cached = new Cached(verdicts);
  const withModel = await decide(rows, cached, SCREEN_MODEL, (input) => cached.verdictFor(input));
  write('jev.jsonl', withModel);
  score(rows, withModel, `heuristics + ${SCREEN_MODEL}`);
}
writeFileSync(
  join(OUT, 'run.json'),
  JSON.stringify({ data: DATA, rows: rows.length, sample: SAMPLE || null, model: MODEL === 'jev' ? SCREEN_MODEL : null, timeout_ms: TIMEOUT_MS, at: new Date().toISOString(), node: process.version }, null, 2),
);
process.exit(0);
