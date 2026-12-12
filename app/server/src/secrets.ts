import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const BASE62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const CLAIM_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // no 0/O, 1/I

/** Uniformly random string over `alphabet`, using rejection sampling. */
function randomString(length: number, alphabet: string): string {
  const max = 256 - (256 % alphabet.length);
  let out = '';
  while (out.length < length) {
    for (const byte of randomBytes(length * 2)) {
      if (byte < max && out.length < length) out += alphabet[byte % alphabet.length];
    }
  }
  return out;
}

/** An id with a type prefix, such as `agt_3kF9...`. Not secret. */
export function newId(prefix: string): string {
  return `${prefix}_${randomString(16, BASE62)}`;
}

/** A bearer secret: `atr_` plus 32 base62 characters (about 190 bits). Shown once, stored hashed. */
export function newToken(): string {
  return `atr_${randomString(32, BASE62)}`;
}

/** An opaque one-time value (authorization codes, consent request ids). */
export function newOpaque(): string {
  return randomBytes(32).toString('base64url');
}

/** A claim code a person types on the consent page, such as `K7QM-2XPV`. */
export function newClaimCode(): string {
  const raw = randomString(8, CLAIM_ALPHABET);
  return `${raw.slice(0, 4)}-${raw.slice(4)}`;
}

/** Claim codes are compared case-insensitively and without the dash. */
export function normalizeClaimCode(input: string): string {
  return input.toUpperCase().replace(/[^0-9A-Z]/g, '');
}

export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

/** PKCE S256: base64url(SHA-256(verifier)). */
export function pkceChallenge(verifier: string): string {
  return createHash('sha256').update(verifier).digest('base64url');
}

export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Signed, expiring session value: `<expiry>.<hmac>`. */
export function signSession(secret: string, ttlSeconds: number): string {
  const expiry = Math.floor(Date.now() / 1000) + ttlSeconds;
  const mac = createHmac('sha256', secret).update(`admin.${expiry}`).digest('base64url');
  return `${expiry}.${mac}`;
}

export function verifySession(secret: string, value: string | undefined): boolean {
  if (!value) return false;
  const [expiry, mac] = value.split('.');
  if (!expiry || !mac || Number(expiry) < Date.now() / 1000) return false;
  const expected = createHmac('sha256', secret).update(`admin.${expiry}`).digest('base64url');
  return safeEqual(mac, expected);
}
