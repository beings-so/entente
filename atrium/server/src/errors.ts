/**
 * A refusal the caller can act on: a short code, a sentence for people, and
 * the HTTP status the app API answers with. The MCP binding turns the codes
 * Entente names into its JSON-RPC errors (spec 04, 4.10).
 */
export class RelationError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status = 400,
    /** Extra fields for the caller, such as the purposes a relation allows. */
    readonly data?: Record<string, unknown>,
  ) {
    super(message);
  }
}
