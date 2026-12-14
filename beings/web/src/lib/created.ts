import type { Created } from './api';

/**
 * A new agent's connection token, handed from the dialog that made it to the agent's page, which shows it once.
 * It lives in memory only: leaving the page, or reloading it, lets it go.
 */
let pending: Created | null = null;

export function handOver(created: Created) {
  pending = created;
}

/** What the dialog handed over for this agent, if anything. */
export function createdFor(agentId: string): Created | null {
  return pending?.agent.id === agentId ? pending : null;
}

export function forgetCreated() {
  pending = null;
}
