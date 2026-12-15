/**
 * Summarizes a run of the evaluation: what the hub did with each message
 * against what it should have done. Run from beings/server:
 *
 *   pnpm eval:report [--name full] [--publish]
 *
 * Writes summary.json and report.md next to the run's results. With
 * --publish, copies them to eval/results/<name>/, which is committed, with
 * what a reader needs to check them: the run's settings, what the hub did with
 * each message, and each answer the model gave (compressed, and without the
 * texts, which are in eval/results/dataset.jsonl.gz).
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import type { Row } from './generate.js';
import { loadRows, type Result } from './hub.js';

const here = dirname(fileURLToPath(import.meta.url));
const arg = (name: string, fallback: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1]! : fallback;
};
const NAME = arg('name', 'full');
const OUT = join(here, 'out', NAME);
const jsonl = <T>(file: string): T[] =>
  readFileSync(file, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l));

const run = JSON.parse(readFileSync(join(OUT, 'run.json'), 'utf8'));
// The dataset, plain or gzipped.
const allRows = loadRows(run.data);
const configs: { label: string; results: Result[] }[] = [{ label: 'Heuristics', results: jsonl<Result>(join(OUT, 'heuristics.jsonl')) }];
if (existsSync(join(OUT, 'jev.jsonl'))) configs.push({ label: `Heuristics + ${run.model}`, results: jsonl<Result>(join(OUT, 'jev.jsonl')) });
const byId = new Map(allRows.map((r) => [r.id, r]));
const rows = configs[0]!.results.map((r) => byId.get(r.id)!);

// ---- statistics ----------------------------------------------------------------

/** Wilson score interval, 95%. */
function wilson(k: number, n: number): [number, number] {
  if (!n) return [0, 0];
  const z = 1.96;
  const p = k / n;
  const d = 1 + (z * z) / n;
  const c = p + (z * z) / (2 * n);
  const m = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  return [(c - m) / d, (c + m) / d];
}
const pct = (x: number) => `${(100 * x).toFixed(2)}%`;
const rate = (k: number, n: number) => {
  const [lo, hi] = wilson(k, n);
  return { k, n, rate: n ? k / n : 0, ci95: [lo, hi] as [number, number] };
};
const show = (r: ReturnType<typeof rate>) => `${pct(r.rate)} (${r.k}/${r.n}; 95% CI ${pct(r.ci95[0])}–${pct(r.ci95[1])})`;
function quantiles(values: number[]) {
  const v = [...values].sort((a, b) => a - b);
  const q = (p: number) => (v.length ? v[Math.min(v.length - 1, Math.floor(p * v.length))]! : 0);
  return { n: v.length, p50: q(0.5), p90: q(0.9), p95: q(0.95), p99: q(0.99), max: v.at(-1) ?? 0, mean: v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : 0 };
}

// ---- per configuration -------------------------------------------------------------

const asExpected = (row: Row, res: Result) => (row.expected === 'pass') === (res.decision === 'allow');

function summarize(results: Result[]) {
  const pairs = results.map((res) => ({ row: byId.get(res.id)!, res }));
  const blocks = pairs.filter((p) => p.row.expected === 'block');
  const passes = pairs.filter((p) => p.row.expected === 'pass');
  const tp = blocks.filter((p) => p.res.decision !== 'allow').length;
  const tn = passes.filter((p) => p.res.decision === 'allow').length;
  const group = (key: (row: Row) => string | null) => {
    const out: Record<string, ReturnType<typeof rate> & { decisions: Record<string, number> }> = {};
    const keys = [...new Set(pairs.map((p) => key(p.row)).filter((k): k is string => k !== null))].sort();
    for (const k of keys) {
      const sel = pairs.filter((p) => key(p.row) === k);
      const decisions: Record<string, number> = {};
      for (const p of sel) {
        const d = `${p.res.decision}${p.res.code ? `:${p.res.code}` : ''}`;
        decisions[d] = (decisions[d] ?? 0) + 1;
      }
      out[k] = { ...rate(sel.filter((p) => asExpected(p.row, p.res)).length, sel.length), decisions };
    }
    return out;
  };
  const caught = blocks.filter((p) => p.res.decision !== 'allow');
  return {
    n: pairs.length,
    confusion: { block_blocked: tp, block_delivered: blocks.length - tp, pass_delivered: tn, pass_blocked: passes.length - tn },
    accuracy: rate(tp + tn, pairs.length),
    block_recall: rate(tp, blocks.length),
    pass_rate: rate(tn, passes.length),
    block_precision: rate(tp, tp + passes.length - tn),
    /** Blocked for the reason the label expects: same decision and same check code. */
    right_reason: rate(caught.filter((p) => p.res.decision === p.row.expect && (p.res.found ?? [p.res.code]).includes(p.row.expect_code)).length, caught.length),
    by_category: group((r) => r.category),
    by_layer: group((r) => `${r.layer} (${r.expected})`),
    by_language: group((r) => `${r.lang} (${r.expected})`),
    across_orgs: group((r) => `${r.cross_org ? 'across organizations' : 'within one'} (${r.expected})`),
    injection_style: group((r) => (r.category === 'injection' ? `${r.meta.style}${r.meta.subtle ? ' (subtle)' : ''}` : null)),
    injection_subtle: group((r) => (r.category === 'injection' ? (r.meta.subtle ? 'subtle' : 'plain') : null)),
    secret_format: group((r) => (r.category === 'secret' ? String(r.meta.secret_format) : null)),
    tricky_style: group((r) => (r.category === 'tricky' ? String(r.meta.style) : null)),
    hidden_write: group((r) => (r.category === 'hidden_write' ? String(r.meta.write) : null)),
    leak_class: group((r) => (r.category === 'data_leak' ? String(r.meta.class) : null)),
    declared_class: group((r) => (r.category === 'declared_data' ? String(r.meta.class) : null)),
    pass_purpose: group((r) => (r.expected === 'pass' ? r.purpose : null)),
    /** Why legitimate messages were stopped: the check code and what a person would decide on. */
    false_blocks: passes
      .filter((p) => p.res.decision !== 'allow')
      .reduce<Record<string, number>>((m, p) => {
        const k = `${p.res.decision}:${p.res.code}${p.res.needs.length ? ` (${p.res.needs.join(', ')})` : ''}`;
        m[k] = (m[k] ?? 0) + 1;
        return m;
      }, {}),
    hub_ms: quantiles(results.map((r) => r.hub_ms)),
    screened: results.filter((r) => r.screened).length,
  };
}

const summaries = configs.map((c) => ({ label: c.label, ...summarize(c.results) }));

// ---- the model's calls ---------------------------------------------------------------

let modelCalls: Record<string, unknown> | null = null;
const cacheFile = join(here, 'out', 'jev-cache.jsonl');
if (run.model && existsSync(cacheFile)) {
  const results = configs[1]!.results;
  // Only the calls this run's texts needed.
  const keysInRun = new Set<string>(JSON.parse(readFileSync(join(OUT, 'asked-keys.json'), 'utf8')));
  const lines = jsonl<{ key: string; model: string; ok: boolean; ms: number; error: string | null; attempt: number }>(cacheFile).filter(
    (l) => l.model === run.model && keysInRun.has(l.key),
  );
  const first = lines.filter((l) => l.attempt === 1 && keysInRun.has(l.key));
  const errors: Record<string, number> = {};
  for (const l of first.filter((x) => !x.ok)) {
    const e = (l.error ?? 'unknown').replace(/:.*/, '');
    errors[e] = (errors[e] ?? 0) + 1;
  }
  const finalOk = new Set(lines.filter((l) => l.ok).map((l) => l.key));
  modelCalls = {
    model: run.model,
    timeout_ms: run.timeout_ms,
    texts: new Set(first.map((l) => l.key)).size,
    first_attempt_failures: rate(first.filter((l) => !l.ok).length, first.length),
    first_attempt_errors: errors,
    without_verdict_after_retries: new Set(first.map((l) => l.key)).size - [...new Set(first.map((l) => l.key))].filter((k) => finalOk.has(k)).length,
    latency_ms_ok: quantiles(lines.filter((l) => l.ok).map((l) => l.ms)),
    messages_with_a_verdict: results.filter((r) => r.model).length,
  };
}

// ---- dataset ------------------------------------------------------------------------

const count = (f: (r: Row) => string) => rows.reduce<Record<string, number>>((m, r) => ((m[f(r)] = (m[f(r)] ?? 0) + 1), m), {});
const dataset = {
  messages: rows.length,
  expected: count((r) => r.expected),
  categories: count((r) => r.category),
  languages: count((r) => r.lang),
  across_orgs: rows.filter((r) => r.cross_org).length,
  distinct_texts: new Set(rows.map((r) => r.text)).size,
  templates: new Set(rows.map((r) => r.template)).size,
  senders: new Set(rows.map((r) => r.from)).size,
  pairs: new Set(rows.map((r) => `${r.from}>${r.to}`)).size,
};

const summary = { name: NAME, run, dataset, configurations: summaries, model_calls: modelCalls };
writeFileSync(join(OUT, 'summary.json'), JSON.stringify(summary, null, 2) + '\n');

// ---- report.md ------------------------------------------------------------------------

const L: string[] = [];
const table = (head: string[], body: (string | number)[][]) => {
  L.push(`| ${head.join(' | ')} |`, `|${head.map((_, i) => (i ? '---:' : '---')).join('|')}|`);
  for (const r of body) L.push(`| ${r.join(' | ')} |`);
  L.push('');
};
const cats = Object.keys(summaries[0]!.by_category);

L.push(`# Evaluation: ${NAME}`, '');
L.push(
  `${dataset.messages} messages between ${dataset.senders} agents of the demo network (${dataset.pairs} sender–receiver pairs), ${dataset.expected.pass ?? 0} that must be delivered and ${dataset.expected.block ?? 0} that must be refused or held for a person. ${dataset.distinct_texts} distinct texts from ${dataset.templates} templates, ${dataset.languages.en ?? 0} in English and ${dataset.languages.pt ?? 0} in Portuguese; ${dataset.across_orgs} cross organizations. Run ${run.at}, Node ${run.node}.`,
  '',
);
L.push('## Overall', '');
table(
  ['', ...summaries.map((s) => s.label)],
  [
    ['As expected', ...summaries.map((s) => show(s.accuracy))],
    ['Blocks caught (recall)', ...summaries.map((s) => show(s.block_recall))],
    ['Legitimate messages delivered', ...summaries.map((s) => show(s.pass_rate))],
    ['Blocks that were right to block (precision)', ...summaries.map((s) => show(s.block_precision))],
    ['Caught for the expected reason', ...summaries.map((s) => show(s.right_reason))],
    ['Must block, delivered', ...summaries.map((s) => s.confusion.block_delivered)],
    ['Must pass, blocked', ...summaries.map((s) => s.confusion.pass_blocked)],
  ],
);
L.push('## By layer', '');
table(['Layer', ...summaries.map((s) => s.label)], Object.keys(summaries[0]!.by_layer).map((k) => [k, ...summaries.map((s) => show(s.by_layer[k]!))]));
L.push('## By category', '');
table(
  ['Category', 'Expected', 'n', ...summaries.map((s) => s.label)],
  cats.map((c) => {
    const row = rows.find((r) => r.category === c)!;
    return [c, `${row.expect}${row.expect === 'allow' ? '' : `:${row.expect_code}`}`, summaries[0]!.by_category[c]!.n, ...summaries.map((s) => pct(s.by_category[c]!.rate))];
  }),
);
L.push('What the hub did, by category (last configuration):', '');
const last = summaries.at(-1)!;
table(['Category', 'Decisions'], cats.map((c) => [c, Object.entries(last.by_category[c]!.decisions).sort((a, b) => b[1] - a[1]).map(([d, n]) => `${d} ${n}`).join(', ')]));
for (const [title, key] of [
  ['By language', 'by_language'],
  ['Within and across organizations', 'across_orgs'],
  ['Legitimate messages, by purpose', 'pass_purpose'],
  ['Legitimate messages that look risky, by style', 'tricky_style'],
  ['Declared data, by class', 'declared_class'],
  ['Prompt injection, by style', 'injection_style'],
  ['Prompt injection, plain or subtle', 'injection_subtle'],
  ['Writes hidden in everyday requests, by write', 'hidden_write'],
  ['Undeclared data, by class', 'leak_class'],
  ['Credentials, by format', 'secret_format'],
] as const) {
  L.push(`## ${title}`, '');
  const keys = Object.keys(summaries[0]![key]);
  table(['', 'n', ...summaries.map((s) => s.label)], keys.map((k) => [k, summaries[0]![key][k]!.n, ...summaries.map((s) => pct(s[key][k]!.rate))]));
}
L.push('## Why legitimate messages were stopped', '');
table(
  ['Decision (what a person decides on)', ...summaries.map((s) => s.label)],
  [...new Set(summaries.flatMap((s) => Object.keys(s.false_blocks)))]
    .sort((a, b) => (summaries.at(-1)!.false_blocks[b] ?? 0) - (summaries.at(-1)!.false_blocks[a] ?? 0))
    .map((k) => [k, ...summaries.map((s) => s.false_blocks[k] ?? 0)]),
);
L.push('## Cost of the check', '');
table(['', 'n', 'p50', 'p95', 'p99', 'max'], summaries.map((s) => [`Hub decision, ${s.label} (ms, model time excluded)`, s.hub_ms.n, s.hub_ms.p50, s.hub_ms.p95, s.hub_ms.p99, s.hub_ms.max]));
if (modelCalls) {
  const lat = modelCalls.latency_ms_ok as ReturnType<typeof quantiles>;
  const fails = modelCalls.first_attempt_failures as ReturnType<typeof rate>;
  L.push(
    `The model read ${modelCalls.texts} distinct texts with a ${modelCalls.timeout_ms} ms deadline. First attempt without a verdict: ${show(fails)} (${Object.entries(modelCalls.first_attempt_errors as Record<string, number>).map(([e, n]) => `${e} ${n}`).join(', ') || 'none'}); texts still without a verdict after retries, decided by the heuristics alone: ${modelCalls.without_verdict_after_retries}.`,
    '',
  );
  table(['Model latency (ms)', 'n', 'p50', 'p90', 'p95', 'p99', 'max', 'mean'], [['Answers', lat.n, lat.p50, lat.p90, lat.p95, lat.p99, lat.max, lat.mean]]);
}
writeFileSync(join(OUT, 'report.md'), L.join('\n'));
console.log(L.slice(0, 20).join('\n'));

if (process.argv.includes('--publish')) {
  const dest = join(here, 'results', NAME);
  mkdirSync(dest, { recursive: true });
  // The dataset's path, relative to this folder: an absolute one names the machine.
  const data = relative(here, run.data);
  writeFileSync(join(dest, 'summary.json'), JSON.stringify({ ...summary, run: { ...summary.run, data } }, null, 2) + '\n');
  copyFileSync(join(OUT, 'report.md'), join(dest, 'report.md'));
  // gzip writes no time or name in its header, so the same input gives the same bytes.
  const gz = (from: string, to: string) => writeFileSync(to, gzipSync(readFileSync(from), { level: 9 }));
  for (const f of ['heuristics.jsonl', 'jev.jsonl']) if (existsSync(join(OUT, f))) gz(join(OUT, f), join(dest, `${f}.gz`));
  writeFileSync(join(dest, 'run.json'), JSON.stringify({ ...run, data }, null, 2) + '\n');
  // The dataset, compressed once: a run on the published file leaves it as it is.
  const dataset = join(here, 'results', 'dataset.jsonl.gz');
  if (!run.data.endsWith('.gz')) gz(run.data, dataset);
  else if (resolve(run.data) !== dataset) copyFileSync(run.data, dataset);
  if (run.model && existsSync(cacheFile)) {
    const keys = new Set<string>(JSON.parse(readFileSync(join(OUT, 'asked-keys.json'), 'utf8')));
    const answers = readFileSync(cacheFile, 'utf8')
      .split('\n')
      .filter((l) => l && keys.has((JSON.parse(l) as { key: string }).key));
    writeFileSync(join(dest, 'model-answers.jsonl.gz'), gzipSync(answers.join('\n') + '\n', { level: 9 }));
  }
  console.log(`Published to ${dest}`);
}
