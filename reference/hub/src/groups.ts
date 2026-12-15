import type { Db } from './db.js';
import type { User } from './accounts.js';
import { newId, newOpaque, sha256 } from './secrets.js';
import { agentKey, parseKey, personKey, slug, uniqueHandle, type Parties } from './parties.js';
import { RelationError, ROLES, type Relation, type Relations, type Role } from './relations.js';
import { VISIBILITIES, type Visibility } from './store.js';

/**
 * Organizations and teams (spec 01, 1.8). A group is a party; its members are
 * the persons and agents holding an active `member_of` relation with it.
 * Teams live inside one organization, and their members must belong to it.
 */
export const INVITE_DAYS = 7;

/** Something an organization sells or provides, as its admins describe it. */
export interface Offering {
  name: string;
  description: string | null;
}

export interface Group {
  id: string;
  kind: 'org' | 'team';
  handle: string;
  name: string;
  org_id: string | null;
  created_by: string;
  created_at: Date;
  /** Who can find an organization; teams stay `private`. */
  public_visibility: Visibility;
  /** An organization's public profile, written by its admins. */
  description: string | null;
  website: string | null;
  location: string | null;
  topics: string[];
  offerings: Offering[];
}

/** The longest text each field of an organization's profile takes. */
export const PROFILE_LIMITS = {
  description: 1000,
  website: 200,
  location: 100,
  topics: 10,
  topic: 40,
  offerings: 20,
  offering_name: 80,
  offering_description: 300,
} as const;

/** An organization's public profile, as agents and people read it. */
export const profileOf = (g: Group) => ({
  description: g.description,
  website: g.website,
  location: g.location,
  topics: g.topics ?? [],
  offerings: g.offerings ?? [],
});

export interface ProfilePatch {
  name?: string;
  description?: string | null;
  website?: string | null;
  location?: string | null;
  topics?: string[];
  offerings?: Offering[];
  public_visibility?: Visibility;
}

const invalid = (field: string, message: string) => new RelationError(`invalid_${field}`, message);

/** Optional text: left out keeps it, null or blank clears it. */
function optionalText(value: unknown, field: string, max: number): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== 'string') throw invalid(field, `The ${field} is text.`);
  const text = value.trim();
  if (text.length > max) throw invalid(field, `The ${field} takes up to ${max} characters.`);
  return text || null;
}

function website(value: unknown): string | null | undefined {
  const text = optionalText(value, 'website', PROFILE_LIMITS.website);
  if (!text) return text;
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`);
  } catch {
    throw invalid('website', 'Give the website as an address, such as https://casa-verde.example.');
  }
  if (url.protocol !== 'https:' || !url.hostname.includes('.')) throw invalid('website', 'Give the website as an https:// address.');
  return url.href;
}

function topics(value: unknown): string[] | undefined {
  if (value === undefined) return undefined;
  if (value === null) return [];
  if (!Array.isArray(value)) throw invalid('topics', 'Topics are a list of words.');
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') throw invalid('topics', 'Topics are a list of words.');
    const topic = item.trim();
    if (!topic) continue;
    if (topic.length > PROFILE_LIMITS.topic) throw invalid('topics', `Each topic takes up to ${PROFILE_LIMITS.topic} characters.`);
    if (!out.some((t) => t.toLowerCase() === topic.toLowerCase())) out.push(topic);
  }
  if (out.length > PROFILE_LIMITS.topics) throw invalid('topics', `Give up to ${PROFILE_LIMITS.topics} topics.`);
  return out;
}

function offerings(value: unknown): Offering[] | undefined {
  if (value === undefined) return undefined;
  if (value === null) return [];
  if (!Array.isArray(value)) throw invalid('offerings', 'Offerings are a list of { name, description }.');
  if (value.length > PROFILE_LIMITS.offerings) throw invalid('offerings', `Give up to ${PROFILE_LIMITS.offerings} offerings.`);
  return value.map((item) => {
    const raw = (item ?? {}) as Record<string, unknown>;
    const name = optionalText(raw.name, 'offering name', PROFILE_LIMITS.offering_name);
    if (!name) throw invalid('offerings', 'Every offering has a name.');
    return { name, description: optionalText(raw.description, 'offering description', PROFILE_LIMITS.offering_description) ?? null };
  });
}

/** Checks what an admin sent for an organization's profile. Fields left out stay as they are. */
export function parseProfile(input: Record<string, unknown>): ProfilePatch {
  const vis = input.public_visibility;
  if (vis !== undefined && !VISIBILITIES.includes(vis as Visibility)) throw invalid('visibility', `Visibility is one of ${VISIBILITIES.join(', ')}.`);
  return {
    name: input.name === undefined ? undefined : cleanName(input.name),
    description: optionalText(input.description, 'description', PROFILE_LIMITS.description),
    website: website(input.website),
    location: optionalText(input.location, 'location', PROFILE_LIMITS.location),
    topics: topics(input.topics),
    offerings: offerings(input.offerings),
    public_visibility: vis as Visibility | undefined,
  };
}

/** Lowercase, without accents, so that "cafe" finds "Café". */
const fold = (text: string) => text.normalize('NFKD').replace(/\p{Diacritic}/gu, '').toLowerCase();

/** Whether every word of `query` appears in an organization's name, handle or profile. */
export function orgMatches(g: Group, query: string): boolean {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const text = fold(
    [g.name, g.handle, g.description, g.location, ...(g.topics ?? []), ...(g.offerings ?? []).flatMap((o) => [o.name, o.description])]
      .filter(Boolean)
      .join(' '),
  );
  return words.every((w) => text.includes(w));
}

export const groupKey = (g: Pick<Group, 'kind' | 'id'>) => `${g.kind}:${g.id}`;

function cleanName(name: unknown): string {
  if (typeof name !== 'string' || !name.trim() || name.trim().length > 80) {
    throw new RelationError('invalid_name', 'Give it a name, up to 80 characters.');
  }
  return name.trim();
}

export class Groups {
  constructor(
    private readonly db: Db,
    private readonly relations: Relations,
    private readonly parties: Parties,
  ) {}

  async get(key: string): Promise<Group | undefined> {
    const parsed = parseKey(key);
    if (parsed?.kind !== 'org' && parsed?.kind !== 'team') return undefined;
    const [row] = await this.db.query<Group>('select * from groups where id = $1 and kind = $2', [parsed.id, parsed.kind]);
    return row;
  }

  async createOrg(user: User, name: unknown): Promise<Group> {
    const clean = cleanName(name);
    const handle = await uniqueHandle(this.db, 'groups', slug(clean, 'org'));
    const id = newId('grp');
    await this.db.query("insert into groups (id, kind, handle, name, created_by) values ($1, 'org', $2, $3, $4)", [id, handle, clean, user.id]);
    await this.relations.grantMembership(personKey(user.id), `org:${id}`, 'owner', { type: 'user', user }, 'created the organization');
    return (await this.get(`org:${id}`))!;
  }

  async createTeam(user: User, orgKey: string, name: unknown): Promise<Group> {
    const org = await this.get(orgKey);
    if (!org || org.kind !== 'org') throw new RelationError('not_found', 'No such organization.', 404);
    if (!(await this.relations.isAdmin(user.id, orgKey))) throw new RelationError('not_yours', 'Only owners and admins create teams.', 403);
    const clean = cleanName(name);
    const handle = await uniqueHandle(this.db, 'groups', `${org.handle}.${slug(clean, 'team')}`);
    const id = newId('grp');
    await this.db.query("insert into groups (id, kind, handle, name, org_id, created_by) values ($1, 'team', $2, $3, $4, $5)", [
      id,
      handle,
      clean,
      org.id,
      user.id,
    ]);
    await this.relations.grantMembership(personKey(user.id), `team:${id}`, 'owner', { type: 'user', user }, 'created the team');
    return (await this.get(`team:${id}`))!;
  }

  /** The groups a person belongs to, with their role. */
  async listFor(user: User) {
    const memberships = await this.relations.memberships(personKey(user.id));
    const out = [];
    for (const m of memberships) {
      const group = await this.get(m.to_party);
      if (!group) continue;
      out.push({ group, role: (await this.relations.roleIn(user.id, m.to_party))!, membership: m.id });
    }
    return out;
  }

  async teams(orgKey: string): Promise<Group[]> {
    const parsed = parseKey(orgKey);
    if (parsed?.kind !== 'org') return [];
    return this.db.query<Group>("select * from groups where kind = 'team' and org_id = $1 order by name", [parsed.id]);
  }

  /** Who may see a group's page: its members, and the admins of its organization. */
  async canView(user: User, key: string): Promise<boolean> {
    return (await this.relations.roleIn(user.id, key)) !== null;
  }

  private async requireAdmin(user: User, key: string) {
    if (!(await this.get(key))) throw new RelationError('not_found', 'No such group.', 404);
    if (!(await this.relations.isAdmin(user.id, key))) throw new RelationError('not_yours', 'Only owners and admins can do this.', 403);
  }

  /** A team's members must belong to its organization. */
  private async requireOrgMember(member: string, key: string) {
    if (!key.startsWith('team:')) return;
    const team = await this.get(key);
    const orgKey = `org:${team!.org_id}`;
    if (!(await this.relations.groupsOf(member)).includes(orgKey)) {
      throw new RelationError('not_in_org', 'Only members of the organization can join its teams.', 409);
    }
  }

  // ---- the public profile and the organization directory -----------------

  /**
   * Changes an organization's name, profile or visibility. Owners and admins
   * edit the profile; only an owner decides who can find the organization.
   */
  async updateProfile(user: User, key: string, input: Record<string, unknown>): Promise<Group> {
    const group = await this.get(key);
    if (!group) throw new RelationError('not_found', 'No such group.', 404);
    if (group.kind !== 'org') throw new RelationError('not_an_org', 'Only organizations have a public profile.', 409);
    await this.requireAdmin(user, key);
    const patch = parseProfile(input);
    if (patch.public_visibility !== undefined && patch.public_visibility !== group.public_visibility && (await this.relations.roleIn(user.id, key)) !== 'owner') {
      throw new RelationError('not_yours', 'Only an owner decides who can find the organization.', 403);
    }
    await this.db.query(
      `update groups set name = coalesce($2, name),
         description = case when $3 then $4 else description end,
         website = case when $5 then $6 else website end,
         location = case when $7 then $8 else location end,
         topics = coalesce($9::text[], topics),
         offerings = coalesce($10::jsonb, offerings),
         public_visibility = coalesce($11, public_visibility)
       where id = $1`,
      [
        group.id,
        patch.name ?? null,
        patch.description !== undefined,
        patch.description ?? null,
        patch.website !== undefined,
        patch.website ?? null,
        patch.location !== undefined,
        patch.location ?? null,
        patch.topics ?? null,
        patch.offerings ? JSON.stringify(patch.offerings) : null,
        patch.public_visibility ?? null,
      ],
    );
    return (await this.get(key))!;
  }

  /**
   * The organizations a party finds when it searches (spec 07, 7.2, as for
   * agents): those listed on the hub, those it belongs to, and those it, its
   * groups or, for a person, their own agents hold a relation with. An
   * unlisted organization is left out, but whoever knows its id can fetch it.
   */
  async visibleOrgs(viewer: string): Promise<Set<string>> {
    const groups = await this.relations.groupsOf(viewer);
    const sides = [viewer, ...groups];
    const parsed = parseKey(viewer);
    if (parsed?.kind === 'person') {
      const own = await this.db.query<{ id: string }>('select id from agents where owner_id = $1 and revoked_at is null', [parsed.id]);
      sides.push(...own.map((a) => agentKey(a.id)));
    }
    const keys = new Set<string>(groups.filter((g) => g.startsWith('org:')));
    const listed = await this.db.query<{ id: string }>("select id from groups where kind = 'org' and public_visibility = 'listed'");
    for (const r of listed) keys.add(`org:${r.id}`);
    await this.relations.sweep();
    const related = await this.db.query<{ from_party: string; to_party: string }>(
      `select from_party, to_party from relations where state in ('proposed', 'active', 'suspended') and (
         (from_party = any($1) and to_party like 'org:%') or (to_party = any($1) and from_party like 'org:%'))`,
      [sides],
    );
    for (const r of related) for (const k of [r.from_party, r.to_party]) if (k.startsWith('org:')) keys.add(k);
    return keys;
  }

  /** The organizations a party finds, whose name or profile has every word of `query`, by name. */
  async findOrgs(viewer: string, query = ''): Promise<Group[]> {
    const keys = [...(await this.visibleOrgs(viewer))];
    if (!keys.length) return [];
    const rows = await this.db.query<Group>("select * from groups where kind = 'org' and id = any($1) order by name", [keys.map((k) => k.slice(4))]);
    return rows.filter((g) => orgMatches(g, query));
  }

  /** An organization a party may look at: one it finds, or an unlisted one whose id it knows. Otherwise nothing, as for one that does not exist. */
  async visibleOrg(viewer: string, key: string): Promise<Group | undefined> {
    const group = await this.get(key);
    if (group?.kind !== 'org') return undefined;
    if (group.public_visibility !== 'private' || (await this.visibleOrgs(viewer)).has(key)) return group;
    return undefined;
  }

  /**
   * The agents of an organization that a party can see: its active member
   * agents that are visible to the party anyway (listed publicly, sharing a
   * group with it, in a relation with it, or of the same owner). Listing an
   * organization never lists its agents; each agent's owner decides that.
   */
  async visibleAgentsOf(key: string, viewer: string): Promise<string[]> {
    const [members, visible] = await Promise.all([this.relations.members(key, ['active']), this.relations.visibleAgents(viewer)]);
    return members.map((r) => r.from_party).filter((k) => k.startsWith('agent:') && visible.has(k.slice(6))).map((k) => k.slice(6));
  }

  // ---- members -------------------------------------------------------------

  /** Proposes membership to a person with an account. They accept in the hub. */
  async addPerson(user: User, key: string, email: unknown, role: unknown): Promise<Relation> {
    await this.requireAdmin(user, key);
    const r = this.role(role);
    if (r !== 'member' && (await this.relations.roleIn(user.id, key)) !== 'owner') {
      throw new RelationError('not_yours', 'Only an owner can make owners and admins.', 403);
    }
    if (typeof email !== 'string' || !email.includes('@')) throw new RelationError('invalid_email', 'Give an e-mail address.');
    const [target] = await this.db.query<{ id: string }>('select id from users where email = $1', [email.trim().toLowerCase()]);
    if (!target) {
      throw new RelationError('no_account', 'Nobody with that e-mail has signed in to the hub yet. Send them an invitation link instead.', 404);
    }
    await this.requireOrgMember(personKey(target.id), key);
    const { relation } = await this.relations.propose({
      kind: 'member_of',
      from: personKey(target.id),
      to: key,
      side: 'to',
      actor: { type: 'user', user },
      terms: { role: r },
    });
    return relation;
  }

  /**
   * Links one of the person's agents to a group. An admin's link is active at
   * once; a member's waits for an admin. Linking to a team links to its
   * organization too.
   */
  async linkAgent(user: User, key: string, agentId: unknown): Promise<Relation> {
    const group = await this.get(key);
    if (!group) throw new RelationError('not_found', 'No such group.', 404);
    if (typeof agentId !== 'string') throw new RelationError('invalid_agent', 'Pick one of your agents.');
    const [agent] = await this.db.query<{ id: string }>('select id from agents where id = $1 and owner_id = $2 and revoked_at is null', [
      agentId,
      user.id,
    ]);
    if (!agent) throw new RelationError('not_yours', 'Pick one of your own agents.', 403);
    if (!(await this.canView(user, key))) throw new RelationError('not_member', 'Join the group before you link agents to it.', 403);
    const actor = { type: 'user' as const, user };
    if (group.kind === 'team') {
      const orgKey = `org:${group.org_id}`;
      if (!(await this.relations.groupsOf(agentKey(agent.id))).includes(orgKey)) {
        await this.relations.propose({ kind: 'member_of', from: agentKey(agent.id), to: orgKey, side: 'from', actor });
      }
    }
    const { relation } = await this.relations.propose({ kind: 'member_of', from: agentKey(agent.id), to: key, side: 'from', actor });
    return relation;
  }

  async members(key: string) {
    const rows = await this.relations.members(key);
    const info = await this.parties.describe(rows.map((r) => r.from_party));
    return rows
      .filter((r) => info.has(r.from_party))
      .map((r) => ({
        membership: r.id,
        state: r.state,
        role: r.from_party.startsWith('person:') ? (r.terms.role ?? 'member') : null,
        proposed_by: r.proposed_by === r.to_party ? 'group' : 'member',
        since: r.decided_at ?? r.created_at,
        party: info.get(r.from_party)!,
      }));
  }

  private role(role: unknown): Role {
    if (role === undefined || role === null || role === '') return 'member';
    if (typeof role !== 'string' || !ROLES.includes(role as Role)) throw new RelationError('invalid_role', `Role must be one of ${ROLES.join(', ')}.`);
    return role as Role;
  }

  // ---- invitation links ----------------------------------------------------

  async createInvite(user: User, key: string, role: unknown) {
    await this.requireAdmin(user, key);
    const r = this.role(role);
    if (r !== 'member' && (await this.relations.roleIn(user.id, key)) !== 'owner') {
      throw new RelationError('not_yours', 'Only an owner can invite owners and admins.', 403);
    }
    const raw = newOpaque();
    const id = newId('inv');
    const parsed = parseKey(key)!;
    await this.db.query('insert into invites (id, group_id, token_hash, role, created_by, expires_at) values ($1, $2, $3, $4, $5, $6)', [
      id,
      parsed.id,
      sha256(raw),
      r,
      user.id,
      new Date(Date.now() + INVITE_DAYS * 24 * 60 * 60 * 1000),
    ]);
    return { id, token: raw, role: r };
  }

  async listInvites(key: string) {
    const parsed = parseKey(key);
    return this.db.query<{ id: string; role: Role; created_at: Date; expires_at: Date; uses: number; created_by: string }>(
      'select id, role, created_at, expires_at, uses, created_by from invites where group_id = $1 and revoked_at is null and expires_at > now() order by created_at desc',
      [parsed?.id],
    );
  }

  async revokeInvite(user: User, key: string, inviteId: string) {
    await this.requireAdmin(user, key);
    await this.db.query('update invites set revoked_at = now() where id = $1 and group_id = $2', [inviteId, parseKey(key)!.id]);
  }

  private async findInvite(raw: string) {
    const [row] = await this.db.query<{ id: string; group_id: string; role: Role; expires_at: Date; revoked_at: Date | null }>(
      'select id, group_id, role, expires_at, revoked_at from invites where token_hash = $1',
      [sha256(raw)],
    );
    if (!row || row.revoked_at || row.expires_at.getTime() <= Date.now()) return undefined;
    const [group] = await this.db.query<Group>('select * from groups where id = $1', [row.group_id]);
    return group ? { invite: row, group } : undefined;
  }

  async previewInvite(raw: string, user: User | undefined) {
    const found = await this.findInvite(raw);
    if (!found) return undefined;
    const key = groupKey(found.group);
    const org = found.group.org_id ? await this.get(`org:${found.group.org_id}`) : undefined;
    return {
      group: { key, kind: found.group.kind, name: found.group.name, id: this.parties.publicId(found.group.kind, found.group.handle) },
      org: org ? { key: groupKey(org), name: org.name } : null,
      role: found.invite.role,
      expires_at: found.invite.expires_at,
      already_member: user ? (await this.relations.directRole(user.id, key)) !== null : false,
      needs_org: user && org ? !(await this.relations.groupsOf(personKey(user.id))).includes(groupKey(org)) : false,
    };
  }

  /** Opening a link an admin made counts as the person accepting (spec 02, 2.10). */
  async acceptInvite(raw: string, user: User): Promise<Group> {
    const found = await this.findInvite(raw);
    if (!found) throw new RelationError('invalid_invite', 'This invitation expired or was withdrawn. Ask for a new one.', 404);
    const key = groupKey(found.group);
    await this.requireOrgMember(personKey(user.id), key);
    if ((await this.relations.directRole(user.id, key)) === null) {
      await this.relations.grantMembership(personKey(user.id), key, found.invite.role, { type: 'user', user }, 'joined with an invitation link');
      await this.db.query('update invites set uses = uses + 1 where id = $1', [found.invite.id]);
    }
    return found.group;
  }
}
