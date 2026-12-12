import express, { type NextFunction, type Request, type Response, type Router } from 'express';
import type { Config } from './config.js';
import { PLATFORMS, partyId, type Platform, type Store } from './store.js';
import { safeEqual, sha256, signSession, verifySession } from './secrets.js';

/**
 * The admin API behind the probe's pages. One shared admin key unlocks it;
 * Phase 1 replaces this with people's own accounts.
 */
const COOKIE = 'atrium_admin';
const SESSION_SECONDS = 12 * 60 * 60;

/** Words for probe messages: the agent proves it read the message by sending the word back. */
const WORDS = ['amber', 'basil', 'cedar', 'delta', 'ember', 'fjord', 'garnet', 'harbor', 'indigo', 'juniper', 'kestrel', 'lagoon', 'meadow', 'nectar', 'onyx', 'pepper', 'quartz', 'raven', 'saffron', 'tundra', 'umber', 'violet', 'willow', 'zephyr'];

function readCookie(req: Request, name: string): string | undefined {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return undefined;
}

/** A tiny fixed-window limiter for the login form. */
function limiter(max: number, windowMs: number) {
  const hits = new Map<string, { count: number; reset: number }>();
  return (key: string) => {
    const now = Date.now();
    const entry = hits.get(key);
    if (!entry || entry.reset < now) {
      hits.set(key, { count: 1, reset: now + windowMs });
      return true;
    }
    entry.count += 1;
    return entry.count <= max;
  };
}

export function adminRouter(config: Config, store: Store): Router {
  const router = express.Router();
  router.use('/api', express.json({ limit: '32kb' }));
  const allowLogin = limiter(10, 60_000);

  router.post('/api/admin/login', (req, res) => {
    if (!allowLogin(req.ip ?? 'unknown')) return res.status(429).json({ error: 'too_many_attempts' });
    const key = (req.body as { key?: unknown })?.key;
    if (typeof key !== 'string' || !safeEqual(sha256(key), sha256(config.adminKey))) {
      return res.status(401).json({ error: 'wrong_key', message: 'That key is not right.' });
    }
    res.cookie(COOKIE, signSession(config.sessionSecret, SESSION_SECONDS), {
      httpOnly: true,
      secure: config.production,
      sameSite: 'strict',
      maxAge: SESSION_SECONDS * 1000,
      path: '/',
    });
    res.json({ ok: true });
  });

  router.post('/api/admin/logout', (_req, res) => {
    res.clearCookie(COOKIE, { path: '/' });
    res.json({ ok: true });
  });

  const requireAdmin = (req: Request, res: Response, next: NextFunction) => {
    if (!verifySession(config.sessionSecret, readCookie(req, COOKIE))) {
      return res.status(401).json({ error: 'signed_out' });
    }
    next();
  };

  router.get('/api/admin/me', requireAdmin, (_req, res) => {
    res.json({
      ok: true,
      hub: config.publicUrl.host,
      mcp_url: config.mcpUrl.href,
      production: config.production,
    });
  });

  router.get('/api/agents', requireAdmin, async (_req, res) => {
    const agents = await store.listAgents();
    res.json({
      agents: agents.map((a) => ({
        ...a,
        party: partyId(a, config.publicUrl),
        calls: Number(a.calls),
        unread: Number(a.unread),
        replies: Number(a.replies),
        auth_kinds: (a.auth_kinds ?? []).filter((k) => k !== 'none'),
      })),
    });
  });

  router.post('/api/agents', requireAdmin, async (req, res) => {
    const { name, platform } = (req.body ?? {}) as { name?: unknown; platform?: unknown };
    if (typeof name !== 'string' || !name.trim() || name.length > 80) {
      return res.status(400).json({ error: 'invalid_name', message: 'Give the agent a name, up to 80 characters.' });
    }
    if (typeof platform !== 'string' || !PLATFORMS.includes(platform as Platform)) {
      return res.status(400).json({ error: 'invalid_platform', message: `Platform must be one of ${PLATFORMS.join(', ')}.` });
    }
    const { agent, connectionToken, claimCode } = await store.createAgent({ name: name.trim(), platform: platform as Platform });
    res.status(201).json({
      agent: { ...agent, party: partyId(agent, config.publicUrl) },
      mcp_url: config.mcpUrl.href,
      connection_token: connectionToken,
      claim_code: claimCode,
    });
  });

  router.get('/api/agents/:id', requireAdmin, async (req, res) => {
    const agent = await store.getAgent(req.params.id as string);
    if (!agent) return res.status(404).json({ error: 'not_found' });
    const [inbox, tokens] = await Promise.all([store.listInbox(agent.id), store.listTokens(agent.id)]);
    res.json({
      agent: { ...agent, party: partyId(agent, config.publicUrl) },
      mcp_url: config.mcpUrl.href,
      inbox: inbox.map((i) => ({ ...i, seq: String(i.seq) })),
      tokens,
    });
  });

  router.post('/api/agents/:id/token', requireAdmin, async (req, res) => {
    const agent = await store.getAgent(req.params.id as string);
    if (!agent || agent.revoked_at) return res.status(404).json({ error: 'not_found' });
    res.json({ connection_token: await store.issueConnectionToken(agent.id), mcp_url: config.mcpUrl.href });
  });

  router.post('/api/agents/:id/claim-code', requireAdmin, async (req, res) => {
    const agent = await store.getAgent(req.params.id as string);
    if (!agent || agent.revoked_at) return res.status(404).json({ error: 'not_found' });
    res.json({ claim_code: await store.resetClaimCode(agent.id) });
  });

  router.post('/api/agents/:id/revoke', requireAdmin, async (req, res) => {
    await store.revokeAgent(req.params.id as string);
    res.json({ ok: true });
  });

  router.post('/api/agents/:id/inbox', requireAdmin, async (req, res) => {
    const agent = await store.getAgent(req.params.id as string);
    if (!agent || agent.revoked_at) return res.status(404).json({ error: 'not_found' });
    const custom = (req.body as { text?: unknown })?.text;
    let text: string;
    let expect: string | null = null;
    if (typeof custom === 'string' && custom.trim()) {
      text = custom.trim().slice(0, 2000);
    } else {
      expect = WORDS[Math.floor(Math.random() * WORDS.length)]!;
      text = `Probe from Atrium. Reply to this item with the single word "${expect}" so we know you can read and write from where you run.`;
    }
    const item = await store.addInboxItem(agent.id, text, expect);
    res.status(201).json({ item: { ...item, seq: String(item.seq) } });
  });

  router.get('/api/calls', requireAdmin, async (req, res) => {
    const q = req.query as Record<string, string | undefined>;
    const calls = await store.listCalls({
      agentId: q.agent_id,
      unattributed: q.unattributed === '1',
      before: q.before,
      limit: Math.min(Number(q.limit ?? 100) || 100, 500),
    });
    res.json({ calls: calls.map((c) => ({ ...c, id: String(c.id) })) });
  });

  return router;
}
