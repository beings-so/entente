import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { signInAs, startAtrium, type Session } from './helpers.js';

/** Demo data, created and removed by an operator. */
let atrium: Awaited<ReturnType<typeof startAtrium>>;
let op: Session, someone: Session;

const count = async (sql: string) => Number((await atrium.db.query<{ n: string }>(sql))[0]!.n);

beforeAll(async () => {
  atrium = await startAtrium({ OPERATOR_EMAILS: 'op@example.test' });
  op = await signInAs(atrium.base, 'Olivia Operator', 'op@example.test');
  someone = await signInAs(atrium.base, 'Sol', 'sol@example.test');
});

afterAll(async () => {
  await atrium.close();
});

describe('demo data', () => {
  it('is for operators only', async () => {
    await someone.call('/api/demo', undefined, { status: 403 });
    await someone.call('/api/demo', {}, { status: 403 });
    expect(await op.call('/api/demo')).toMatchObject({ exists: false, org: null });
  });

  it('makes an organization with teams, people, agents and relations, owned by the operator', async () => {
    const made = await op.call('/api/demo', {});
    expect(made).toMatchObject({ exists: true, org: { name: 'Meridian Demo Co.' }, people: 8, agents: 8, relations: 11 });

    const { groups } = await op.call('/api/groups');
    const names = groups.map((g: { name: string }) => g.name).sort();
    expect(names).toEqual(['Engineering', 'Finance', 'Meridian Demo Co.', 'People', 'Sales']);
    expect(groups.find((g: { kind: string }) => g.kind === 'org').role).toBe('owner');

    // Every non-membership relation is active, trusted, and between demo parties.
    expect(await count("select count(*) as n from relations where kind <> 'member_of' and state <> 'active'")).toBe(0);
    expect(await count("select count(*) as n from relations where kind <> 'member_of' and (from_trusted_at is null or to_trusted_at is null)")).toBe(0);
    expect(await count("select count(*) as n from agents where trust_review = 0 and last_seen_at is not null and description is not null")).toBe(8);

    // Its members see how the demo's agents are connected, not only their own relations.
    const net = await op.call('/api/network');
    expect(net.nodes.length).toBeGreaterThan(12);
    const kinds = net.edges.map((e: { kind: string }) => e.kind);
    for (const kind of ['consults', 'talks_to', 'delegates', 'informs', 'reviews', 'authorizes']) expect(kinds).toContain(kind);
    expect(kinds.filter((k: string) => k !== 'member_of' && k !== 'owns' && k !== 'part_of')).toHaveLength(11);
    // Someone outside it sees none of it.
    expect((await someone.call('/api/network')).edges).toEqual([]);

    // Asking again changes nothing.
    expect(await op.call('/api/demo', {})).toEqual(made);
    expect(await count('select count(*) as n from users')).toBe(10);
  });

  it('is removed whole, and can be made again', async () => {
    expect(await op.call('/api/demo', undefined, { method: 'DELETE' })).toMatchObject({ exists: false, people: 0, agents: 0 });
    expect(await count('select count(*) as n from users')).toBe(2);
    expect(await count('select count(*) as n from agents')).toBe(0);
    expect(await count('select count(*) as n from groups')).toBe(0);
    expect(await count('select count(*) as n from relations')).toBe(0);
    expect(await count('select count(*) as n from demo_parties')).toBe(0);
    expect((await op.call('/api/groups')).groups).toEqual([]);

    expect(await op.call('/api/demo', {})).toMatchObject({ exists: true, relations: 11 });
  });
});
