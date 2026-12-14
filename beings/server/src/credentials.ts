import { RelationError } from './errors.js';
import { secretHint, type Sealer } from './secrets.js';

/**
 * The key Atrium sends when it calls an address a user gave it (an agent's
 * webhook, an outside A2A agent): none, a bearer token, or a header of the
 * user's naming. The key is sealed with SECRETS_KEY and never shown again;
 * only its last characters are, so the owner can tell which one is saved.
 */
export const AUTH_TYPES = ['none', 'bearer', 'header'] as const;
export type AuthType = (typeof AUTH_TYPES)[number];

export interface Credentials {
  auth_type: AuthType;
  /** For `header`: the header's name. */
  header_name: string | null;
  secret_enc: string | null;
  secret_hint: string | null;
}

const HEADER_NAME = /^[A-Za-z0-9!#$%&'*+.^_`|~-]{1,64}$/;
/** Headers the hub sets itself; a custom header may not replace them. */
const RESERVED_HEADERS = new Set(['host', 'content-type', 'content-length', 'user-agent', 'connection', 'transfer-encoding', 'a2a-version', 'a2a-extensions', 'x-a2a-extensions']);

/**
 * Reads the credentials an owner typed. Omitting `secret` keeps the saved one
 * when the kind of authentication stays the same.
 */
export function readCredentials(input: Record<string, unknown>, existing: Credentials | undefined, sealer: Sealer | undefined): Credentials {
  const authType = (input.auth_type ?? 'bearer') as AuthType;
  if (!AUTH_TYPES.includes(authType)) throw new RelationError('invalid_auth', `Authentication is one of ${AUTH_TYPES.join(', ')}.`);
  let headerName: string | null = null;
  if (authType === 'header') {
    if (typeof input.header_name !== 'string' || !HEADER_NAME.test(input.header_name.trim())) throw new RelationError('invalid_auth', 'Give the header a name, such as X-Api-Key.');
    headerName = input.header_name.trim();
    if (RESERVED_HEADERS.has(headerName.toLowerCase())) throw new RelationError('invalid_auth', `Atrium sets ${headerName} itself; pick another header.`);
  }
  if (authType === 'none') return { auth_type: authType, header_name: null, secret_enc: null, secret_hint: null };

  const secret = typeof input.secret === 'string' ? input.secret.trim() : '';
  if (secret) {
    if (secret.length > 4000 || /[\r\n]/.test(secret)) throw new RelationError('invalid_auth', 'That key does not look right.');
    if (!sealer) throw new RelationError('secrets_unavailable', 'This Atrium cannot store keys yet: its operator must set SECRETS_KEY.', 503);
    // Some platforms show the whole "Authorization: Bearer …" line; take the key from it.
    const bare = authType === 'bearer' ? secret.replace(/^(authorization:\s*)?bearer\s+/i, '') : secret;
    return { auth_type: authType, header_name: headerName, secret_enc: sealer.seal(bare), secret_hint: secretHint(bare) };
  }
  if (existing?.secret_enc && existing.auth_type === authType) {
    return { auth_type: authType, header_name: headerName, secret_enc: existing.secret_enc, secret_hint: existing.secret_hint };
  }
  throw new RelationError('invalid_auth', 'Paste the key the agent gave you.');
}

/**
 * The header that carries the saved key. Throws, with the reason for the
 * owner, when the key cannot be read.
 */
export function credentialHeaders(saved: Credentials, sealer: Sealer | undefined): Record<string, string> {
  if (saved.auth_type === 'none' || !saved.secret_enc) return {};
  if (!sealer) throw new Error('The key cannot be read: SECRETS_KEY is not set.');
  let secret: string;
  try {
    secret = sealer.open(saved.secret_enc);
  } catch {
    throw new Error('The saved key cannot be read; paste it again.');
  }
  if (saved.auth_type === 'bearer') return { authorization: `Bearer ${secret}` };
  return saved.header_name ? { [saved.header_name.toLowerCase()]: secret } : {};
}
