import type { Db } from './db.js';
import type { User } from './accounts.js';
import { newId, newOpaque, sha256 } from './secrets.js';
import { agentKey, parseKey, personKey, slug, uniqueHandle, type Parties } from './parties.js';
import { RelationError, ROLES, type Relation, type Relations, type Role } from './relations.js';

/**
 * Organizations and teams (spec 01, 1.8). A group is a party; its members are
 * the persons and agents holding an active `member_of` relation with it.
 * Teams live inside one organization, and their members must belong to it.
 */
export const INVITE_DAYS = 7;

export interface Group {
  id: string;
  kind: 'org' | 'team';
  handle: string;
  name: string;
  org_id: string | null;
  created_by: string;
  created_at: Date;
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

  // ---- members -------------------------------------------------------------

  /** Proposes membership to a person with an account. They accept in Atrium. */
  async addPerson(user: User, key: string, email: unknown, role: unknown): Promise<Relation> {
    await this.requireAdmin(user, key);
    const r = this.role(role);
    if (r !== 'member' && (await this.relations.roleIn(user.id, key)) !== 'owner') {
      throw new RelationError('not_yours', 'Only an owner can make owners and admins.', 403);
    }
    if (typeof email !== 'string' || !email.includes('@')) throw new RelationError('invalid_email', 'Give an e-mail address.');
    const [target] = await this.db.query<{ id: string }>('select id from users where email = $1', [email.trim().toLowerCase()]);
    if (!target) {
      throw new RelationError('no_account', 'Nobody with that e-mail has signed in to Atrium yet. Send them an invitation link instead.', 404);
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
