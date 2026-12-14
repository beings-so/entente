import type { ErrorCode, ErrorName, ToolError } from './schema.js';

/** Entente's error codes by name (spec 04, 4.10). */
export const ERROR_CODES: Readonly<Record<ErrorName, ErrorCode>> = {
  RelationRequired: -32060,
  RelationNotFound: -32061,
  RelationNotActive: -32062,
  ActionNotAllowed: -32063,
  DataClassNotAllowed: -32064,
  OutsideHours: -32065,
  RateLimited: -32066,
  OriginInvalid: -32067,
  SignatureInvalid: -32068,
  HopLimitExceeded: -32069,
  AssuranceTooLow: -32070,
  VersionConflict: -32071,
  IntroductionInvalid: -32072,
  ModeNotAllowed: -32073,
  ProposalRefused: -32074,
  Undeliverable: -32075,
  VersionUnsupported: -32076,
  KindUnsupported: -32077,
};

/** Entente's error names by code. */
export const ERROR_NAMES: Readonly<Record<number, ErrorName>> = Object.fromEntries(
  Object.entries(ERROR_CODES).map(([name, code]) => [code, name as ErrorName]),
);

/**
 * A hub refused a tool call. `name` and `code` are set when the refusal is
 * one of Entente's errors: act on `name`. `reason` is the hub's short
 * machine-readable reason; `message` is in plain words, for people.
 */
export class EntenteError extends Error {
  override name = 'EntenteError';
  readonly tool: string;
  readonly reason: string;
  readonly code: ErrorCode | undefined;
  readonly errorName: ErrorName | undefined;
  /** The whole refusal, with any fields the hub added. */
  readonly body: ToolError;

  constructor(tool: string, body: ToolError) {
    super(body.message ?? body.error ?? 'The hub refused the call.');
    this.tool = tool;
    this.body = body;
    this.reason = body.error;
    this.code = body.code ?? (body.name ? ERROR_CODES[body.name] : undefined);
    this.errorName = body.name ?? (body.code !== undefined ? ERROR_NAMES[body.code] : undefined);
  }

  /** Whether this is the Entente error `name`, as in `err.is('RelationRequired')`. */
  is(name: ErrorName): boolean {
    return this.errorName === name;
  }
}
