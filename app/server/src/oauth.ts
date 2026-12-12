import express, { type Request, type Response, type Router } from 'express';
import type { Config } from './config.js';
import type { ClientMetadata, Store } from './store.js';
import {
  isAllowedRedirectUri,
  isValidMetadataUrl,
  parseClientMetadata,
  redirectUriMatches,
  type MetadataFetcher,
} from './cimd.js';
import { newId, newOpaque, pkceChallenge, safeEqual, sha256 } from './secrets.js';

/**
 * The OAuth 2.1 authorization server that MCP connectors (Claude, ChatGPT and
 * others) use to get an access token for one Atrium agent.
 *
 * - Discovery: RFC 9728 protected resource metadata and RFC 8414 server metadata.
 * - Clients: Client ID Metadata Documents (preferred) and Dynamic Client
 *   Registration (RFC 7591, kept for clients that still use it).
 * - Authorization code with PKCE S256 only. Refresh tokens rotate; reusing an
 *   old one ends the whole family.
 * - Consent: in Phase 0 a person binds the connector to an agent by typing
 *   that agent's claim code. Phase 1 replaces this with sign-in and a choice
 *   among the person's own agents.
 */
export const SCOPE = 'atrium';
const MAX_CLAIM_ATTEMPTS = 5;
const CIMD_CACHE_MS = 60 * 60 * 1000;

export function protectedResourceMetadata(config: Config) {
  return {
    resource: config.mcpUrl.href,
    authorization_servers: [config.publicUrl.origin],
    scopes_supported: [SCOPE],
    bearer_methods_supported: ['header'],
    resource_name: 'Atrium',
  };
}

export function authorizationServerMetadata(config: Config) {
  const base = config.publicUrl.origin;
  return {
    issuer: base,
    authorization_endpoint: `${base}/oauth/authorize`,
    token_endpoint: `${base}/oauth/token`,
    registration_endpoint: `${base}/oauth/register`,
    revocation_endpoint: `${base}/oauth/revoke`,
    response_types_supported: ['code'],
    response_modes_supported: ['query'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none', 'client_secret_post', 'client_secret_basic'],
    revocation_endpoint_auth_methods_supported: ['none', 'client_secret_post', 'client_secret_basic'],
    scopes_supported: [SCOPE],
    client_id_metadata_document_supported: true,
    authorization_response_iss_parameter_supported: true,
  };
}

/** Same resource, ignoring one trailing slash. */
function sameResource(a: string, b: string): boolean {
  const strip = (s: string) => s.replace(/#.*$/, '').replace(/\/$/, '');
  return strip(a) === strip(b);
}

class OAuthFailure extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

export function oauthRouter(config: Config, store: Store, fetchMetadata: MetadataFetcher): Router {
  const router = express.Router();
  const form = express.urlencoded({ extended: false, limit: '16kb' });
  const json = express.json({ limit: '16kb' });

  router.get(['/.well-known/oauth-protected-resource', '/.well-known/oauth-protected-resource/mcp'], (_req, res) => {
    res.json(protectedResourceMetadata(config));
  });
  router.get('/.well-known/oauth-authorization-server', (_req, res) => {
    res.json(authorizationServerMetadata(config));
  });

  /** Loads a client: a registered one, or a metadata document fetched from its URL. */
  async function loadClient(clientId: string): Promise<{ metadata: ClientMetadata; secretHash: string | null } | undefined> {
    const saved = await store.getClient(clientId);
    if (saved?.kind === 'dcr') return { metadata: saved.metadata, secretHash: saved.secret_hash };
    const url = isValidMetadataUrl(clientId);
    if (!url) return undefined;
    if (saved && saved.fetched_at && Date.now() - saved.fetched_at.getTime() < CIMD_CACHE_MS) {
      return { metadata: saved.metadata, secretHash: null };
    }
    const metadata = parseClientMetadata(await fetchMetadata(url), clientId);
    await store.saveClient(clientId, 'cimd', metadata, null);
    return { metadata, secretHash: null };
  }

  // ---- Dynamic Client Registration (RFC 7591) ----------------------------

  router.post('/oauth/register', json, async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const uris = body.redirect_uris;
    if (!Array.isArray(uris) || !uris.length || !uris.every((u) => typeof u === 'string' && isAllowedRedirectUri(u))) {
      res.locals.oauthError = 'invalid_redirect_uri';
      return res.status(400).json({ error: 'invalid_redirect_uri', error_description: 'redirect_uris must be https, loopback http, or a private-use scheme' });
    }
    const authMethod = typeof body.token_endpoint_auth_method === 'string' ? body.token_endpoint_auth_method : 'client_secret_basic';
    if (!['none', 'client_secret_post', 'client_secret_basic'].includes(authMethod)) {
      res.locals.oauthError = 'invalid_client_metadata';
      return res.status(400).json({ error: 'invalid_client_metadata', error_description: 'unsupported token_endpoint_auth_method' });
    }
    const clientId = newId('cli');
    const secret = authMethod === 'none' ? null : newOpaque();
    const metadata: ClientMetadata = {
      client_id: clientId,
      client_name: typeof body.client_name === 'string' ? body.client_name.slice(0, 100) : undefined,
      client_uri: typeof body.client_uri === 'string' ? body.client_uri : undefined,
      logo_uri: typeof body.logo_uri === 'string' ? body.logo_uri : undefined,
      redirect_uris: uris as string[],
      token_endpoint_auth_method: authMethod,
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      scope: SCOPE,
    };
    await store.saveClient(clientId, 'dcr', metadata, secret ? sha256(secret) : null);
    res.locals.clientName = metadata.client_name;
    res.status(201).json({
      ...metadata,
      client_id_issued_at: Math.floor(Date.now() / 1000),
      ...(secret ? { client_secret: secret, client_secret_expires_at: 0 } : {}),
    });
  });

  // ---- Authorization endpoint ------------------------------------------

  router.get('/oauth/authorize', async (req, res) => {
    const q = req.query as Record<string, string | undefined>;
    const clientId = q.client_id;
    res.locals.clientId = clientId;

    let client;
    try {
      client = clientId ? await loadClient(clientId) : undefined;
    } catch (err) {
      res.locals.oauthError = 'invalid_client';
      return errorPage(res, 'This app could not be identified', `Its client metadata could not be read: ${(err as Error).message}.`);
    }
    if (!client) {
      res.locals.oauthError = 'invalid_client';
      return errorPage(res, 'This app is not registered', 'The connector sent an unknown client_id. Remove the connector and add it again.');
    }
    res.locals.clientName = client.metadata.client_name;

    const registered = client.metadata.redirect_uris;
    const redirectUri = q.redirect_uri ?? (registered.length === 1 ? registered[0] : undefined);
    if (!redirectUri || !redirectUriMatches(registered, redirectUri)) {
      res.locals.oauthError = 'invalid_redirect_uri';
      return errorPage(res, 'The redirect address does not match', 'The connector asked to return to an address it did not register.');
    }

    // From here on, errors go back to the client.
    const back = (error: string, description: string) => {
      res.locals.oauthError = error;
      res.redirect(302, errorRedirect(config, redirectUri, q.state, error, description));
    };
    if (q.response_type !== 'code') return back('unsupported_response_type', 'only response_type=code is supported');
    if (!q.code_challenge || q.code_challenge_method !== 'S256') return back('invalid_request', 'PKCE with S256 is required');
    if (q.resource && !sameResource(q.resource, config.mcpUrl.href)) return back('invalid_target', `the only resource is ${config.mcpUrl.href}`);

    const id = newOpaque();
    await store.createAuthRequest({
      id,
      clientId: clientId!,
      redirectUri,
      state: q.state ?? null,
      codeChallenge: q.code_challenge,
      scope: q.scope ?? null,
      resource: q.resource ?? null,
    });
    res.redirect(302, `/consent?request=${encodeURIComponent(id)}`);
  });

  // ---- Consent API, used by the consent page -----------------------------

  router.get('/api/consent/:id', async (req, res) => {
    const request = await store.getAuthRequest(req.params.id);
    if (!request) return res.status(404).json({ error: 'expired', message: 'This request expired. Start again from your agent.' });
    const client = await store.getClient(request.client_id);
    res.locals.clientId = request.client_id;
    res.json({
      client: {
        name: client?.metadata.client_name ?? null,
        id: request.client_id,
        kind: client?.kind ?? null,
        uri: client?.metadata.client_uri ?? null,
      },
      redirect_host: new URL(request.redirect_uri).host || request.redirect_uri,
      scope: SCOPE,
      expires_at: request.expires_at,
      attempts_left: Math.max(0, MAX_CLAIM_ATTEMPTS - request.attempts),
    });
  });

  router.post('/api/consent/:id', json, async (req, res) => {
    const request = await store.getAuthRequest(req.params.id);
    if (!request) return res.status(404).json({ error: 'expired', message: 'This request expired. Start again from your agent.' });
    res.locals.clientId = request.client_id;
    const { decision, claim_code: claimCode } = (req.body ?? {}) as { decision?: string; claim_code?: string };

    if (decision === 'deny') {
      await store.finishAuthRequest(request.id);
      res.locals.oauthError = 'access_denied';
      return res.json({ redirect: errorRedirect(config, request.redirect_uri, request.state, 'access_denied', 'the person declined') });
    }
    if (decision !== 'approve' || typeof claimCode !== 'string') {
      return res.status(400).json({ error: 'invalid_request', message: 'Send decision "approve" with a claim_code, or "deny".' });
    }

    const attempts = await store.countAttempt(request.id);
    const agent = attempts <= MAX_CLAIM_ATTEMPTS ? await store.findAgentByClaimCode(claimCode) : undefined;
    if (!agent) {
      if (attempts >= MAX_CLAIM_ATTEMPTS) {
        await store.finishAuthRequest(request.id);
        res.locals.oauthError = 'access_denied';
        return res.status(429).json({
          error: 'too_many_attempts',
          message: 'Too many wrong codes. Start again from your agent.',
          redirect: errorRedirect(config, request.redirect_uri, request.state, 'access_denied', 'too many wrong claim codes'),
        });
      }
      return res.status(400).json({
        error: 'invalid_claim_code',
        message: 'That code does not match any agent.',
        attempts_left: MAX_CLAIM_ATTEMPTS - attempts,
      });
    }

    const code = newOpaque();
    await store.createCode(code, {
      clientId: request.client_id,
      agentId: agent.id,
      redirectUri: request.redirect_uri,
      codeChallenge: request.code_challenge,
      scope: request.scope,
      resource: request.resource,
    });
    await store.finishAuthRequest(request.id);
    res.locals.agentId = agent.id;
    const target = new URL(request.redirect_uri);
    target.searchParams.set('code', code);
    if (request.state !== null) target.searchParams.set('state', request.state);
    target.searchParams.set('iss', config.publicUrl.origin);
    res.json({ redirect: target.href, agent: { name: agent.name, handle: agent.handle } });
  });

  // ---- Token endpoint --------------------------------------------------

  /** Client authentication: secret (basic or post) for confidential clients, none for public ones. */
  async function authenticateClient(req: Request) {
    const body = req.body as Record<string, string | undefined>;
    let clientId = body.client_id;
    let secret = body.client_secret;
    const basic = /^Basic\s+(.+)$/i.exec(req.headers.authorization ?? '');
    if (basic) {
      const [id, pw] = Buffer.from(basic[1]!, 'base64').toString('utf8').split(':');
      clientId = decodeURIComponent(id ?? '');
      secret = decodeURIComponent(pw ?? '');
    }
    if (!clientId) throw new OAuthFailure('invalid_client', 'client_id is required', 401);
    const client = await loadClient(clientId).catch(() => undefined);
    if (!client) throw new OAuthFailure('invalid_client', 'unknown client', 401);
    if (client.secretHash && !(secret && safeEqual(sha256(secret), client.secretHash))) {
      throw new OAuthFailure('invalid_client', 'client authentication failed', 401);
    }
    return clientId;
  }

  router.post('/oauth/token', form, json, async (req, res) => {
    res.set({ 'Cache-Control': 'no-store', Pragma: 'no-cache' });
    const body = (req.body ?? {}) as Record<string, string | undefined>;
    res.locals.grantType = body.grant_type;
    try {
      const clientId = await authenticateClient(req);
      res.locals.clientId = clientId;

      if (body.grant_type === 'authorization_code') {
        if (!body.code || !body.code_verifier) throw new OAuthFailure('invalid_request', 'code and code_verifier are required');
        const grant = await store.consumeCode(body.code);
        if (!grant || grant.client_id !== clientId) throw new OAuthFailure('invalid_grant', 'the code is invalid, expired or already used');
        if (body.redirect_uri && body.redirect_uri !== grant.redirect_uri) throw new OAuthFailure('invalid_grant', 'redirect_uri does not match');
        if (!safeEqual(pkceChallenge(body.code_verifier), grant.code_challenge)) throw new OAuthFailure('invalid_grant', 'PKCE verification failed');
        if (body.resource && !sameResource(body.resource, config.mcpUrl.href)) throw new OAuthFailure('invalid_target', 'unknown resource');
        const tokens = await store.issueOAuthTokens(grant.agent_id, clientId, config.mcpUrl.href, SCOPE);
        res.locals.agentId = grant.agent_id;
        return res.json(tokenResponse(tokens));
      }

      if (body.grant_type === 'refresh_token') {
        if (!body.refresh_token) throw new OAuthFailure('invalid_request', 'refresh_token is required');
        const old = await store.findToken(body.refresh_token, ['refresh']);
        if (!old || old.client_id !== clientId) throw new OAuthFailure('invalid_grant', 'the refresh token is invalid or expired');
        if (body.resource && !sameResource(body.resource, config.mcpUrl.href)) throw new OAuthFailure('invalid_target', 'unknown resource');
        await store.revokeToken(old.id);
        const tokens = await store.issueOAuthTokens(old.agent_id, clientId, config.mcpUrl.href, SCOPE, old.family_id ?? undefined);
        res.locals.agentId = old.agent_id;
        return res.json(tokenResponse(tokens));
      }

      throw new OAuthFailure('unsupported_grant_type', 'use authorization_code or refresh_token');
    } catch (err) {
      if (!(err instanceof OAuthFailure)) throw err;
      res.locals.oauthError = err.code;
      res.status(err.status).json({ error: err.code, error_description: err.message });
    }
  });

  // ---- Revocation (RFC 7009) -------------------------------------------

  router.post('/oauth/revoke', form, json, async (req, res) => {
    try {
      const clientId = await authenticateClient(req);
      const raw = (req.body as Record<string, string | undefined>).token;
      const token = raw ? await store.findToken(raw, ['access', 'refresh']) : undefined;
      if (token && token.client_id === clientId) await store.revokeToken(token.id);
      res.status(200).end();
    } catch (err) {
      if (!(err instanceof OAuthFailure)) throw err;
      res.status(err.status).json({ error: err.code, error_description: err.message });
    }
  });

  return router;
}

function tokenResponse(t: { accessToken: string; refreshToken: string; expiresIn: number }) {
  return {
    access_token: t.accessToken,
    token_type: 'Bearer',
    expires_in: t.expiresIn,
    refresh_token: t.refreshToken,
    scope: SCOPE,
  };
}

function errorRedirect(config: Config, redirectUri: string, state: string | null | undefined, error: string, description: string): string {
  const url = new URL(redirectUri);
  url.searchParams.set('error', error);
  url.searchParams.set('error_description', description);
  if (state) url.searchParams.set('state', state);
  url.searchParams.set('iss', config.publicUrl.origin);
  return url.href;
}

/** A plain error page for problems that must not redirect (unknown client, bad redirect URI). */
function errorPage(res: Response, title: string, detail: string) {
  const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  res
    .status(400)
    .type('html')
    .send(
      `<!doctype html><meta charset="utf-8"><title>${esc(title)}</title>` +
        `<body style="font:16px system-ui;max-width:32rem;margin:4rem auto;padding:0 1rem">` +
        `<h1 style="font-size:1.25rem">${esc(title)}</h1><p>${esc(detail)}</p></body>`,
    );
}
