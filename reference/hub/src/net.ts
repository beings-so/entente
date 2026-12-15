import { lookup as dnsLookup, type LookupAddress } from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import { BlockList, isIP } from 'node:net';
import { RelationError } from './errors.js';

/**
 * Calls the hub makes to addresses its users gave it: agents' webhooks and
 * the endpoints of outside A2A agents. In production such an address must be
 * https on the public internet, and the check holds when the name is looked
 * up, so a name that later points inside the network is still refused.
 * Redirects are never followed: the owner registered this address, not another.
 */

// ---- addresses ----------------------------------------------------------------

const blocked = new BlockList();
for (const [net, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['224.0.0.0', 3],
] as const) {
  blocked.addSubnet(net, prefix, 'ipv4');
}
for (const [net, prefix] of [
  ['::', 128],
  ['::1', 128],
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
  ['64:ff9b::', 96],
] as const) {
  blocked.addSubnet(net, prefix, 'ipv6');
}

/** Whether an address belongs to the public internet. Private, loopback, link-local and the like do not. */
export function isPublicAddress(address: string): boolean {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
  if (mapped) return isPublicAddress(mapped[1]!);
  const family = isIP(address);
  if (!family) return false;
  return !blocked.check(address, family === 4 ? 'ipv4' : 'ipv6');
}

/** What to say when an address is refused, in the words of what it is for. */
export interface UrlWords {
  missing: string;
  https: string;
  public: string;
}

/** Checks an address as the owner typed it. Throws `invalid_url` with the reason. */
export function checkPublicUrl(input: unknown, allowPrivate: boolean, words: UrlWords): URL {
  if (typeof input !== 'string' || !input.trim() || input.length > 2000) throw new RelationError('invalid_url', words.missing);
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    throw new RelationError('invalid_url', 'That is not a URL.');
  }
  if (url.protocol !== 'https:' && !(allowPrivate && url.protocol === 'http:')) throw new RelationError('invalid_url', words.https);
  if (url.username || url.password) throw new RelationError('invalid_url', 'Put credentials in the key, not in the URL.');
  if (url.hash) url.hash = '';
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (!allowPrivate && (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.internal') || (isIP(host) && !isPublicAddress(host)))) {
    throw new RelationError('invalid_url', words.public);
  }
  return url;
}

/** A DNS lookup that refuses names resolving to private addresses, so the check holds at connect time. */
function guardedLookup(allowPrivate: boolean) {
  return (hostname: string, options: object, callback: (err: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void) => {
    dnsLookup(hostname, { ...options, all: true }, (err, addresses) => {
      if (err) return callback(err, '');
      const list = addresses as LookupAddress[];
      const bad = !allowPrivate && list.some((a) => !isPublicAddress(a.address));
      if (bad || !list.length) {
        const e: NodeJS.ErrnoException = new Error(`${hostname} does not resolve to a public address`);
        e.code = 'EADDRNOTPUBLIC';
        return callback(e, '');
      }
      if ((options as { all?: boolean }).all) return callback(null, list);
      callback(null, list[0]!.address, list[0]!.family);
    });
  };
}

// ---- requests -------------------------------------------------------------------

export interface Reply {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: string;
}

/** Why a request got no answer: the address is not public, it took too long, or the connection failed. */
export class Unreachable extends Error {
  constructor(
    readonly kind: 'not_public' | 'timeout' | 'connection' | 'too_large',
    readonly detail: string,
  ) {
    super(detail);
  }
}

export interface RequestOptions {
  method: 'GET' | 'POST';
  headers?: Record<string, string>;
  body?: string;
  allowPrivate: boolean;
  timeoutMs: number;
  /** The most of the answer's body to read; a longer one fails as `too_large`. */
  maxBytes?: number;
}

/** One request to an address a user gave. Throws `Unreachable` when there is no answer. */
export function request(url: URL, options: RequestOptions): Promise<Reply> {
  const maxBytes = options.maxBytes ?? 1_000_000;
  return new Promise((resolve, reject) => {
    const lib = url.protocol === 'https:' ? https : http;
    const headers = { ...options.headers, ...(options.body !== undefined ? { 'content-length': String(Buffer.byteLength(options.body)) } : {}) };
    const req = lib.request(url, { method: options.method, headers, lookup: guardedLookup(options.allowPrivate) as never, timeout: options.timeoutMs }, (res) => {
      const chunks: Buffer[] = [];
      let size = 0;
      res.on('data', (chunk: Buffer) => {
        size += chunk.length;
        if (size > maxBytes) {
          req.destroy(new Unreachable('too_large', `more than ${maxBytes} bytes`));
          return;
        }
        chunks.push(chunk);
      });
      res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }));
      res.on('error', (err) => reject(err instanceof Unreachable ? err : new Unreachable('connection', err.message)));
    });
    req.on('timeout', () => req.destroy(new Unreachable('timeout', 'timed out')));
    req.on('error', (err: NodeJS.ErrnoException) => {
      if (err instanceof Unreachable) return reject(err);
      if (err.code === 'EADDRNOTPUBLIC') return reject(new Unreachable('not_public', err.message));
      reject(new Unreachable('connection', err.code ?? err.message));
    });
    req.end(options.body);
  });
}
