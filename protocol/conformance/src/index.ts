/**
 * The Entente conformance suite: checks that a hub follows the
 * specification, through its MCP binding.
 *
 * ```ts
 * import { runConformance } from '@entente/conformance';
 * const results = await runConformance(fixtures);
 * ```
 */
export { checks, type Check } from './checks.js';
export { CheckedClient, Failure, Skip, must, mustValidate, type AgentName, type Context, type Fixtures } from './context.js';
export { runConformance, type Result, type RunOptions } from './run.js';
