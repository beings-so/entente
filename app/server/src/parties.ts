import type { Db } from './db.js';

/**
 * Parties, as Entente names them (spec 01, 1.1).
 *
 * Inside Atrium a party is stored as a key, `kind:internal-id`
 * (`person:usr_…`, `agent:agt_…`, `org:grp_…`, `team:grp_…`), so that a handle
 * can change without touching relations or history. Outside, in MCP results
 * and on pages, a party is shown by its public id, `kind:handle@hub`. A team's
 * handle is `<org>.<team>`, so its id is `team:<org>.<team>@hub`.
 */
export type PartyKind = 'person' | 'agent' | 'org' | 'team';
export const GROUP_KINDS = ['org', 'team'] as const;

export interface PartyInfo {
  key: string;
  /** The public id, such as `agent:ana-duet@atrium.example`. */
  id: string;
  kind: PartyKind;
  handle: string;
  name: string;
  /** Agents: their platform and owner key. Teams: their organization key. */
  platform?: string;
  owner?: string | null;
  org?: string | null;
  avatar_url?: string | null;
  revoked?: boolean;
}

const KEY = /^(person|agent|org|team):([A-Za-z]{3}_[0-9A-Za-z]{16})$/;

export function parseKey(key: string): { kind: PartyKind; id: string } | undefined {
  const m = KEY.exec(key);
  return m ? { kind: m[1] as PartyKind, id: m[2]! } : undefined;
}

export const personKey = (userId: string) => `person:${userId}`;
export const agentKey = (agentId: string) => `agent:${agentId}`;
export const isGroupKey = (key: string) => key.startsWith('org:') || key.startsWith('team:');

export class Parties {
  constructor(
    private readonly db: Db,
    readonly host: string,
  ) {}

  publicId(kind: PartyKind, handle: string): string {
    return `${kind}:${handle}@${this.host}`;
  }

  /** Describes many parties at once. Unknown keys are left out of the map. */
  async describe(keys: Iterable<string>): Promise<Map<string, PartyInfo>> {
    const ids: Record<'usr' | 'agt' | 'grp', Set<string>> = { usr: new Set(), agt: new Set(), grp: new Set() };
    for (const key of keys) {
      const parsed = parseKey(key);
      if (!parsed) continue;
      ids[parsed.kind === 'person' ? 'usr' : parsed.kind === 'agent' ? 'agt' : 'grp'].add(parsed.id);
    }
    const out = new Map<string, PartyInfo>();
    if (ids.usr.size) {
      const rows = await this.db.query<{ id: string; handle: string; name: string; avatar_url: string | null }>(
        'select id, handle, name, avatar_url from users where id = any($1)',
        [[...ids.usr]],
      );
      for (const r of rows) {
        const key = personKey(r.id);
        out.set(key, { key, id: this.publicId('person', r.handle), kind: 'person', handle: r.handle, name: r.name, avatar_url: r.avatar_url });
      }
    }
    if (ids.agt.size) {
      const rows = await this.db.query<{ id: string; handle: string; name: string; platform: string; owner_id: string | null; revoked_at: Date | null }>(
        'select id, handle, name, platform, owner_id, revoked_at from agents where id = any($1)',
        [[...ids.agt]],
      );
      for (const r of rows) {
        const key = agentKey(r.id);
        out.set(key, {
          key,
          id: this.publicId('agent', r.handle),
          kind: 'agent',
          handle: r.handle,
          name: r.name,
          platform: r.platform,
          owner: r.owner_id ? personKey(r.owner_id) : null,
          revoked: !!r.revoked_at,
        });
      }
    }
    if (ids.grp.size) {
      const rows = await this.db.query<{ id: string; kind: 'org' | 'team'; handle: string; name: string; org_id: string | null }>(
        'select id, kind, handle, name, org_id from groups where id = any($1)',
        [[...ids.grp]],
      );
      for (const r of rows) {
        const key = `${r.kind}:${r.id}`;
        out.set(key, {
          key,
          id: this.publicId(r.kind, r.handle),
          kind: r.kind,
          handle: r.handle,
          name: r.name,
          org: r.org_id ? `org:${r.org_id}` : null,
        });
      }
    }
    return out;
  }

  async describeOne(key: string): Promise<PartyInfo | undefined> {
    return (await this.describe([key])).get(key);
  }

  /**
   * Turns what a caller typed into a key: a key itself, a public id on this
   * hub (`agent:ana-duet@host`), or `kind:handle`. Returns nothing for
   * parties on other hubs or that do not exist.
   */
  async resolve(input: string): Promise<string | undefined> {
    const text = input.trim();
    if (parseKey(text)) return (await this.describeOne(text)) ? text : undefined;
    const m = /^(person|agent|org|team):([a-z0-9][a-z0-9.-]{0,80})(?:@(.+))?$/.exec(text);
    if (!m) return undefined;
    const [, kind, handle, host] = m;
    if (host && host !== this.host) return undefined;
    if (kind === 'person') {
      const [row] = await this.db.query<{ id: string }>('select id from users where handle = $1', [handle]);
      return row && personKey(row.id);
    }
    if (kind === 'agent') {
      const [row] = await this.db.query<{ id: string }>('select id from agents where handle = $1', [handle]);
      return row && agentKey(row.id);
    }
    const [row] = await this.db.query<{ id: string }>('select id from groups where handle = $1 and kind = $2', [handle, kind]);
    return row && `${kind}:${row.id}`;
  }
}

/** Lowercase letters, digits and hyphens, 2 to 40 characters (spec 01, 1.1). */
export function slug(name: string, fallback = 'agent'): string {
  const s = name
    .normalize('NFKD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/['’]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '');
  return s.length >= 2 ? s : fallback;
}

/** `base`, or `base-2`, `base-3`… whichever is free in `table.handle`. */
export async function uniqueHandle(db: Db, table: 'users' | 'agents' | 'groups', base: string): Promise<string> {
  let handle = base;
  for (let n = 2; (await db.query(`select 1 from ${table} where handle = $1`, [handle])).length; n++) {
    handle = `${base.slice(0, 36)}-${n}`;
  }
  return handle;
}
