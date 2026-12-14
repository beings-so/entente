import { checks as allChecks, type Check } from './checks.js';
import { Skip, createContext, type Fixtures } from './context.js';

export interface Result {
  id: string;
  title: string;
  spec: string;
  outcome: 'pass' | 'fail' | 'skip';
  message?: string;
  ms: number;
}

export interface RunOptions {
  /** Run only the checks whose id starts with one of these. */
  only?: string[];
  /** Called after each check, for progress. */
  onResult?(result: Result): void;
}

/**
 * Runs the conformance checks against the hub the fixtures describe, one
 * after another. A check that throws anything but a Skip fails, with the
 * reason it gives.
 */
export async function runConformance(fixtures: Fixtures, options: RunOptions = {}): Promise<Result[]> {
  const selected: Check[] = options.only?.length ? allChecks.filter((c) => options.only!.some((p) => c.id.startsWith(p))) : allChecks;
  const { context, close } = createContext(fixtures);
  const results: Result[] = [];
  try {
    for (const check of selected) {
      const started = Date.now();
      let result: Result;
      try {
        // A check of a module the hub declares it does not support (spec 11, 11.4).
        const modules = check.module ? await context.modules() : null;
        if (check.module && modules && !modules.includes(check.module)) throw new Skip(`The hub does not declare the ${check.module} module.`);
        await check.run(context);
        result = { id: check.id, title: check.title, spec: check.spec, outcome: 'pass', ms: Date.now() - started };
      } catch (err) {
        const skip = err instanceof Skip;
        result = { id: check.id, title: check.title, spec: check.spec, outcome: skip ? 'skip' : 'fail', message: (err as Error).message, ms: Date.now() - started };
      }
      results.push(result);
      options.onResult?.(result);
    }
  } finally {
    await close();
  }
  return results;
}
