import { BlockList, isIP } from 'node:net';
import { lookup as dnsLookup, type LookupAddress, type LookupOptions } from 'node:dns';
import https from 'node:https';
import type { ClientMetadata } from './store.js';

/**
 * Client ID Metadata Documents: an MCP client may use an https URL as its
 * `client_id`, and publish its metadata (name, redirect URIs) at that URL.
 *
 * Fetching a URL that a stranger chose is a server-side request forgery risk,
 * so the fetch only goes to public addresses (checked at connect time, which
 * also defeats DNS rebinding), follows no redirects, and reads at most 16 KB.
 */
export type MetadataFetcher = (url: URL) => Promise<unknown>;

const blocked = new BlockList();
for (const [net, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15],
  ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
] as const) blocked.addSubnet(net, prefix, 'ipv4');
for (const [net, prefix] of [
  ['::', 128], ['::1', 128], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8], ['2001:db8::', 32], ['64:ff9b::', 96],
] as const) blocked.addSubnet(net, prefix, 'ipv6');

export function isPublicAddress(address: string): boolean {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
  if (mapped) return isPublicAddress(mapped[1]!);
  const family = isIP(address);
  if (family === 4) return !blocked.check(address, 'ipv4');
  if (family === 6) return !blocked.check(address, 'ipv6');
  return false;
}

export function isValidMetadataUrl(raw: string): URL | undefined {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return undefined;
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.hash) return undefined;
  if (url.pathname === '/' || url.pathname === '') return undefined;
  return url;
}

/**
 * A DNS lookup that refuses names resolving to non-public addresses, so the
 * check holds at connect time. Node asks for every address (`all: true`) when
 * it tries IPv4 and IPv6 in turn, and then expects a list back; it answers in
 * the form it was asked.
 */
export function publicLookup(
  hostname: string,
  options: LookupOptions,
  callback: (err: Error | null, address: string | LookupAddress[], family?: number) => void,
): void {
  dnsLookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err, '', 0);
    const list = addresses as LookupAddress[];
    if (!list.length || list.some((a) => !isPublicAddress(a.address))) {
      return callback(new Error(`refusing non-public address for ${hostname}`), '', 0);
    }
    if (options.all) return callback(null, list);
    callback(null, list[0]!.address, list[0]!.family);
  });
}

export const fetchClientMetadata: MetadataFetcher = (url) =>
  new Promise((resolve, reject) => {
    const req = https.get(
      url,
      {
        timeout: 5000,
        headers: { accept: 'application/json', 'user-agent': 'entente-hub-probe' },
        lookup: publicLookup as never,
      },
      (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          return reject(new Error(`metadata document answered ${res.statusCode}`));
        }
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk: string) => {
          body += chunk;
          if (body.length > 16 * 1024) req.destroy(new Error('metadata document larger than 16 KB'));
        });
        res.on('end', () => {
          try {
            resolve(JSON.parse(body));
          } catch {
            reject(new Error('metadata document is not JSON'));
          }
        });
      },
    );
    req.on('timeout', () => req.destroy(new Error('metadata document timed out')));
    req.on('error', reject);
  });

/** Checks a fetched document: it must name itself and list redirect URIs. */
export function parseClientMetadata(doc: unknown, clientId: string): ClientMetadata {
  if (!doc || typeof doc !== 'object') throw new Error('metadata document is not an object');
  const d = doc as Record<string, unknown>;
  if (d.client_id !== clientId) throw new Error('metadata document client_id does not match its URL');
  const uris = d.redirect_uris;
  if (!Array.isArray(uris) || !uris.length || !uris.every((u) => typeof u === 'string' && isAllowedRedirectUri(u))) {
    throw new Error('metadata document has no valid redirect_uris');
  }
  if (d.token_endpoint_auth_method && d.token_endpoint_auth_method !== 'none') {
    throw new Error('metadata document clients must be public (token_endpoint_auth_method none)');
  }
  return {
    client_id: clientId,
    client_name: typeof d.client_name === 'string' ? d.client_name.slice(0, 100) : undefined,
    client_uri: typeof d.client_uri === 'string' ? d.client_uri : undefined,
    logo_uri: typeof d.logo_uri === 'string' ? d.logo_uri : undefined,
    redirect_uris: uris as string[],
    token_endpoint_auth_method: 'none',
  };
}

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);
const FORBIDDEN_SCHEMES = new Set(['javascript:', 'data:', 'file:', 'vbscript:', 'about:', 'blob:']);

/** https, http on a loopback host (native apps), or a private-use scheme such as `cursor://`. */
export function isAllowedRedirectUri(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.hash || FORBIDDEN_SCHEMES.has(url.protocol)) return false;
  if (url.protocol === 'https:') return true;
  if (url.protocol === 'http:') return LOOPBACK.has(url.hostname);
  return /^[a-z][a-z0-9+.-]*:$/.test(url.protocol);
}

/** Exact match, except that a loopback redirect may use any port (RFC 8252, section 7.3). */
export function redirectUriMatches(registered: string[], requested: string): boolean {
  if (registered.includes(requested)) return true;
  let req: URL;
  try {
    req = new URL(requested);
  } catch {
    return false;
  }
  if (req.protocol !== 'http:' || !LOOPBACK.has(req.hostname)) return false;
  return registered.some((r) => {
    try {
      const reg = new URL(r);
      return reg.protocol === 'http:' && reg.hostname === req.hostname && reg.pathname === req.pathname && reg.search === req.search;
    } catch {
      return false;
    }
  });
}
