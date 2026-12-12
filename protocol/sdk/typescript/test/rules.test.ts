import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { askList, decisionProblem, ERROR_CODES, expand, judge, parseAskList, type Purpose, type Side, type Terms } from '../src/index.js';

/** The shared cases (protocol/sdk/cases/rules.json), the same the Python SDK runs. */
const cases = JSON.parse(readFileSync(new URL('../../cases/rules.json', import.meta.url), 'utf8'));

describe('parseAskList', () => {
  for (const c of cases.parseAskList) {
    it(c.description, () => {
      if (c.error) expect(() => parseAskList(c.input)).toThrow();
      else expect(parseAskList(c.input)).toEqual(c.expect);
    });
  }
});

describe('expand', () => {
  for (const c of cases.expand) {
    it(c.description, () => {
      const out = expand(c.list);
      if (c.expect) expect(out).toEqual(c.expect);
      for (const p of c.notExpect ?? []) expect(out).not.toContain(p);
    });
  }
});

describe('askList', () => {
  for (const c of cases.askList) {
    it(c.description, () => expect(askList(c.kind, c.terms as Terms, c.side as Side)).toEqual(c.expect));
  }
});

describe('judge', () => {
  for (const c of cases.judge) {
    it(c.description, () => {
      const { description, expect: expected, now, ...input } = c;
      expect(judge({ ...input, purpose: input.purpose as Purpose, now: Date.parse(now) })).toEqual(expected);
    });
  }
});

describe('decisions', () => {
  for (const c of cases.decision) {
    it(c.description, () => expect(decisionProblem(c.purpose, c.state, c.decision) === null).toBe(c.ok));
  }
});

it('error codes', () => {
  for (const { name, code } of cases.errors) expect(ERROR_CODES[name as keyof typeof ERROR_CODES]).toBe(code);
  expect(Object.keys(ERROR_CODES)).toHaveLength(cases.errors.length);
});
