import type { Db } from './db.js';
import type { User } from './accounts.js';
import type { Groups } from './groups.js';
import type { Relations, Actor } from './relations.js';
import type { Store } from './store.js';
import { newId } from './secrets.js';
import { agentKey, personKey, slug, uniqueHandle } from './parties.js';
import { DEMO_ORGS, DEMO_PEOPLE, DEMO_RELATIONS, INDEPENDENT_DOMAIN, type DemoPerson } from './demo-network.js';

/**
 * Demo data: fictional organizations to show how Beings works, created and
 * removed by an operator. A company, its supplier, its law firm, a clinic
 * and a recruiting agency, with teams, people with an agent each, three
 * people on their own, and relations of every kind within and between them
 * (demo-network.ts). Its people cannot sign in (they have no identity); the
 * operator who creates it owns the organizations and sees all of it. Every
 * party it creates is listed in demo_parties, so removing it removes exactly
 * what it made, and everything anyone did with those parties since.
 */

export const DEMO_ORG = DEMO_ORGS[0]!.name;

export interface DemoState {
  exists: boolean;
  /** The first organization, the company the others work with. */
  org: { key: string; handle: string; name: string } | null;
  orgs: { key: string; handle: string; name: string }[];
  teams: number;
  people: number;
  agents: number;
  relations: number;
}

export class Demo {
  constructor(
    private readonly db: Db,
    private readonly store: Store,
    private readonly groups: Groups,
    private readonly relations: Relations,
  ) {}

  async state(): Promise<DemoState> {
    const parties = await this.parties();
    const orgs = [];
    for (const key of parties.filter((p) => p.startsWith('org:'))) {
      const group = await this.groups.get(key);
      if (group) orgs.push({ key, handle: group.handle, name: group.name });
    }
    const [rel] = parties.length
      ? await this.db.query<{ n: string }>(
          "select count(*) as n from relations where kind <> 'member_of' and state = 'active' and (from_party = any($1) or to_party = any($1))",
          [parties],
        )
      : [{ n: '0' }];
    return {
      exists: orgs.length > 0,
      org: orgs[0] ?? null,
      orgs,
      teams: parties.filter((p) => p.startsWith('team:')).length,
      people: parties.filter((p) => p.startsWith('person:')).length,
      agents: parties.filter((p) => p.startsWith('agent:')).length,
      relations: Number(rel?.n ?? 0),
    };
  }

  /** Creates the demo network, owned by `owner`. Does nothing when it exists. */
  async create(owner: User): Promise<DemoState> {
    if ((await this.state()).exists) return this.state();
    const ownerActor: Actor = { type: 'user', user: owner };

    const orgs = new Map<string, string>();
    const teams = new Map<string, string>();
    for (const o of DEMO_ORGS) {
      const org = await this.groups.createOrg(owner, o.name);
      const orgKey = `org:${org.id}`;
      orgs.set(o.code, orgKey);
      await this.remember(orgKey);
      for (const name of o.teams) {
        const team = await this.groups.createTeam(owner, orgKey, name);
        teams.set(`${o.code}/${name}`, `team:${team.id}`);
        await this.remember(`team:${team.id}`);
      }
    }

    const users = new Map<string, User>();
    const agents = new Map<string, string>();
    for (const p of DEMO_PEOPLE) {
      const user = await this.person(p);
      users.set(p.key, user);
      const actor: Actor = { type: 'user', user };
      const orgKey = p.org ? orgs.get(p.org)! : null;
      const teamKey = p.org && p.team ? teams.get(`${p.org}/${p.team}`)! : null;
      if (orgKey) await this.relations.grantMembership(personKey(user.id), orgKey, p.role ?? 'member', ownerActor, 'added to the demo');
      if (teamKey) await this.relations.grantMembership(personKey(user.id), teamKey, p.lead ? 'admin' : 'member', ownerActor, 'added to the demo');

      const { agent } = await this.store.createAgent({ name: p.agent.name, platform: p.agent.platform, ownerId: user.id });
      await this.store.updateAgent(agent.id, { description: p.agent.description, trust_review: 0 });
      // A demo agent looks like one in use: seen a little while ago.
      await this.db.query("update agents set last_seen_at = now() - make_interval(mins => $2) where id = $1", [agent.id, 5 + Math.floor(Math.random() * 180)]);
      const key = agentKey(agent.id);
      agents.set(p.key, key);
      await this.remember(key);
      if (orgKey) await this.relations.grantMembership(key, orgKey, null, actor, 'linked to the demo');
      if (teamKey) await this.relations.grantMembership(key, teamKey, null, actor, 'linked to the demo');
    }

    const partyOf = (ref: string) =>
      ref.startsWith('team:')
        ? teams.get(ref.slice(5))!
        : ref.startsWith('org:')
          ? orgs.get(ref.slice(4))!
          : ref.startsWith('person:')
            ? personKey(users.get(ref.slice(7))!.id)
            : agents.get(ref)!;
    const ownerOf = (ref: string): User => (ref.startsWith('team:') || ref.startsWith('org:') ? owner : users.get(ref.replace(/^person:/, ''))!);

    for (const r of DEMO_RELATIONS) {
      const from = partyOf(r.from);
      const to = partyOf(r.to);
      const proposer: Actor = { type: 'user', user: ownerOf(r.from) };
      const terms = r.may_ask ? { may_ask: r.may_ask } : undefined;
      const { relation } = await this.relations.propose({ kind: r.kind, from, to, side: 'from', actor: proposer, terms, note: r.note });
      const accepter: Actor = { type: 'user', user: ownerOf(r.to) };
      const live = relation.state === 'proposed' ? await this.relations.act(relation.id, 'accept', accepter) : relation;
      // The receiving side allows its writes always, as after "Always" in Needs you.
      if (r.always && r.may_ask) await this.relations.setAsks(live.id, 'from', { may_ask: r.may_ask }, accepter);
      if (r.data?.from) await this.relations.setData(live.id, 'from', r.data.from, proposer);
      if (r.data?.to) await this.relations.setData(live.id, 'to', r.data.to, accepter);
    }
    // Nobody reviews a demo agent's first messages: its people cannot sign in to decide.
    await this.db.query('update relations set from_trusted_at = now(), to_trusted_at = now() where from_party = any($1) or to_party = any($1)', [
      await this.parties(),
    ]);
    return this.state();
  }

  /** The parties the demo made, by their key in demo-network.ts: agents by person key, people as `person:<key>`. */
  async directory(): Promise<Map<string, string>> {
    const out = new Map<string, string>();
    const parties = new Set(await this.parties());
    for (const p of DEMO_PEOPLE) {
      const [user] = await this.db.query<{ id: string }>('select id from users where email = $1', [emailOf(p)]);
      if (!user || !parties.has(personKey(user.id))) continue;
      out.set(`person:${p.key}`, personKey(user.id));
      const [agent] = await this.db.query<{ id: string }>('select id from agents where owner_id = $1 and name = $2', [user.id, p.agent.name]);
      if (agent) out.set(p.key, agentKey(agent.id));
    }
    return out;
  }

  /** Removes everything the demo made, and whatever anyone did with it since. */
  async remove(): Promise<DemoState> {
    const keys = await this.parties();
    if (!keys.length) return this.state();
    const ids = (prefix: string) => keys.filter((k) => k.startsWith(prefix)).map((k) => k.slice(k.indexOf(':') + 1));
    const userIds = ids('person:');
    const agentIds = ids('agent:');
    const groupIds = [...ids('team:'), ...ids('org:')];
    const q = (sql: string, params: unknown[]) => this.db.query(sql, params);

    const relIds = (await this.db.query<{ id: string }>('select id from relations where from_party = any($1) or to_party = any($1)', [keys])).map((r) => r.id);
    const taskIds = (
      await this.db.query<{ id: string }>(
        'select id from tasks where from_party = any($1) or to_party = any($1) or via = any($1) or relation_id = any($2)',
        [keys, relIds],
      )
    ).map((r) => r.id);
    const seqs = (await this.db.query<{ seq: string }>('select seq from relation_events where relation_id = any($1)', [relIds])).map((r) => String(r.seq));

    await q(
      `delete from mailbox where agent_id = any($1)
         or ref in (select id from messages where task_id = any($2))
         or (type = 'proposal' and ref = any($3))
         or (type = 'relation_event' and ref = any($4))`,
      [agentIds, taskIds, relIds, seqs],
    );
    await q('delete from checks where task_id = any($1) or from_party = any($2) or to_party = any($2) or relation_id = any($3)', [taskIds, keys, relIds]);
    await q('delete from messages where task_id = any($1)', [taskIds]);
    await q('delete from tasks where id = any($1)', [taskIds]);
    await q('delete from relation_events where relation_id = any($1)', [relIds]);
    await q('delete from relations where id = any($1)', [relIds]);

    await q('delete from routine_access where party = any($1)', [keys]);
    await q('delete from network_positions where party = any($1) or user_id = any($2)', [keys, userIds]);
    for (const table of ['tokens', 'oauth_codes', 'inbox_items', 'replies', 'agent_webhooks', 'routine_grants', 'calls']) {
      await q(`delete from ${table} where agent_id = any($1)`, [agentIds]);
    }
    await q('delete from agents where id = any($1)', [agentIds]);
    await q('delete from invites where group_id = any($1)', [groupIds]);
    await q("delete from groups where id = any($1) and kind = 'team'", [groupIds]);
    await q('delete from groups where id = any($1)', [groupIds]);
    await q('delete from sessions where user_id = any($1)', [userIds]);
    await q('delete from identities where user_id = any($1)', [userIds]);
    await q('delete from routines where owner_id = any($1)', [userIds]);
    await q('delete from users where id = any($1)', [userIds]);
    await q('delete from demo_parties where party = any($1)', [keys]);
    return this.state();
  }

  private async person(p: DemoPerson): Promise<User> {
    const id = newId('usr');
    const handle = await uniqueHandle(this.db, 'users', slug(`${p.key}-demo`, 'person'));
    const email = emailOf(p);
    await this.db.query('insert into users (id, handle, name, email) values ($1, $2, $3, $4) on conflict do nothing', [id, handle, p.name, email]);
    const [user] = await this.db.query<User>('select * from users where email = $1', [email]);
    await this.remember(personKey(user!.id));
    return user!;
  }

  private async remember(party: string) {
    await this.db.query('insert into demo_parties (party) values ($1) on conflict do nothing', [party]);
  }

  private async parties(): Promise<string[]> {
    return (await this.db.query<{ party: string }>('select party from demo_parties order by created_at')).map((r) => r.party);
  }
}

/** A demo person's e-mail: at their organization's domain, or a personal one. */
function emailOf(p: DemoPerson): string {
  const domain = p.org ? DEMO_ORGS.find((o) => o.code === p.org)!.domain : INDEPENDENT_DOMAIN;
  return `${p.name.toLowerCase().replace(/[^a-z]+/g, '.')}@${domain}`;
}
