import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from 'node:crypto';

const BASE62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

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

/**
 * Seals secrets the hub must send on later (an agent's webhook key, the key
 * of an outside A2A agent) with AES-256-GCM, under a key derived from SECRETS_KEY.
 */
export class Sealer {
  private readonly key: Buffer;

  constructor(material: string) {
    this.key = createHash('sha256').update(`atrium-webhook-secrets:${material}`).digest();
  }

  seal(plain: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    const body = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    return ['v1', iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), body.toString('base64url')].join('.');
  }

  /** Throws when the value was sealed under another key or was changed. */
  open(sealed: string): string {
    const [v, iv, tag, body] = sealed.split('.');
    if (v !== 'v1' || !iv || !tag || !body) throw new Error('unreadable secret');
    const decipher = createDecipheriv('aes-256-gcm', this.key, Buffer.from(iv, 'base64url'));
    decipher.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([decipher.update(Buffer.from(body, 'base64url')), decipher.final()]).toString('utf8');
  }
}

/** The last four characters of a long secret, so its owner can tell which one is saved. */
export function secretHint(secret: string): string | null {
  return secret.length > 8 ? secret.slice(-4) : null;
}
