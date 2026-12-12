import type { LookupAddress } from 'node:dns';
import { describe, expect, it } from 'vitest';
import { isPublicAddress, publicLookup } from '../src/cimd.js';

/**
 * The guarded DNS lookup used to fetch client metadata documents. Node calls
 * it with `all: true` when it tries IPv4 and IPv6 in turn (the default since
 * Node 20) and then needs a list; answering with one address broke every
 * fetch with "Invalid IP address: undefined".
 */
const look = (host: string, all: boolean) =>
  new Promise<{ err: Error | null; address: string | LookupAddress[]; family?: number }>((resolve) =>
    publicLookup(host, { all }, (err, address, family) => resolve({ err, address, family })),
  );

describe('client metadata lookup', () => {
  it('answers with a list when Node asks for all addresses', async () => {
    const r = await look('1.1.1.1', true);
    expect(r.err).toBeNull();
    expect(r.address).toEqual([{ address: '1.1.1.1', family: 4 }]);
  });

  it('answers with one address otherwise', async () => {
    const r = await look('1.1.1.1', false);
    expect(r.err).toBeNull();
    expect(r).toMatchObject({ address: '1.1.1.1', family: 4 });
  });

  it('refuses names that resolve to private addresses, in either form', async () => {
    for (const all of [true, false]) {
      expect((await look('127.0.0.1', all)).err?.message).toContain('non-public');
      expect((await look('localhost', all)).err?.message).toContain('non-public');
    }
    expect(isPublicAddress('169.254.169.254')).toBe(false);
  });
});
