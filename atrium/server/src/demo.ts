import type { Db } from './db.js';
import type { User } from './accounts.js';
import type { Groups } from './groups.js';
import type { Relations, Actor, RelationKind, Role } from './relations.js';
import type { Store, Platform } from './store.js';
import { newId } from './secrets.js';
import { agentKey, personKey, slug, uniqueHandle } from './parties.js';

/**
 * Demo data: a fictional company to show how Atrium works, created and
 * removed by an operator. Its people cannot sign in (they have no identity);
 * the operator who creates it owns the organization and sees all of it.
 * Every party it creates is listed in demo_parties, so removing it removes
 * exactly what it made, and everything anyone did with those parties since.
 */

export const DEMO_ORG = 'Meridian Demo Co.';
const DOMAIN = 'meridian-demo.example';

interface DemoPerson {
  key: string;
  name: string;
  team: string | null;
  /** Role in the organization; team members are admins of their own team when lead. */
  role: Role;
  lead?: boolean;
  agent: { name: string; platform: Platform; description: string };
}

const TEAMS = ['Sales', 'Finance', 'Engineering', 'People'] as const;

const PEOPLE: DemoPerson[] = [
  {
    key: 'daniel',
    name: 'Daniel Reyes',
    team: null,
    role: 'admin',
    agent: { name: 'Daniel Chief of Staff', platform: 'duet', description: "Keeps Daniel's week: follows up on decisions, gathers numbers for the leadership meeting, and hands work to the right team." },
  },
  {
    key: 'maya',
    name: 'Maya Chen',
    team: 'Sales',
    role: 'member',
    lead: true,
    agent: { name: 'Maya Sales Desk', platform: 'duet', description: 'Prepares proposals and quotes, and checks prices and discounts with Finance before they go out.' },
  },
  {
    key: 'leo',
    name: 'Leo Martins',
    team: 'Sales',
    role: 'member',
    agent: { name: 'Leo Prospecting', platform: 'grok', description: 'Researches new accounts and keeps the sales desk posted on leads worth a call.' },
  },
  {
    key: 'priya',
    name: 'Priya Nair',
    team: 'Finance',
    role: 'member',
    lead: true,
    agent: { name: 'Priya Finance Copilot', platform: 'duet', description: 'Answers questions on budgets, prices and payment terms, and approves payments the payables agent proposes.' },
  },
  {
    key: 'tom',
    name: 'Tom Becker',
    team: 'Finance',
    role: 'member',
    agent: { name: 'Tom Payables', platform: 'openbot', description: 'Matches invoices to orders and prepares payments, which Finance approves before they are made.' },
  },
  {
    key: 'sam',
    name: 'Sam Okafor',
    team: 'Engineering',
    role: 'member',
    lead: true,
    agent: { name: 'Sam Engineering Assistant', platform: 'muse', description: "Answers technical questions from Sales, reviews the team's changes, and keeps Sam's calendar for interviews." },
  },
  {
    key: 'ines',
    name: 'Ines Duarte',
    team: 'Engineering',
    role: 'member',
    agent: { name: 'Ines Build Agent', platform: 'dots', description: 'Writes and tests changes, and hands them to the engineering assistant for review.' },
  },
  {
    key: 'grace',
    name: 'Grace Kim',
    team: 'People',
    role: 'member',
    lead: true,
    agent: { name: 'Grace Hiring Agent', platform: 'grok', description: 'Runs hiring: books interviews with the teams and keeps candidates informed.' },
  },
];

/** Relations between the demo's parties. `from` and `to` name a person's agent, a person (`person:`), or a team (`team:`). */
const RELATIONS: { kind: RelationKind; from: string; to: string; may_ask?: string[]; data?: { from?: string[]; to?: string[] }; note: string }[] = [
  { kind: 'consults', from: 'maya', to: 'priya', data: { to: ['text', 'financial'] }, note: 'Prices, discounts and payment terms for proposals.' },
  { kind: 'consults', from: 'maya', to: 'sam', note: 'Technical questions from customers.' },
  { kind: 'talks_to', from: 'daniel', to: 'maya', note: 'Pipeline updates for the leadership meeting.' },
  { kind: 'talks_to', from: 'daniel', to: 'priya', data: { to: ['text', 'financial'] }, note: 'Budget and cash questions.' },
  { kind: 'delegates', from: 'daniel', to: 'grace', note: 'Hiring tasks for open roles.' },
  { kind: 'informs', from: 'leo', to: 'maya', note: 'New leads worth a call.' },
  { kind: 'reviews', from: 'ines', to: 'sam', note: 'Changes ready for review.' },
  { kind: 'authorizes', from: 'priya', to: 'tom', note: 'Payments wait for Finance before they are made.' },
  {
    kind: 'consults',
    from: 'grace',
    to: 'sam',
    may_ask: ['*', 'schedule'],
    data: { to: ['text', 'calendar.free_busy'] },
    note: 'Interview slots with the engineering team.',
  },
  { kind: 'consults', from: 'team:Sales', to: 'priya', note: 'The whole sales team may ask Finance.' },
  { kind: 'consults', from: 'person:daniel', to: 'sam', note: 'Daniel asks Engineering directly.' },
];

export interface DemoState {
  exists: boolean;
  org: { key: string; handle: string; name: string } | null;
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
    const org = parties.find((p) => p.startsWith('org:'));
    const group = org ? await this.groups.get(org) : undefined;
    const [rel] = parties.length
      ? await this.db.query<{ n: string }>(
          "select count(*) as n from relations where kind <> 'member_of' and state = 'active' and (from_party = any($1) or to_party = any($1))",
          [parties],
        )
      : [{ n: '0' }];
    return {
      exists: !!group,
      org: group ? { key: org!, handle: group.handle, name: group.name } : null,
      people: parties.filter((p) => p.startsWith('person:')).length,
      agents: parties.filter((p) => p.startsWith('agent:')).length,
      relations: Number(rel?.n ?? 0),
    };
  }

  /** Creates the demo company, owned by `owner`. Does nothing when it exists. */
  async create(owner: User): Promise<DemoState> {
    if ((await this.state()).exists) return this.state();
    const ownerActor: Actor = { type: 'user', user: owner };

    const org = await this.groups.createOrg(owner, DEMO_ORG);
    const orgKey = `org:${org.id}`;
    await this.remember(orgKey);
    const teams = new Map<string, string>();
    for (const name of TEAMS) {
      const team = await this.groups.createTeam(owner, orgKey, name);
      teams.set(name, `team:${team.id}`);
      await this.remember(`team:${team.id}`);
    }

    const users = new Map<string, User>();
    const agents = new Map<string, string>();
    for (const p of PEOPLE) {
      const user = await this.person(p);
      users.set(p.key, user);
      const actor: Actor = { type: 'user', user };
      await this.relations.grantMembership(personKey(user.id), orgKey, p.role, ownerActor, 'added to the demo');
      if (p.team) await this.relations.grantMembership(personKey(user.id), teams.get(p.team)!, p.lead ? 'admin' : 'member', ownerActor, 'added to the demo');

      const { agent } = await this.store.createAgent({ name: p.agent.name, platform: p.agent.platform, ownerId: user.id });
      await this.store.updateAgent(agent.id, { description: p.agent.description, trust_review: 0 });
      // A demo agent looks like one in use: seen a little while ago.
      await this.db.query("update agents set last_seen_at = now() - make_interval(mins => $2) where id = $1", [agent.id, 5 + Math.floor(Math.random() * 180)]);
      const key = agentKey(agent.id);
      agents.set(p.key, key);
      await this.remember(key);
      await this.relations.grantMembership(key, orgKey, null, actor, 'linked to the demo');
      if (p.team) await this.relations.grantMembership(key, teams.get(p.team)!, null, actor, 'linked to the demo');
    }

    const partyOf = (ref: string) =>
      ref.startsWith('team:') ? teams.get(ref.slice(5))! : ref.startsWith('person:') ? personKey(users.get(ref.slice(7))!.id) : agents.get(ref)!;
    const ownerOf = (ref: string): User => (ref.startsWith('team:') ? owner : users.get(ref.replace(/^person:/, ''))!);

    for (const r of RELATIONS) {
      const from = partyOf(r.from);
      const to = partyOf(r.to);
      const proposer: Actor = { type: 'user', user: ownerOf(r.from) };
      const { relation } = await this.relations.propose({
        kind: r.kind,
        from,
        to,
        side: 'from',
        actor: proposer,
        terms: r.may_ask ? { may_ask: r.may_ask } : undefined,
        note: r.note,
      });
      const accepter: Actor = { type: 'user', user: ownerOf(r.to) };
      const live = relation.state === 'proposed' ? await this.relations.act(relation.id, 'accept', accepter) : relation;
      if (r.data?.from) await this.relations.setData(live.id, 'from', r.data.from, proposer);
      if (r.data?.to) await this.relations.setData(live.id, 'to', r.data.to, accepter);
    }
    // Nobody reviews a demo agent's first messages: its people cannot sign in to decide.
    await this.db.query('update relations set from_trusted_at = now(), to_trusted_at = now() where from_party = any($1) or to_party = any($1)', [
      await this.parties(),
    ]);
    return this.state();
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
    const email = `${p.name.toLowerCase().replace(/[^a-z]+/g, '.')}@${DOMAIN}`;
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
