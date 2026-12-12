/**
 * Entente for TypeScript.
 *
 * - Types: every object and tool of the protocol, from the schema.
 * - Rules: purposes, kinds, what a relation allows, decisions.
 * - Client: a typed client for a hub's MCP binding.
 */
export type * from './schema.js';
export * from './rules.js';
export * from './errors.js';
export * from './client.js';
export { ENTENTE_VERSION } from './version.js';
