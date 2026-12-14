import express, { type NextFunction, type Request, type Response, type Router } from 'express';
import { MAX_TRUST_REVIEW, type Config } from './config.js';
import { agentMcpUrl } from './oauth.js';
import type { User } from './accounts.js';
import type { Demo } from './demo.js';
import type { Auth } from './auth.js';
import { PLATFORMS, VISIBILITIES, partyId, type Platform, type Store, type Visibility } from './store.js';
import { agentKey, personKey, type Parties, type PartyInfo } from './parties.js';
import { ACTIONS, MAX_DAYS, PROPOSABLE_KINDS, RelationError, type Action, type Relation, type Relations } from './relations.js';
import { groupKey, profileOf, type Group, type Groups } from './groups.js';
import { MAX_TEXT, type Held, type Messages, type Task } from './messages.js';
import { LISTING_KINDS, askList, dataAllowed, expand, isPurpose, parseLimit, PURPOSES, type Side } from './purposes.js';
import type { Accounts } from './accounts.js';
import type { Checks } from './checks.js';
import type { Network } from './network.js';
import type { Webhooks } from './webhooks.js';
import type { Routines } from './routines.js';
import type { A2aAgents } from './a2a.js';
import type { A2aInbound } from './a2a-inbound.js';
import { say } from './i18n.js';

/**
 * The JSON API behind Atrium's pages. Every route needs a signed-in person,
 * except the preview of an invitation link. A person sees and changes only
 * what they act for: themself, their agents and the groups they run.
 */
export interface Hub {
  config: Config;
  store: Store;
  accounts: Accounts;
  parties: Parties;
  relations: Relations;
  groups: Groups;
  messages: Messages;
  checks: Checks;
  network: Network;
  webhooks: Webhooks;
  routines: Routines;
  a2a: A2aAgents;
  a2aInbound: A2aInbound;
  auth: Auth;
  demo: Demo;
}

/** Words for probes: the agent proves it read the message by sending the word back. */
const WORDS = ['amber', 'basil', 'cedar', 'delta', 'ember', 'fjord', 'garnet', 'harbor', 'indigo', 'juniper', 'kestrel', 'lagoon', 'meadow', 'nectar', 'onyx', 'pepper', 'quartz', 'raven', 'saffron', 'tundra', 'umber', 'violet', 'willow', 'zephyr'];

const me = (res: Response) => res.locals.user as User;
const fail = (code: string, message: string, status = 400) => new RelationError(code, message, status);
/** The reasons a check gives, kept as one text with "; " between them, each in the person's language. */
const reasonsFor = (req: Request, reason: string | null | undefined) => (reason ? reason.split('; ').map((r) => say(req, r)) : []);
/** How a routine or a webhook last failed, in the person's language. */
const sayFailure = <T extends { last_error: string | null }>(req: Request, view: T): T => ({ ...view, last_error: view.last_error && say(req, view.last_error) });
const sayRuns = <T extends { last_error: string | null; runs: { error: string | null }[] }>(req: Request, view: T): T => ({
  ...sayFailure(req, view),
  runs: view.runs.map((run) => ({ ...run, error: run.error && say(req, run.error) })),
});
/** Why a message just sent waits, in the person's language. */
const explainHeld = (req: Request, held: Held | null) => held && { ...held, reasons: held.reasons.map((r) => say(req, r)) };

export function apiRouter(hub: Hub): Router {
  const { config, store, accounts, parties, relations, groups, messages, checks, network, webhooks, routines, a2a, a2aInbound, auth, demo } = hub;
  const router = express.Router();
  router.use('/api', auth.checkOrigin, express.json({ limit: '32kb' }));

  // ---- helpers ---------------------------------------------------------------

  async function ownAgent(user: User, id: string, opts: { operator?: boolean } = {}) {
    const agent = await store.getAgent(id);
    if (!agent) throw fail('not_found', 'No such agent.', 404);
    if (agent.owner_id === user.id) return agent;
    if (opts.operator && auth.isOperator(user)) return agent;
    throw fail('not_found', 'No such agent.', 404);
  }

  /** What the caller typed for a party: a key, a public id, or the e-mail of a person with an account. */
  async function resolveParty(input: unknown): Promise<string> {
    if (typeof input !== 'string' || !input.trim()) throw fail('invalid_party', 'Say who the relation is with.');
    const text = input.trim();
    if (/^[^:\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) {
      const user = await accounts.findByEmail(text);
      if (!user) throw fail('no_account', 'Nobody with that e-mail has signed in to Atrium yet. Ask them to sign in first.', 404);
      return personKey(user.id);
    }
    const key = await parties.resolve(text);
    if (!key) throw fail('unknown_party', 'That party does not exist on this hub.', 404);
    return key;
  }

  async function renderRelations(rows: Relation[], user: User) {
    const mine = new Set(await relations.controlledBy(user));
    const info = await parties.describe(rows.flatMap((r) => [r.from_party, r.to_party]));
    return rows
      .filter((r) => info.has(r.from_party) && info.has(r.to_party))
      .map((r) => {
        const asked = r.proposed_by === r.from_party ? r.to_party : r.from_party;
        const either = mine.has(r.from_party) || mine.has(r.to_party);
        const can: Action[] = [];
        if (r.state === 'proposed') {
          if (mine.has(asked)) can.push('accept', 'reject');
          if (mine.has(r.proposed_by)) can.push('withdraw');
        } else if (r.state === 'active' && either) {
          if (r.kind !== 'member_of') can.push('suspend');
          can.push('revoke');
        } else if (r.state === 'suspended') {
          if (r.suspended_by && mine.has(r.suspended_by)) can.push('resume');
          if (either) can.push('revoke');
        }
        return {
          id: r.id,
          kind: r.kind,
          state: r.state,
          from: info.get(r.from_party)!,
          to: info.get(r.to_party)!,
          proposed_by: r.proposed_by === r.from_party ? 'from' : 'to',
          terms: r.terms,
          asks: { from: expand(askList(r.kind, r.terms, 'from')), to: expand(askList(r.kind, r.terms, 'to')) },
          edit_asks: {
            from: LISTING_KINDS.includes(r.kind as never) && (r.state === 'active' || r.state === 'suspended') && mine.has(r.to_party),
            to: r.kind === 'talks_to' && (r.state === 'active' || r.state === 'suspended') && mine.has(r.from_party),
          },
          // What may leave each side (spec 02, 2.3); the side whose data it is lets more out.
          data: { from: dataAllowed(r.terms, 'from'), to: dataAllowed(r.terms, 'to') },
          edit_data: {
            from: ['proposed', 'active', 'suspended'].includes(r.state) && mine.has(r.from_party),
            to: ['proposed', 'active', 'suspended'].includes(r.state) && mine.has(r.to_party),
          },
          note: r.note,
          created_at: r.created_at,
          decided_at: r.decided_at,
          valid_until: r.valid_until,
          signed: false,
          can,
        };
      });
  }

  async function renderTasks(rows: (Task & { last_text?: string | null; last_from?: string | null; last_at?: Date | null; count?: string })[], user: User) {
    const mine = new Set(await relations.controlledBy(user));
    const info = await parties.describe(rows.flatMap((t) => [t.from_party, t.to_party, ...(t.via ? [t.via] : []), ...(t.origin ?? []).map((h) => h.party)]));
    return rows.map((t) => ({
      id: t.id,
      state: t.state,
      from: info.get(t.from_party) ?? null,
      to: info.get(t.to_party) ?? null,
      via: t.via ? (info.get(t.via) ?? null) : null,
      relation: t.relation_id,
      purpose: t.purpose,
      decision: t.decision ?? null,
      origin: (t.origin ?? []).map((h) => ({ act: h.act, party: info.get(h.party) ?? null, at: h.at })),
      awaiting: t.awaiting ?? null,
      expect: t.expect,
      created_at: t.created_at,
      updated_at: t.updated_at,
      last_text: t.last_text ?? null,
      last_from: t.last_from ?? null,
      last_at: t.last_at ?? null,
      count: Number(t.count ?? 0),
      direction: mine.has(t.from_party) ? 'sent' : 'received',
    }));
  }

  const renderGroup = (g: Group) => ({
    key: groupKey(g),
    id: g.id,
    party: parties.publicId(g.kind, g.handle),
    kind: g.kind,
    name: g.name,
    handle: g.handle,
    org_id: g.org_id,
    public_visibility: g.public_visibility,
  });

  // ---- agents ----------------------------------------------------------------

  router.get('/api/agents', auth.requireUser, async (_req, res) => {
    const user = me(res);
    const summarize = (rows: Awaited<ReturnType<Store['listAgents']>>) =>
      rows.map((a) => ({
        ...a,
        key: agentKey(a.id),
        party: partyId(a, config.publicUrl),
        calls: Number(a.calls),
        unread: Number(a.unread),
        open_tasks: Number(a.open_tasks),
        auth_kinds: (a.auth_kinds ?? []).filter((k) => k !== 'none'),
      }));
    res.json({
      agents: summarize(await store.listAgents({ ownerId: user.id })),
      unowned: auth.isOperator(user) ? summarize(await store.listAgents({ unowned: true })) : [],
    });
  });

  router.post('/api/agents', auth.requireUser, async (req, res) => {
    const { name, platform, description } = (req.body ?? {}) as Record<string, unknown>;
    if (typeof name !== 'string' || !name.trim() || name.length > 80) throw fail('invalid_name', 'Give the agent a name, up to 80 characters.');
    if (typeof platform !== 'string' || !PLATFORMS.includes(platform as Platform)) {
      throw fail('invalid_platform', `Platform must be one of ${PLATFORMS.join(', ')}.`);
    }
    const { agent, connectionToken } = await store.createAgent({ name: name.trim(), platform: platform as Platform, ownerId: me(res).id });
    const saved = typeof description === 'string' && description.trim() ? await store.updateAgent(agent.id, { description: description.trim().slice(0, 500) }) : agent;
    res.status(201).json({
      agent: { ...saved, key: agentKey(agent.id), party: partyId(agent, config.publicUrl) },
      mcp_url: agentMcpUrl(config, agent.id),
      connection_token: connectionToken,
    });
  });

  router.get('/api/agents/:id', auth.requireUser, async (req, res) => {
    const user = me(res);
    const agent = await ownAgent(user, req.params.id as string, { operator: true });
    const key = agentKey(agent.id);
    const groupKeys = await relations.groupsOf(key);
    const [tokens, direct, memberships, viaGroups, owner] = await Promise.all([
      store.listTokens(agent.id),
      relations.involving([key]),
      relations.involving([key], { kinds: ['member_of'], states: ['active', 'proposed'] }),
      groupKeys.length ? relations.involving(groupKeys) : Promise.resolve([]),
      agent.owner_id ? parties.describeOne(personKey(agent.owner_id)) : Promise.resolve(undefined),
    ]);
    res.json({
      agent: { ...agent, key, party: partyId(agent, config.publicUrl) },
      owner: owner ?? null,
      mine: agent.owner_id === user.id,
      mcp_url: agentMcpUrl(config, agent.id),
      tokens,
      relations: await renderRelations(direct, user),
      memberships: await renderRelations(memberships, user),
      via_groups: await renderRelations(viaGroups.filter((r) => r.state === 'active'), user),
      inbox: await messages.inboxSummary(agent.id),
      webhook: await webhookFor(req, agent.id),
      endpoint: await endpointFor(req, agent.id),
      /** Where agents that speak A2A reach this one, through Atrium. */
      a2a: { card_url: a2aInbound.cardUrlOf(agent), url: a2aInbound.endpointOf(agent) },
      /** What a null trust_review means: Atrium's default number of first messages to review. */
      trust_review_default: config.trustReview,
    });
  });

  // ---- cloud routines ------------------------------------------------------------------

  router.get('/api/routines', auth.requireUser, async (req, res) => {
    const user = me(res);
    const mine = (await routines.listFor(user.id)).map((r) => sayRuns(req, r));
    res.json({ routines: mine, shared: await routines.sharedWith(user.id), secrets: !!config.secretsKey });
  });

  router.post('/api/routines', auth.requireUser, async (req, res) => {
    res.status(201).json({ routine: sayFailure(req, await routines.create(me(res).id, (req.body ?? {}) as Record<string, unknown>)) });
  });

  router.patch('/api/routines/:id', auth.requireUser, async (req, res) => {
    res.json({ routine: sayFailure(req, await routines.update(me(res).id, req.params.id as string, (req.body ?? {}) as Record<string, unknown>)) });
  });

  router.delete('/api/routines/:id', auth.requireUser, async (req, res) => {
    await routines.remove(me(res).id, req.params.id as string);
    res.json({ removed: true });
  });

  /** Who may start a routine: an agent, a person, an organization or a team (`party` is its key). */
  router.put('/api/routines/:id/access', auth.requireUser, async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const party = (await parties.resolve(String(body.party ?? ''))) ?? String(body.party ?? '');
    await routines.grant(me(res).id, req.params.id as string, party, body.per_day);
    res.json({ ok: true });
  });

  router.delete('/api/routines/:id/access', auth.requireUser, async (req, res) => {
    const party = String((req.body ?? {}).party ?? req.query.party ?? '');
    res.json({ removed: await routines.revoke(me(res).id, req.params.id as string, party) });
  });

  // The earlier routes, for an agent only.
  router.put('/api/routines/:id/agents/:agentId', auth.requireUser, async (req, res) => {
    await routines.grant(me(res).id, req.params.id as string, agentKey(req.params.agentId as string), (req.body ?? {}).per_day);
    res.json({ ok: true });
  });

  router.delete('/api/routines/:id/agents/:agentId', auth.requireUser, async (req, res) => {
    res.json({ removed: await routines.revoke(me(res).id, req.params.id as string, agentKey(req.params.agentId as string)) });
  });

  router.post('/api/routines/:id/run', auth.requireUser, async (req, res) => {
    res.status(201).json(await routines.run(req.params.id as string, { userId: me(res).id }, (req.body ?? {}).text));
  });

  // ---- an agent's wake webhook ----------------------------------------------------

  async function webhookFor(req: Request, agentId: string) {
    const webhook = await webhooks.get(agentId);
    return webhook && sayFailure(req, webhook);
  }

  router.get('/api/agents/:id/webhook', auth.requireUser, async (req, res) => {
    const agent = await ownAgent(me(res), req.params.id as string, { operator: true });
    res.json({ webhook: await webhookFor(req, agent.id), secrets: !!config.secretsKey });
  });

  router.put('/api/agents/:id/webhook', auth.requireUser, async (req, res) => {
    const agent = await ownAgent(me(res), req.params.id as string);
    if (agent.revoked_at) throw fail('revoked', 'This agent was revoked.', 409);
    res.json({ webhook: sayFailure(req, await webhooks.save(agent.id, (req.body ?? {}) as Record<string, unknown>)) });
  });

  router.delete('/api/agents/:id/webhook', auth.requireUser, async (req, res) => {
    const agent = await ownAgent(me(res), req.params.id as string);
    res.json({ removed: await webhooks.remove(agent.id) });
  });

  router.post('/api/agents/:id/webhook/test', auth.requireUser, async (req, res) => {
    const agent = await ownAgent(me(res), req.params.id as string);
    const result = await webhooks.test(agent.id);
    res.json({ result: { ...result, error: result.error && say(req, result.error) }, webhook: await webhookFor(req, agent.id) });
  });

  // ---- an outside A2A agent's endpoint ---------------------------------------------

  async function endpointFor(req: Request, agentId: string) {
    const endpoint = await a2a.get(agentId);
    return endpoint && sayFailure(req, endpoint);
  }

  async function editableAgent(user: User, id: string) {
    const agent = await ownAgent(user, id);
    if (agent.revoked_at) throw fail('revoked', 'This agent was revoked.', 409);
    return agent;
  }

  router.get('/api/agents/:id/endpoint', auth.requireUser, async (req, res) => {
    const agent = await ownAgent(me(res), req.params.id as string, { operator: true });
    res.json({ endpoint: await endpointFor(req, agent.id), secrets: !!config.secretsKey, claim_prefix: a2a.claimFor('') });
  });

  router.put('/api/agents/:id/endpoint', auth.requireUser, async (req, res) => {
    const agent = await editableAgent(me(res), req.params.id as string);
    const { endpoint, claim } = await a2a.save(agent.id, (req.body ?? {}) as Record<string, unknown>);
    res.json({ endpoint: sayFailure(req, endpoint), claim });
  });

  router.patch('/api/agents/:id/endpoint', auth.requireUser, async (req, res) => {
    const agent = await editableAgent(me(res), req.params.id as string);
    const { enabled } = (req.body ?? {}) as Record<string, unknown>;
    if (typeof enabled !== 'boolean') throw fail('invalid_endpoint', 'Say whether delivery is on: enabled is true or false.');
    res.json({ endpoint: sayFailure(req, await a2a.setEnabled(agent.id, enabled)) });
  });

  router.post('/api/agents/:id/endpoint/verify', auth.requireUser, async (req, res) => {
    const agent = await editableAgent(me(res), req.params.id as string);
    res.json({ endpoint: sayFailure(req, await a2a.verify(agent.id)) });
  });

  router.post('/api/agents/:id/endpoint/claim', auth.requireUser, async (req, res) => {
    const agent = await editableAgent(me(res), req.params.id as string);
    const { endpoint, claim } = await a2a.newClaim(agent.id);
    res.json({ endpoint: sayFailure(req, endpoint), claim });
  });

  router.delete('/api/agents/:id/endpoint', auth.requireUser, async (req, res) => {
    const agent = await ownAgent(me(res), req.params.id as string);
    res.json({ removed: await a2a.remove(agent.id) });
  });

  router.patch('/api/agents/:id', auth.requireUser, async (req, res) => {
    const agent = await ownAgent(me(res), req.params.id as string);
    const { name, description, public_visibility, trust_review } = (req.body ?? {}) as Record<string, unknown>;
    if (trust_review !== undefined && trust_review !== null && (!Number.isInteger(trust_review) || (trust_review as number) < 0 || (trust_review as number) > MAX_TRUST_REVIEW)) {
      throw fail('invalid_trust_review', `Review between 0 and ${MAX_TRUST_REVIEW} first messages, or null for Atrium's default.`);
    }
    if (name !== undefined && (typeof name !== 'string' || !name.trim() || name.length > 80)) throw fail('invalid_name', 'Give the agent a name, up to 80 characters.');
    if (description !== undefined && description !== null && (typeof description !== 'string' || description.length > 500)) {
      throw fail('invalid_description', 'The description takes up to 500 characters.');
    }
    if (public_visibility !== undefined && !VISIBILITIES.includes(public_visibility as Visibility)) {
      throw fail('invalid_visibility', `Visibility is one of ${VISIBILITIES.join(', ')}.`);
    }
    const updated = await store.updateAgent(agent.id, {
      name: typeof name === 'string' ? name.trim() : undefined,
      description: description === undefined ? undefined : typeof description === 'string' && description.trim() ? description.trim() : null,
      public_visibility: public_visibility as Visibility | undefined,
      trust_review: trust_review as number | null | undefined,
    });
    res.json({ agent: updated });
  });

  router.post('/api/agents/:id/token', auth.requireUser, async (req, res) => {
    const agent = await ownAgent(me(res), req.params.id as string);
    if (agent.revoked_at) throw fail('revoked', 'This agent was revoked.', 409);
    res.json({ connection_token: await store.issueConnectionToken(agent.id), mcp_url: agentMcpUrl(config, agent.id) });
  });

  router.post('/api/agents/:id/revoke', auth.requireUser, async (req, res) => {
    const agent = await ownAgent(me(res), req.params.id as string, { operator: true });
    await store.revokeAgent(agent.id);
    res.json({ ok: true });
  });

  router.post('/api/agents/:id/adopt', auth.requireOperator, async (req, res) => {
    if (!(await store.adoptAgent(req.params.id as string, me(res).id))) throw fail('not_unowned', 'That agent already has an owner.', 409);
    res.json({ agent: await store.getAgent(req.params.id as string) });
  });

  /** A probe is a message from the owner with a word the agent must send back. */
  router.post('/api/agents/:id/probe', auth.requireUser, async (req, res) => {
    const user = me(res);
    const agent = await ownAgent(user, req.params.id as string);
    const expect = WORDS[Math.floor(Math.random() * WORDS.length)]!;
    const text = `Probe from Atrium. Reply to this task with the single word "${expect}" so your owner knows you can read and answer from where you run.`;
    const { task } = await messages.send({ from: personKey(user.id), to: agentKey(agent.id), text, purpose: 'ask', expect });
    res.status(201).json({ task_id: task.id, expect });
  });

  /** What an agent was asked and asked for, by purpose, and what the hub decided (spec 08, 8.6). */
  router.get('/api/agents/:id/activity', auth.requireUser, async (req, res) => {
    const agent = await ownAgent(me(res), req.params.id as string, { operator: true });
    const key = agentKey(agent.id);
    const before = typeof req.query.before === 'string' ? req.query.before : undefined;
    const rows = await checks.involving([key], { before, limit: 100 });
    const info = await parties.describe(rows.flatMap((c) => [c.from_party, c.to_party, ...(c.via ? [c.via] : []), ...(c.resolved_by ? [c.resolved_by] : [])]));
    res.json({
      purposes: PURPOSES,
      summary: await checks.summary(key, 30),
      checks: rows.map((c) => ({
        id: c.id,
        seq: String(c.seq),
        at: c.created_at,
        direction: c.direction,
        incoming: c.to_party === key,
        from: info.get(c.from_party) ?? null,
        to: info.get(c.to_party) ?? null,
        via: c.via ? (info.get(c.via) ?? null) : null,
        task_id: c.task_id,
        purpose: c.purpose,
        inferred: c.inferred,
        needs: c.needs,
        decision: c.decision,
        code: c.code,
        reason: c.reason ? reasonsFor(req, c.reason).join('; ') : null,
        signals: c.signals.map((sig) => say(req, sig.label)),
        model: c.model,
        resolution: c.resolution,
        resolved_by: c.resolved_by ? (info.get(c.resolved_by) ?? null) : null,
        resolved_at: c.resolved_at,
      })),
    });
  });

  // ---- demo data (operators) ------------------------------------------------

  function requireOperator(user: User) {
    if (!auth.isOperator(user)) throw fail('forbidden', 'Only operators manage demo data.', 403);
  }

  router.get('/api/demo', auth.requireUser, async (_req, res) => {
    requireOperator(me(res));
    res.json(await demo.state());
  });

  /** Creates the demo company, owned by the operator who asks. Asking again changes nothing. */
  router.post('/api/demo', auth.requireUser, async (_req, res) => {
    const user = me(res);
    requireOperator(user);
    res.json(await demo.create(user));
  });

  router.delete('/api/demo', auth.requireUser, async (_req, res) => {
    requireOperator(me(res));
    res.json(await demo.remove());
  });

  router.get('/api/calls', auth.requireUser, async (req, res) => {
    const user = me(res);
    const q = req.query as Record<string, string | undefined>;
    if (!auth.isOperator(user)) {
      if (!q.agent_id) throw fail('forbidden', 'Only operators see every call.', 403);
      await ownAgent(user, q.agent_id);
    }
    const calls = await store.listCalls({
      agentId: q.agent_id,
      unattributed: q.unattributed === '1' && auth.isOperator(user),
      before: q.before,
      limit: Math.min(Number(q.limit ?? 100) || 100, 500),
    });
    res.json({ calls: calls.map((c) => ({ ...c, id: String(c.id) })) });
  });

  // ---- organizations and teams ------------------------------------------------

  router.get('/api/groups', auth.requireUser, async (_req, res) => {
    const list = await groups.listFor(me(res));
    res.json({ groups: list.map((g) => ({ ...renderGroup(g.group), role: g.role })) });
  });

  router.post('/api/orgs', auth.requireUser, async (req, res) => {
    const group = await groups.createOrg(me(res), (req.body ?? {}).name);
    res.status(201).json({ group: renderGroup(group) });
  });

  async function groupById(id: string) {
    const org = await groups.get(`org:${id}`);
    const found = org ?? (await groups.get(`team:${id}`));
    if (!found) throw fail('not_found', 'No such group.', 404);
    return found;
  }

  router.get('/api/groups/:id', auth.requireUser, async (req, res) => {
    const user = me(res);
    const group = await groupById(req.params.id as string);
    const key = groupKey(group);
    const role = await relations.roleIn(user.id, key);
    if (!role) throw fail('not_found', 'No such group.', 404);
    const admin = role === 'owner' || role === 'admin';
    const orgKey = group.kind === 'org' ? key : `org:${group.org_id}`;
    const [org, teams, members, invites, rels] = await Promise.all([
      groups.get(orgKey),
      groups.teams(orgKey),
      groups.members(key),
      admin ? groups.listInvites(key) : Promise.resolve([]),
      relations.involving([key]),
    ]);
    const myTeams = new Set(await relations.groupsOf(personKey(user.id)));
    res.json({
      group: renderGroup(group),
      profile: group.kind === 'org' ? profileOf(group) : null,
      org: org ? renderGroup(org) : null,
      role,
      teams: teams.map((t) => ({ ...renderGroup(t), member: myTeams.has(groupKey(t)) })),
      members: members.filter((m) => m.state === 'active' || admin || m.party.key === personKey(user.id) || m.party.owner === personKey(user.id)),
      invites: invites.map((i) => ({ id: i.id, role: i.role, created_at: i.created_at, expires_at: i.expires_at, uses: i.uses })),
      relations: await renderRelations(rels, user),
    });
  });

  /** An organization's name, public profile and visibility. */
  router.patch('/api/groups/:id', auth.requireUser, async (req, res) => {
    const group = await groupById(req.params.id as string);
    const updated = await groups.updateProfile(me(res), groupKey(group), (req.body ?? {}) as Record<string, unknown>);
    res.json({ group: renderGroup(updated), profile: profileOf(updated) });
  });

  router.post('/api/groups/:id/teams', auth.requireUser, async (req, res) => {
    const org = await groupById(req.params.id as string);
    const team = await groups.createTeam(me(res), groupKey(org), (req.body ?? {}).name);
    res.status(201).json({ group: renderGroup(team) });
  });

  router.post('/api/groups/:id/members', auth.requireUser, async (req, res) => {
    const group = await groupById(req.params.id as string);
    const { email, role } = (req.body ?? {}) as Record<string, unknown>;
    const relation = await groups.addPerson(me(res), groupKey(group), email, role);
    res.status(201).json({ relation: (await renderRelations([relation], me(res)))[0] });
  });

  router.post('/api/groups/:id/agents', auth.requireUser, async (req, res) => {
    const group = await groupById(req.params.id as string);
    const relation = await groups.linkAgent(me(res), groupKey(group), (req.body ?? {}).agent_id);
    res.status(201).json({ relation: (await renderRelations([relation], me(res)))[0] });
  });

  router.patch('/api/memberships/:id', auth.requireUser, async (req, res) => {
    const relation = await relations.setRole(req.params.id as string, (req.body ?? {}).role, me(res));
    res.json({ relation: (await renderRelations([relation], me(res)))[0] });
  });

  router.post('/api/groups/:id/invites', auth.requireUser, async (req, res) => {
    const group = await groupById(req.params.id as string);
    const invite = await groups.createInvite(me(res), groupKey(group), (req.body ?? {}).role);
    res.status(201).json({ ...invite, url: new URL(`/invite/${invite.token}`, config.publicUrl).href });
  });

  router.delete('/api/groups/:id/invites/:invite', auth.requireUser, async (req, res) => {
    const group = await groupById(req.params.id as string);
    await groups.revokeInvite(me(res), groupKey(group), req.params.invite as string);
    res.json({ ok: true });
  });

  router.get('/api/invites/:token', async (req, res) => {
    const preview = await groups.previewInvite(req.params.token as string, await auth.user(req));
    if (!preview) throw fail('invalid_invite', 'This invitation expired or was withdrawn. Ask for a new one.', 404);
    res.json({ ...preview, signed_in: !!(await auth.user(req)) });
  });

  router.post('/api/invites/:token/accept', auth.requireUser, async (req, res) => {
    const group = await groups.acceptInvite(req.params.token as string, me(res));
    res.json({ group: renderGroup(group) });
  });

  // ---- relations ---------------------------------------------------------------

  router.get('/api/relations', auth.requireUser, async (_req, res) => {
    const user = me(res);
    const rows = await relations.involving(await relations.controlledBy(user));
    res.json({ relations: await renderRelations(rows, user) });
  });

  router.post('/api/relations', auth.requireUser, async (req, res) => {
    const user = me(res);
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (!PROPOSABLE_KINDS.includes(body.kind as never)) throw fail('invalid_kind', `Kind is one of ${PROPOSABLE_KINDS.join(', ')}.`);
    const from = await resolveParty(body.from);
    const to = await resolveParty(body.to);
    const actor = { type: 'user' as const, user };
    const side = (await relations.controls(actor, from)) ? 'from' : (await relations.controls(actor, to)) ? 'to' : undefined;
    if (!side) throw fail('not_yours', 'One side of the relation must be you, one of your agents, or a group you run.', 403);
    const days = body.valid_days === undefined ? undefined : Number(body.valid_days);
    if (days !== undefined && !(days >= 1 && days <= MAX_DAYS)) throw fail('invalid_days', `A relation lasts 1 to ${MAX_DAYS} days.`);
    const { relation, created } = await relations.propose({
      kind: body.kind as (typeof PROPOSABLE_KINDS)[number],
      from,
      to,
      side,
      actor,
      note: typeof body.note === 'string' ? body.note : null,
      validDays: days,
      terms: body.may_ask === undefined ? undefined : { may_ask: body.may_ask as string[] },
    });
    res.status(created ? 201 : 200).json({ relation: (await renderRelations([relation], user))[0], created });
  });

  router.post('/api/relations/:id/:action', auth.requireUser, async (req, res) => {
    const action = req.params.action as Action;
    if (!ACTIONS.includes(action)) throw fail('invalid_action', `Action is one of ${ACTIONS.join(', ')}.`);
    const relation = await relations.act(req.params.id as string, action, { type: 'user', user: me(res) }, (req.body ?? {}).note ?? null);
    res.json({ relation: (await renderRelations([relation], me(res)))[0] });
  });

  /** What one side may ask under a relation, with limits per purpose (spec 02, 2.12). */
  router.put('/api/relations/:id/asks', auth.requireUser, async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const side = body.side === 'to' ? 'to' : 'from';
    const limits: Record<string, ReturnType<typeof parseLimit>> = {};
    if (body.limits && typeof body.limits === 'object') {
      for (const [p, l] of Object.entries(body.limits as Record<string, unknown>)) {
        if (!isPurpose(p)) throw fail('invalid_terms', `Unknown purpose ${p.slice(0, 40)}.`);
        limits[p] = parseLimit(l);
      }
    }
    const relation = await relations.setAsks(req.params.id as string, side as Side, { may_ask: body.may_ask, limits }, { type: 'user', user: me(res) });
    res.json({ relation: (await renderRelations([relation], me(res)))[0] });
  });

  /** What data may leave one side of a relation (spec 02, 2.3). */
  router.put('/api/relations/:id/data', auth.requireUser, async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const side = body.side === 'to' ? 'to' : 'from';
    const relation = await relations.setData(req.params.id as string, side as Side, body.data_classes, { type: 'user', user: me(res) });
    res.json({ relation: (await renderRelations([relation], me(res)))[0] });
  });

  /** Proposals to answer, and messages held for this person (spec 02, 2.12). */
  router.get('/api/approvals', auth.requireUser, async (req, res) => {
    const user = me(res);
    res.json({ approvals: await renderRelations(await relations.waitingFor(user), user), held: await renderHeld(user, req) });
  });

  async function renderHeld(user: User, req: Request) {
    const rows = await messages.heldFor(user);
    const info = await parties.describe(rows.flatMap((m) => [m.from_party, m.t_from, m.t_to, ...(m.via ? [m.via] : [])]));
    const checksOf = await checks.forMessages(rows.map((m) => m.id));
    return rows.map((m) => {
      const check = checksOf.get(m.id);
      const request = m.from_party === m.t_from;
      const needs = check?.needs ?? [];
      // Data classes the sending side's person may let out; writes the receiving side's may allow.
      const share = needs.filter((n) => !isPurpose(n));
      const grant = needs.filter((n) => isPurpose(n));
      return {
        id: m.id,
        task_id: m.task_id,
        kind: request ? 'request' : 'answer',
        from: info.get(m.from_party) ?? null,
        to: info.get(request ? m.t_to : m.t_from) ?? null,
        via: m.via ? (info.get(m.via) ?? null) : null,
        purpose: m.purpose ?? m.t_purpose,
        inferred: check?.inferred ?? [],
        needs,
        reasons: reasonsFor(req, check?.reason),
        signals: (check?.signals ?? []).map((sig) => say(req, sig.label)),
        text: m.text,
        created_at: m.created_at,
        share,
        grant,
        /** Whose side this person is on: the side the message leaves (its data), or the side it goes to. */
        side: m.hold_for === info.get(m.from_party)?.owner ? 'sending' : 'receiving',
        /** One of the first messages its agent sends under this relation: Trust ends that review. */
        trust_period: check?.trust_period ?? false,
        options: [
          'once',
          ...(share.length || (request && grant.length) ? ['always'] : []),
          ...(check?.trust_period ? ['trust'] : []),
          'decline',
        ],
      };
    });
  }

  router.post('/api/held/:id', auth.requireUser, async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const decision = body.decision;
    if (decision !== 'once' && decision !== 'always' && decision !== 'trust' && decision !== 'decline') {
      throw fail('invalid_decision', 'Decide once, always, trust or decline.');
    }
    res.json(await messages.decide(req.params.id as string, decision, me(res), parseLimit(body.limit)));
  });

  // ---- directory -------------------------------------------------------------

  router.get('/api/directory', auth.requireUser, async (req, res) => {
    const user = me(res);
    const viewer = personKey(user.id);
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const ids = await relations.visibleAgents(viewer);
    const info = await parties.describe([...ids].map(agentKey));
    const agents = await Promise.all([...ids].map((id) => store.getAgent(id)));
    const own = agents.filter((a) => a?.owner_id === user.id).map((a) => agentKey(a!.id));
    const mine = await relations.involving([viewer, ...(await relations.groupsOf(viewer)), ...own]);
    const owners = await parties.describe(agents.flatMap((a) => (a?.owner_id ? [personKey(a.owner_id)] : [])));
    const out = [];
    for (const a of agents) {
      if (!a) continue;
      const key = agentKey(a.id);
      const text = `${a.name} ${a.handle} ${a.description ?? ''} ${a.platform}`.toLowerCase();
      if (q && !text.includes(q)) continue;
      const party = info.get(key)!;
      const rel = a.owner_id === user.id ? undefined : mine.find((r) => r.from_party === key || r.to_party === key);
      out.push({
        ...party,
        description: a.description,
        public_visibility: a.owner_id === user.id ? a.public_visibility : undefined,
        owner_name: a.owner_id ? (owners.get(personKey(a.owner_id))?.name ?? null) : null,
        mine: a.owner_id === user.id,
        can_message: !!(await messages.permission(viewer, party)),
        purposes: await messages.purposesFor(viewer, key),
        relation: rel ? { id: rel.id, kind: rel.kind, state: rel.state } : null,
      });
    }
    out.sort((x, y) => Number(y.mine) - Number(x.mine) || x.name.localeCompare(y.name));
    res.json({ agents: out, orgs: await directoryOrgs(viewer, q) });
  });

  /** Organizations the person finds, with their profile and the agents of each they can see. */
  async function directoryOrgs(viewer: string, q: string) {
    const [found, memberOf] = await Promise.all([groups.findOrgs(viewer, q), relations.groupsOf(viewer)]);
    const out = [];
    for (const org of found) {
      const key = groupKey(org);
      const ids = await groups.visibleAgentsOf(key, viewer);
      const info = await parties.describe(ids.map(agentKey));
      const member = memberOf.includes(key);
      out.push({
        key,
        id: org.id,
        party: parties.publicId('org', org.handle),
        name: org.name,
        handle: org.handle,
        member,
        public_visibility: member ? org.public_visibility : undefined,
        profile: profileOf(org),
        agents: ids.map((id) => info.get(agentKey(id))).filter(Boolean) as PartyInfo[],
      });
    }
    return out;
  }

  /** Who a person can share with or connect to: people in their groups, their groups, and agents they can see. */
  router.get('/api/share-targets', auth.requireUser, async (_req, res) => {
    const user = me(res);
    const viewer = personKey(user.id);
    const [people, myGroups, agentIds] = await Promise.all([relations.peopleNear(user.id), groups.listFor(user), relations.visibleAgents(viewer)]);
    const info = await parties.describe([...people, ...[...agentIds].map(agentKey)]);
    res.json({
      people: people.map((k) => info.get(k)).filter(Boolean) as PartyInfo[],
      groups: myGroups.map((g) => ({ ...renderGroup(g.group), role: g.role })),
      agents: [...agentIds].map((id) => info.get(agentKey(id))).filter(Boolean) as PartyInfo[],
    });
  });

  // ---- network -----------------------------------------------------------------

  /** One person's network: the parties around them and the relations between them. */
  router.get('/api/network', auth.requireUser, async (_req, res) => {
    const user = me(res);
    const view = await network.of(user);
    const rendered = new Map((await renderRelations(view.edges.flatMap((e) => (e.relation ? [e.relation] : [])), user)).map((r) => [r.id, r]));
    res.json({
      me: view.me,
      nodes: view.nodes,
      edges: view.edges.map(({ relation, ...e }) => ({ ...e, relation: relation ? (rendered.get(relation.id) ?? null) : null })),
      positions: view.positions,
    });
  });

  /** Where the person put the cards on their network. */
  router.put('/api/network/positions', auth.requireUser, async (req, res) => {
    res.json({ saved: await network.savePositions(me(res).id, (req.body ?? {}).positions) });
  });

  // ---- conversations -----------------------------------------------------------

  router.get('/api/conversations', auth.requireUser, async (req, res) => {
    const user = me(res);
    let keys = await relations.controlledBy(user);
    keys = keys.filter((k) => k.startsWith('person:') || k.startsWith('agent:'));
    if (typeof req.query.agent === 'string') keys = keys.filter((k) => k === agentKey(req.query.agent as string));
    res.json({ conversations: await renderTasks(await messages.conversations(keys), user) });
  });

  router.post('/api/conversations', auth.requireUser, async (req, res) => {
    const user = me(res);
    const { to, text, purpose } = (req.body ?? {}) as Record<string, unknown>;
    if (typeof text !== 'string' || !text.trim() || text.length > MAX_TEXT) throw fail('invalid_text', `Write a message of up to ${MAX_TEXT} characters.`);
    const target = await resolveParty(to);
    const { task, held } = await messages.send({ from: personKey(user.id), to: target, text, purpose: typeof purpose === 'string' ? purpose : 'ask' });
    res.status(201).json({ conversation: (await renderTasks([task], user))[0], held: explainHeld(req, held) });
  });

  async function visibleTask(user: User, id: string) {
    const task = await messages.getTask(id);
    if (!task) throw fail('not_found', 'No such conversation.', 404);
    const mine = new Set(await relations.controlledBy(user));
    if (!mine.has(task.from_party) && !mine.has(task.to_party)) throw fail('not_found', 'No such conversation.', 404);
    return task;
  }

  router.get('/api/conversations/:id', auth.requireUser, async (req, res) => {
    const user = me(res);
    const task = await visibleTask(user, req.params.id as string);
    const msgs = await messages.messagesOf(task.id);
    const info = await parties.describe(msgs.flatMap((m) => [m.from_party, ...(m.approved_by ? [m.approved_by] : [])]));
    const checksOf = await checks.forMessages(msgs.map((m) => m.id));
    const mine = new Set(await relations.controlledBy(user));
    const visible = msgs.filter((m) => m.status === 'delivered' || mine.has(m.from_party) || m.hold_for === personKey(user.id));
    res.json({
      conversation: (await renderTasks([task], user))[0],
      can_write: task.from_party === personKey(user.id) && task.state !== 'canceled' && !task.decision,
      purposes: task.from_party === personKey(user.id) ? await messages.purposesFor(task.from_party, task.to_party) : null,
      messages: visible.map((m) => {
        const check = checksOf.get(m.id);
        return {
          id: m.id,
          from: info.get(m.from_party) ?? null,
          text: m.text,
          state: m.state,
          status: m.status,
          purpose: m.purpose,
          decision: m.decision ?? null,
          inferred: check?.inferred ?? [],
          held_because: m.status === 'held' ? reasonsFor(req, check?.reason) : [],
          approved_by: m.approved_by ? (info.get(m.approved_by) ?? null) : null,
          created_at: m.created_at,
        };
      }),
    });
  });

  router.post('/api/conversations/:id/messages', auth.requireUser, async (req, res) => {
    const user = me(res);
    const task = await visibleTask(user, req.params.id as string);
    const { text, purpose } = (req.body ?? {}) as Record<string, unknown>;
    if (typeof text !== 'string' || !text.trim() || text.length > MAX_TEXT) throw fail('invalid_text', `Write a message of up to ${MAX_TEXT} characters.`);
    const { held } = await messages.send({ from: personKey(user.id), taskId: task.id, text, purpose: typeof purpose === 'string' ? purpose : undefined });
    res.status(201).json({ ok: true, held: explainHeld(req, held) });
  });

  router.post('/api/conversations/:id/cancel', auth.requireUser, async (req, res) => {
    const user = me(res);
    const task = await visibleTask(user, req.params.id as string);
    await messages.cancel(task.id, personKey(user.id));
    res.json({ ok: true });
  });

  router.use('/api', (err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (err instanceof RelationError) return res.status(err.status).json({ error: err.code, message: say(req, err.message), ...(err.data ?? {}) });
    next(err);
  });

  return router;
}
