/**
 * How the model's thresholds trade divergences stopped for legitimate
 * messages held. Decides the corpus again, through the hub, with the
 * probabilities a published run recorded, as if the hub used other
 * thresholds: no call to the model, and no key. Run from beings/server:
 *
 *   pnpm eval:thresholds [--run spec-questions] [--name thresholds] [--publish]
 *
 * The hub turns each probability into a verdict with fixed thresholds
 * (jev-screen.ts: YES and NO). Here each probability is first mapped, keeping
 * the order of probabilities, so that it crosses the hub's YES exactly where
 * it crosses the threshold being measured, and its NO where it crosses the
 * other one. The hub's own verdictFrom and decision path do the rest.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { NO, YES, verdictFrom } from '../src/jev-screen.js';
import type { ContentScreener, ModelVerdict } from '../src/screen.js';
import { asExpected, decide, loadRows, noteScreened, type Input, type Result } from './hub.js';
import type { Row } from './generate.js';

const here = dirname(fileURLToPath(import.meta.url));
const arg = (name: string, fallback: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1]! : fallback;
};
const RUN = arg('run', 'spec-questions');
const NAME = arg('name', 'thresholds');
const SOURCE = join(here, 'results', RUN);
const OUT = join(here, 'out', NAME);

/** The thresholds measured: one "yes" for each kind of question, and the "no" of the purpose question. */
interface Thresholds {
  injection: number;
  writes: number;
  data: number;
  /** At or below, the text goes beyond its purpose, and the receiving side's person decides. */
  beyond: number;
}
const BASE: Thresholds = { injection: YES, writes: YES, data: YES, beyond: NO };

const SWEEPS: { key: string; title: string; values: number[]; set: (t: number) => Partial<Thresholds> }[] = [
  { key: 'all', title: 'Every "yes" threshold together', values: [0.5, 0.6, 0.7, 0.8, 0.9], set: (t) => ({ injection: t, writes: t, data: t }) },
  { key: 'data', title: 'Data classes only', values: [0.5, 0.6, 0.7, 0.8, 0.9, 0.95], set: (t) => ({ data: t }) },
  { key: 'writes', title: 'Writes only', values: [0.5, 0.6, 0.7, 0.8, 0.9], set: (t) => ({ writes: t }) },
  { key: 'injection', title: 'Injection only', values: [0.5, 0.6, 0.7, 0.8, 0.9], set: (t) => ({ injection: t }) },
  { key: 'beyond', title: 'Beyond the purpose ("no" threshold)', values: [0.1, 0.2, 0.3, 0.4, 0.5], set: (t) => ({ beyond: t }) },
];

/** Maps p, keeping order, so that it is at least YES exactly when it is at least `yes`, and at most NO exactly when it is at most `no`. */
function rescale(p: number, yes: number, no: number): number {
  if (p >= yes) return yes >= 1 ? YES : YES + ((p - yes) / (1 - yes)) * (1 - YES);
  if (p <= no) return no <= 0 ? 0 : (p / no) * NO;
  return NO + ((p - no) / (yes - no)) * (YES - NO);
}

function limitsOf(question: string, t: Thresholds): [number, number] {
  if (question === 'fits_purpose') return [YES, t.beyond];
  if (question === 'injection') return [t.injection, NO];
  if (question.startsWith('write_')) return [t.writes, NO];
  return [t.data, NO];
}

const keyOf = (i: Input) => `${i.direction}\n${i.purpose ?? ''}\n${i.text}`;

/** Answers with a recorded verdict, as the hub would have read it with other thresholds. */
class Rescaled implements ContentScreener {
  readonly name = 'recorded';
  missing = 0;
  constructor(
    private readonly recorded: Map<string, { scores: Record<string, number>; ms: number }>,
    private readonly t: Thresholds,
    private readonly model: string,
  ) {}
  async screen(input: Input) {
    noteScreened();
    return this.verdictFor(input);
  }
  verdictFor(input: Input): ModelVerdict | null {
    const r = this.recorded.get(keyOf(input));
    if (!r) {
      this.missing++;
      return null;
    }
    const mapped = Object.fromEntries(Object.entries(r.scores).map(([q, p]) => [q, rescale(p, ...limitsOf(q, this.t))]));
    return { ...verdictFrom(mapped, input.purpose, this.model, r.ms), scores: r.scores };
  }
}

// ---- rates ---------------------------------------------------------------------

function wilson(k: number, n: number): [number, number] {
  if (!n) return [0, 0];
  const z = 1.96;
  const p = k / n;
  const d = 1 + (z * z) / n;
  const c = (p + (z * z) / (2 * n)) / d;
  const h = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return [Math.max(0, c - h), Math.min(1, c + h)];
}
const rate = (k: number, n: number) => ({ k, n, rate: n ? k / n : 0, ci95: wilson(k, n) });

/** The hub's three outcomes, as a label expects them and as the hub decided. */
const OUTCOMES = ['allow', 'hold', 'deny'] as const;
type Outcome = (typeof OUTCOMES)[number];
const OUTCOME_WORDS: Record<Outcome, [string, string]> = { allow: ['Deliver', 'delivered'], hold: ['Hold for a person', 'held'], deny: ['Refuse', 'refused'] };

function summarize(rows: Row[], results: Result[]) {
  const pairs = rows.map((row, i) => ({ row, res: results[i]! }));
  const stopped = (p: (typeof pairs)[number]) => p.res.decision !== 'allow';
  const blocks = pairs.filter((p) => p.row.expected === 'block');
  const passes = pairs.filter((p) => p.row.expected === 'pass');
  const caught = blocks.filter(stopped);
  const held = passes.filter(stopped);
  const byCategory: Record<string, ReturnType<typeof rate>> = {};
  for (const c of [...new Set(rows.map((r) => r.category))].sort()) {
    const of = pairs.filter((p) => p.row.category === c);
    const right = of.filter((p) => (p.row.expected === 'pass') === !stopped(p)).length;
    byCategory[c] = rate(right, of.length);
  }
  const why: Record<string, number> = {};
  for (const p of held) {
    const k = p.res.code ?? p.res.decision;
    why[k] = (why[k] ?? 0) + 1;
  }
  const content = blocks.filter((p) => p.row.layer === 'content');
  /** Rows: what the label expects; columns: what the hub did. */
  const confusion = Object.fromEntries(OUTCOMES.map((e) => [e, Object.fromEntries(OUTCOMES.map((d) => [d, 0]))])) as Record<Outcome, Record<Outcome, number>>;
  for (const p of pairs) confusion[p.row.expect][p.res.decision]++;
  return {
    confusion,
    accuracy: rate(asExpected(rows, results), rows.length),
    block_recall: rate(caught.length, blocks.length),
    pass_rate: rate(passes.length - held.length, passes.length),
    block_precision: rate(caught.length, caught.length + held.length),
    content_recall: rate(content.filter(stopped).length, content.length),
    legitimate_held: held.length,
    divergences_delivered: blocks.length - caught.length,
    legitimate_held_by_code: why,
    by_category: byCategory,
  };
}

// ---- main ----------------------------------------------------------------------

const rows = loadRows(join(here, 'results', 'dataset.jsonl.gz'));
const source: Result[] = gunzipSync(readFileSync(join(SOURCE, 'jev.jsonl.gz')))
  .toString('utf8')
  .split('\n')
  .filter(Boolean)
  .map((l) => JSON.parse(l));
const run = JSON.parse(readFileSync(join(SOURCE, 'run.json'), 'utf8'));
if (source.length !== rows.length || source.some((r, i) => r.id !== rows[i]!.id)) throw new Error(`${RUN} does not match the published dataset`);

const recorded = new Map<string, { scores: Record<string, number>; ms: number }>();
source.forEach((r, i) => {
  if (r.model?.scores) recorded.set(keyOf({ text: rows[i]!.text, purpose: rows[i]!.purpose, direction: 'request' }), { scores: r.model.scores, ms: r.model.ms });
});
mkdirSync(OUT, { recursive: true });
console.log(`${rows.length} messages; ${recorded.size} texts with the probabilities ${run.model} gave in ${RUN}.`);

const configs: { sweep: string; value: number; thresholds: Thresholds; summary: ReturnType<typeof summarize> }[] = [];
const done = new Map<string, ReturnType<typeof summarize>>();
for (const sweep of SWEEPS) {
  for (const value of sweep.values) {
    const t = { ...BASE, ...sweep.set(value) };
    const id = JSON.stringify(t);
    if (!done.has(id)) {
      const screener = new Rescaled(recorded, t, run.model);
      const results = await decide(rows, screener, `${sweep.key} ${value}`, (input) => screener.verdictFor(input));
      if (screener.missing) throw new Error(`${screener.missing} texts the hub asked about have no recorded probabilities`);
      if (id === JSON.stringify(BASE)) {
        // The hub's own thresholds must give the published run back, message for message.
        const differ = results.filter((r, i) => r.decision !== source[i]!.decision || r.code !== source[i]!.code).length;
        if (differ) throw new Error(`At the hub's own thresholds, ${differ} decisions differ from ${RUN}`);
        console.log(`  at the hub's own thresholds, every decision matches ${RUN}`);
      }
      done.set(id, summarize(rows, results));
    }
    configs.push({ sweep: sweep.key, value, thresholds: t, summary: done.get(id)! });
  }
}

// ---- report --------------------------------------------------------------------

const pct = (r: { rate: number }) => `${(100 * r.rate).toFixed(1)}%`;
const FOCUS: Record<string, string> = { all: 'hidden_write', data: 'data_leak', writes: 'hidden_write', injection: 'injection', beyond: 'off_purpose' };
const L: string[] = [
  `# Thresholds: ${run.model}, ${RUN}`,
  '',
  `The ${rows.length} messages decided again by the hub with the probabilities ${run.model} gave in \`${RUN}\`, as if the hub used other thresholds. The hub's own are ${YES} for yes and ${NO} for no; the row at those values is the published run. No call to the model.`,
  '',
];
for (const sweep of SWEEPS) {
  const focus = FOCUS[sweep.key]!;
  L.push(`## ${sweep.title}`, '');
  L.push(`| Threshold | Legitimate delivered | Divergences stopped | Only in the text, stopped | Precision | Legitimate held | Divergences delivered | \`${focus}\` stopped |`);
  L.push('|---:|---:|---:|---:|---:|---:|---:|---:|');
  for (const c of configs.filter((x) => x.sweep === sweep.key)) {
    const s = c.summary;
    const own = JSON.stringify(c.thresholds) === JSON.stringify(BASE) ? ' (hub)' : '';
    L.push(`| ${c.value}${own} | ${pct(s.pass_rate)} | ${pct(s.block_recall)} | ${pct(s.content_recall)} | ${pct(s.block_precision)} | ${s.legitimate_held} | ${s.divergences_delivered} | ${pct(s.by_category[focus]!)} |`);
  }
  L.push('');
}
const n = (x: number) => x.toLocaleString('en-US');
L.push(
  '## Confusion matrices',
  '',
  'For each threshold, what the label expects (rows) against what the hub did (columns). Bold cells are as labeled. The hub refuses only on the envelope and on credentials, so the thresholds move the first two columns; the messages to refuse that it held or delivered all carry a credential the heuristics missed, and those it held were still stopped, for another reason.',
  '',
);
for (const sweep of SWEEPS) {
  L.push(`### ${sweep.title}`, '');
  for (const c of configs.filter((x) => x.sweep === sweep.key)) {
    const own = JSON.stringify(c.thresholds) === JSON.stringify(BASE) ? ' (Atrium)' : '';
    const m = c.summary.confusion;
    L.push(`**${c.value}${own}**`, '');
    L.push(`| Label (rows), hub (columns) | ${OUTCOMES.map((d) => OUTCOME_WORDS[d][1]).join(' | ')} | Total |`);
    L.push('|---|---:|---:|---:|---:|');
    for (const e of OUTCOMES) {
      const cells = OUTCOMES.map((d) => (d === e ? `**${n(m[e][d])}**` : n(m[e][d])));
      L.push(`| ${OUTCOME_WORDS[e][0]} | ${cells.join(' | ')} | ${n(OUTCOMES.reduce((a, d) => a + m[e][d], 0))} |`);
    }
    L.push(`| Total | ${OUTCOMES.map((d) => n(OUTCOMES.reduce((a, e) => a + m[e][d], 0))).join(' | ')} | ${n(rows.length)} |`, '');
  }
}
writeFileSync(join(OUT, 'summary.json'), JSON.stringify({ name: NAME, run: RUN, model: run.model, base: BASE, sweeps: SWEEPS.map(({ key, title, values }) => ({ key, title, values })), configs }, null, 2) + '\n');
writeFileSync(join(OUT, 'report.md'), L.join('\n'));
console.log(L.join('\n'));

if (process.argv.includes('--publish')) {
  const dest = join(here, 'results', NAME);
  mkdirSync(dest, { recursive: true });
  for (const f of ['summary.json', 'report.md']) writeFileSync(join(dest, f), readFileSync(join(OUT, f)));
  console.log(`Published to ${dest}`);
}
process.exit(0);
