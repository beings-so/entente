import express, { type NextFunction, type Request, type Response } from 'express';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { createMcpHandler, OAuthError, OAuthErrorCode, type OAuthTokenVerifier } from '@modelcontextprotocol/server';
import { requireBearerAuth } from '@modelcontextprotocol/express';
import { toNodeHandler } from '@modelcontextprotocol/node';
import type { Config } from './config.js';
import type { Db } from './db.js';
import { Store } from './store.js';
import { agentMcpUrl, oauthRouter, SCOPE } from './oauth.js';
import { apiRouter, type Hub } from './api.js';
import { Auth, type Fetch } from './auth.js';
import { Accounts } from './accounts.js';
import { Parties } from './parties.js';
import { Relations } from './relations.js';
import { Groups } from './groups.js';
import { Messages } from './messages.js';
import { callLog } from './calllog.js';
import { mcpServerFactory } from './mcp.js';
import { Checks } from './checks.js';
import { Network } from './network.js';
import { Webhooks, type WebhookOptions } from './webhooks.js';
import { Sealer } from './secrets.js';
import { Routines, type RoutineOptions } from './routines.js';
import { A2aAgents, type A2aOptions } from './a2a.js';
import { A2aInbound, a2aInboundRouter, type InboundOptions } from './a2a-inbound.js';
import { Demo } from './demo.js';
import type { ContentScreener } from './screen.js';
import { fetchClientMetadata, type MetadataFetcher } from './cimd.js';

export interface AppOptions {
  /** Replaces the network fetch of client metadata documents (tests). */
  fetchMetadata?: MetadataFetcher;
  /** Replaces the network fetch used to talk to GitHub and Google (tests). */
  fetch?: Fetch;
  /** A model that screens message content (spec 08, 8.2); tests pass a stand-in. */
  screener?: ContentScreener;
  /** Timing of webhook calls (tests shorten it). */
  webhooks?: Pick<WebhookOptions, 'gatherMs' | 'cooldownMs' | 'retryMs' | 'timeoutMs'>;
  /** Where and how routines are started (tests use a stand-in for the routine API). */
  routines?: Pick<RoutineOptions, 'baseUrl' | 'fetch' | 'timeoutMs'>;
  /** Timing of calls to outside A2A agents (tests shorten it). */
  a2a?: Omit<A2aOptions, 'allowPrivate' | 'sealer' | 'publicUrl'>;
  /** Timing of push notifications to A2A callers (tests shorten it). */
  a2aInbound?: Omit<InboundOptions, 'allowPrivate' | 'sealer'>;
}

export function createHub(config: Config, db: Db, options: AppOptions = {}): Hub {
  const store = new Store(db);
  const accounts = new Accounts(db);
  const parties = new Parties(db, config.publicUrl.host);
  const relations = new Relations(db, parties);
  const groups = new Groups(db, relations, parties);
  const checks = new Checks(db);
  const messages = new Messages(db, relations, parties, checks, options.screener, config.trustReview);
  const auth = new Auth(config, accounts, parties, options.fetch);
  const sealer = config.secretsKey ? new Sealer(config.secretsKey) : undefined;
  const routines = new Routines(db, parties, relations, { sealer, ...options.routines });
  const network = new Network(db, relations, groups, parties, routines);
  const webhooks = new Webhooks(db, parties, config.mcpUrl, { allowPrivate: !config.production, sealer, ...options.webhooks });
  const a2a = new A2aAgents(db, parties, messages, relations, { allowPrivate: !config.production, sealer, publicUrl: config.publicUrl, ...options.a2a });
  const a2aInbound = new A2aInbound(db, store, parties, relations, messages, config.publicUrl, { allowPrivate: !config.production, sealer, ...options.a2aInbound });
  messages.onDeliver = (agentId) => {
    webhooks.nudge(agentId);
    a2a.nudge(agentId);
    a2aInbound.nudge(agentId);
  };
  messages.onCancel = (taskId) => void a2a.cancelled(taskId).catch((err) => console.error('a2a cancel', taskId, err));
  const demo = new Demo(db, store, groups, relations);
  return { config, store, accounts, parties, relations, groups, messages, checks, network, webhooks, routines, a2a, a2aInbound, auth, demo };
}

export function createApp(config: Config, db: Db, options: AppOptions = {}) {
  const hub = createHub(config, db, options);
  const { store } = hub;
  const app = express();
  app.disable('x-powered-by');
  if (config.production) app.set('trust proxy', 1);

  // Pages must not be framed (clickjacking on the consent page).
  app.use((_req, res, next) => {
    res.set({
      'X-Frame-Options': 'DENY',
      'Content-Security-Policy': "frame-ancestors 'none'",
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    });
    next();
  });

  app.get('/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Everything an agent or a connector touches is logged.
  const logged = callLog(store);
  app.use(['/mcp', '/oauth', '/.well-known', '/api/consent', '/a'], logged);

  app.use(hub.auth.router());
  app.use(oauthRouter(config, store, options.fetchMetadata ?? fetchClientMetadata, hub.auth));
  app.use(apiRouter(hub));

  // ---- MCP endpoint ------------------------------------------------------

  /** Checks a token. On an agent's own MCP URL (`/mcp/{agent_id}`), only that agent's tokens work. */
  const verifierFor = (resource: URL, agentId?: string): OAuthTokenVerifier => ({
    async verifyAccessToken(token: string) {
      const found = await store.findToken(token, ['connection', 'access']);
      if (!found) throw new OAuthError(OAuthErrorCode.InvalidToken, 'unknown, revoked or expired token');
      if (agentId && found.agent_id !== agentId) throw new OAuthError(OAuthErrorCode.InvalidToken, 'this token belongs to another agent; use that agent\'s own MCP URL');
      return {
        token,
        clientId: found.client_id ?? 'connection-token',
        scopes: [SCOPE],
        expiresAt: Math.floor(found.expires_at.getTime() / 1000),
        resource,
        extra: { agentId: found.agent_id, authKind: found.kind === 'access' ? 'oauth' : 'token' },
      };
    },
  });

  const mcpHandler = createMcpHandler(mcpServerFactory(hub), {
    legacy: 'stateless',
    onerror: (err) => console.error('mcp', err.message),
  });
  const serveMcp = toNodeHandler(mcpHandler, { onerror: (err) => console.error('mcp adapter', err.message) });

  app.all(
    '/mcp',
    express.json({ limit: '1mb' }),
    requireBearerAuth({
      verifier: verifierFor(config.mcpUrl),
      expectedResource: config.mcpUrl,
      resourceMetadataUrl: new URL('/.well-known/oauth-protected-resource/mcp', config.publicUrl).href,
    }),
    (req, res) => serveMcp(req, res, req.body),
  );

  // One agent's own MCP URL: a connector added with it signs in as that agent, without a choice.
  app.all(
    '/mcp/:agentId',
    express.json({ limit: '1mb' }),
    async (req, res, next) => {
      const agentId = req.params.agentId as string;
      const agent = /^agt_[0-9A-Za-z]{16}$/.test(agentId) ? await store.getAgent(agentId) : undefined;
      if (!agent || agent.revoked_at) return res.status(404).json({ error: 'not_found', message: 'No such agent on this hub.' });
      const resource = new URL(agentMcpUrl(config, agent.id));
      requireBearerAuth({
        verifier: verifierFor(resource, agent.id),
        expectedResource: resource,
        resourceMetadataUrl: new URL(`/.well-known/oauth-protected-resource/mcp/${agent.id}`, config.publicUrl).href,
      })(req, res, next);
    },
    (req, res) => serveMcp(req, res, req.body),
  );

  // ---- A2A for hosted agents: their cards and endpoints ----------------------------

  app.use(a2aInboundRouter(hub.a2aInbound, store));

  // ---- Push notifications from outside A2A agents ----------------------------------

  // The token Atrium set in the push config comes as a bearer, or in A2A 0.3's own header.
  // The body is not read: Atrium asks the agent where the task stands, with its own key.
  app.post('/callbacks/a2a/:id', async (req, res) => {
    req.resume();
    const bearer = /^Bearer\s+(\S+)$/i.exec(req.headers.authorization ?? '')?.[1];
    const header = req.headers['x-a2a-notification-token'];
    const token = bearer ?? (typeof header === 'string' ? header.trim() : null);
    const ok = await hub.a2a.pushed(req.params.id, token || null);
    res.status(ok ? 200 : 401).json(ok ? { ok: true } : { error: 'unauthorized' });
  });

  // ---- Web app -----------------------------------------------------------

  const webDir = config.webDir ?? path.resolve(import.meta.dirname, '../../web/dist');
  if (existsSync(webDir)) {
    app.use(express.static(webDir, { index: false, maxAge: '1h' }));
    app.get(/^\/(?!api\/|oauth\/|mcp$|\.well-known\/).*/, (_req, res) => {
      res.set('Cache-Control', 'no-cache').sendFile(path.join(webDir, 'index.html'));
    });
  }

  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error(err);
    if (!res.headersSent) res.status(500).json({ error: 'server_error' });
  });

  return {
    app,
    hub,
    store,
    close: () => {
      hub.webhooks.close();
      hub.a2a.close();
      hub.a2aInbound.close();
      return mcpHandler.close();
    },
  };
}
