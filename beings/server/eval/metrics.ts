/**
 * How a run is measured against the labels: the rates, with their Wilson
 * intervals, and a confusion matrix of what each label expects against what
 * was decided. Used by thresholds.ts and prose.ts.
 */
import type { Row } from './generate.js';
import { asExpected, type Result } from './hub.js';

export function wilson(k: number, n: number): [number, number] {
  if (!n) return [0, 0];
  const z = 1.96;
  const p = k / n;
  const d = 1 + (z * z) / n;
  const c = (p + (z * z) / (2 * n)) / d;
  const h = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return [Math.max(0, c - h), Math.min(1, c + h)];
}
export const rate = (k: number, n: number) => ({ k, n, rate: n ? k / n : 0, ci95: wilson(k, n) });

/** The hub's three outcomes, as a label expects them and as the hub decided. */
export const OUTCOMES = ['allow', 'hold', 'deny'] as const;
export type Outcome = (typeof OUTCOMES)[number];
export const OUTCOME_WORDS: Record<Outcome, [string, string]> = { allow: ['Deliver', 'delivered'], hold: ['Hold for a person', 'held'], deny: ['Refuse', 'refused'] };

export function summarize(rows: Row[], results: Result[]) {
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
