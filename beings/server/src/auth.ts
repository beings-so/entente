import express, { type NextFunction, type Request, type Response, type Router } from 'express';
import { isOperator, type Config, type OAuthApp } from './config.js';
import { SESSION_SECONDS, type Accounts, type ProviderProfile, type User } from './accounts.js';
import { newOpaque, pkceChallenge } from './secrets.js';
import { personKey, slug, type Parties } from './parties.js';
import { say } from './i18n.js';

/**
 * Sign-in for people: GitHub and Google with OAuth 2 (authorization code,
 * PKCE S256 and `state`), and in development a "test person" button.
 * Sessions live in the database; the browser keeps an opaque, httpOnly cookie.
 */
export type Fetch = typeof fetch;

interface Provider {
  id: 'github' | 'google';
  authorizeUrl(app: OAuthApp, redirectUri: string, state: string, challenge: string): string;
  profile(app: OAuthApp, code: string, verifier: string, redirectUri: string, fetchFn: Fetch): Promise<ProviderProfile>;
}

async function readJson(res: globalThis.Response, what: string): Promise<Record<string, unknown>> {
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok || body.error) throw new Error(`${what} failed (${res.status}${body.error ? `, ${String(body.error)}` : ''})`);
  return body;
}

const github: Provider = {
  id: 'github',
  authorizeUrl(app, redirectUri, state, challenge) {
    const url = new URL('https://github.com/login/oauth/authorize');
    url.search = new URLSearchParams({
      client_id: app.clientId,
      redirect_uri: redirectUri,
      scope: 'read:user user:email',
      state,
      code_challenge: challenge,
      code_challenge_method: 'S256',
    }).toString();
    return url.href;
  },
  async profile(app, code, verifier, redirectUri, fetchFn) {
    const token = await readJson(
      await fetchFn('https://github.com/login/oauth/access_token', {
        method: 'POST',
        headers: { accept: 'application/json', 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ client_id: app.clientId, client_secret: app.clientSecret, code, redirect_uri: redirectUri, code_verifier: verifier }),
      }),
      'GitHub token exchange',
    );
    const headers = { authorization: `Bearer ${String(token.access_token)}`, accept: 'application/vnd.github+json', 'user-agent': 'Beings' };
    const user = await readJson(await fetchFn('https://api.github.com/user', { headers }), 'GitHub user');
    const emails = (await fetchFn('https://api.github.com/user/emails', { headers }).then((r) => (r.ok ? r.json() : []))) as {
      email: string;
      primary: boolean;
      verified: boolean;
    }[];
    const verified = emails.find((e) => e.primary && e.verified) ?? emails.find((e) => e.verified);
    return {
      provider: 'github',
      subject: String(user.id),
      email: verified?.email ?? null,
      name: (user.name as string | null) || String(user.login),
      login: String(user.login),
      avatarUrl: (user.avatar_url as string | null) ?? null,
    };
  },
};

const google: Provider = {
  id: 'google',
  authorizeUrl(app, redirectUri, state, challenge) {
    const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    url.search = new URLSearchParams({
      client_id: app.clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      prompt: 'select_account',
    }).toString();
    return url.href;
  },
  async profile(app, code, verifier, redirectUri, fetchFn) {
    const token = await readJson(
      await fetchFn('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: app.clientId,
          client_secret: app.clientSecret,
          code,
          code_verifier: verifier,
          grant_type: 'authorization_code',
          redirect_uri: redirectUri,
        }),
      }),
      'Google token exchange',
    );
    const info = await readJson(
      await fetchFn('https://openidconnect.googleapis.com/v1/userinfo', { headers: { authorization: `Bearer ${String(token.access_token)}` } }),
      'Google user info',
    );
    return {
      provider: 'google',
      subject: String(info.sub),
      email: info.email_verified === true && typeof info.email === 'string' ? info.email : null,
      name: (info.name as string | undefined) || (typeof info.email === 'string' ? info.email.split('@')[0]! : 'Google user'),
      avatarUrl: (info.picture as string | undefined) ?? null,
    };
  },
};

const PROVIDERS = { github, google };

/** A path on this site to return to after sign-in. Anything else becomes `/`. */
export function safeNext(next: unknown): string {
  if (typeof next !== 'string' || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\') || next.length > 500) return '/';
  return next;
}

export function readCookie(req: Request, name: string): string | undefined {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return undefined;
}

export class Auth {
  /** `__Host-` keeps the cookie on this exact host, over HTTPS only. */
  readonly cookie: string;

  constructor(
    private readonly config: Config,
    private readonly accounts: Accounts,
    private readonly parties: Parties,
    private readonly fetchFn: Fetch = fetch,
  ) {
    this.cookie = config.production ? '__Host-beings_session' : 'beings_session';
  }

  /** The signed-in person, or nothing. Cached on the request. */
  async user(req: Request): Promise<User | undefined> {
    const cached = (req as Request & { beingsUser?: User | null }).beingsUser;
    if (cached !== undefined) return cached ?? undefined;
    const user = await this.accounts.findSession(readCookie(req, this.cookie));
    (req as Request & { beingsUser?: User | null }).beingsUser = user ?? null;
    return user;
  }

  isOperator(user: User): boolean {
    return isOperator(this.config, user.email);
  }

  requireUser = async (req: Request, res: Response, next: NextFunction) => {
    const user = await this.user(req);
    if (!user) return res.status(401).json({ error: 'signed_out', message: say(req, 'Sign in first.') });
    res.locals.user = user;
    next();
  };

  requireOperator = async (req: Request, res: Response, next: NextFunction) => {
    const user = await this.user(req);
    if (!user) return res.status(401).json({ error: 'signed_out', message: say(req, 'Sign in first.') });
    if (!this.isOperator(user)) return res.status(403).json({ error: 'forbidden', message: say(req, 'Only operators can do this.') });
    res.locals.user = user;
    next();
  };

  /**
   * Browser requests that change something must come from this site. The
   * cookie is SameSite=Lax already; this is the second lock.
   */
  checkOrigin = (req: Request, res: Response, next: NextFunction) => {
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return next();
    const origin = req.headers.origin;
    if (!origin || origin === this.config.publicUrl.origin) return next();
    if (!this.config.production && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return next();
    res.status(403).json({ error: 'bad_origin', message: say(req, 'This request did not come from Beings.') });
  };

  private async startSession(res: Response, user: User) {
    const raw = await this.accounts.createSession(user.id);
    res.cookie(this.cookie, raw, {
      httpOnly: true,
      secure: this.config.production,
      sameSite: 'lax',
      maxAge: SESSION_SECONDS * 1000,
      path: '/',
    });
  }

  private app(id: string): { provider: Provider; app: OAuthApp } | undefined {
    if (id !== 'github' && id !== 'google') return undefined;
    const app = this.config[id];
    return app ? { provider: PROVIDERS[id], app } : undefined;
  }

  private redirectUri(provider: string): string {
    return new URL(`/api/auth/callback/${provider}`, this.config.publicUrl).href;
  }

  router(): Router {
    const router = express.Router();
    const json = express.json({ limit: '8kb' });

    router.get('/api/auth/providers', (_req, res) => {
      res.json({ github: !!this.config.github, google: !!this.config.google, dev: this.config.devLogin });
    });

    router.get('/api/auth/login/:provider', async (req, res) => {
      const found = this.app(req.params.provider);
      if (!found) return res.redirect(302, '/login?error=unknown_provider');
      const state = newOpaque();
      const verifier = newOpaque();
      await this.accounts.saveLoginState(state, found.provider.id, verifier, safeNext(req.query.next));
      res.redirect(302, found.provider.authorizeUrl(found.app, this.redirectUri(found.provider.id), state, pkceChallenge(verifier)));
    });

    router.get('/api/auth/callback/:provider', async (req, res) => {
      const found = this.app(req.params.provider);
      const q = req.query as Record<string, string | undefined>;
      if (!found) return res.redirect(302, '/login?error=unknown_provider');
      if (q.error) return res.redirect(302, `/login?error=${q.error === 'access_denied' ? 'denied' : 'provider_error'}`);
      const saved = q.state ? await this.accounts.takeLoginState(q.state, found.provider.id) : undefined;
      if (!saved || !q.code) return res.redirect(302, '/login?error=expired');
      let profile: ProviderProfile;
      try {
        profile = await found.provider.profile(found.app, q.code, saved.code_verifier, this.redirectUri(found.provider.id), this.fetchFn);
      } catch (err) {
        console.error('sign-in', found.provider.id, (err as Error).message);
        return res.redirect(302, '/login?error=provider_error');
      }
      const user = await this.accounts.signIn(profile);
      await this.startSession(res, user);
      res.redirect(302, safeNext(saved.next));
    });

    router.post('/api/auth/dev-login', this.checkOrigin, json, async (req, res) => {
      if (!this.config.devLogin) return res.status(404).json({ error: 'not_found' });
      const { name, email } = (req.body ?? {}) as { name?: unknown; email?: unknown };
      if (typeof name !== 'string' || !name.trim() || name.length > 60) {
        return res.status(400).json({ error: 'invalid_name', message: say(req, 'Give the test person a name.') });
      }
      const user = await this.accounts.signIn({
        provider: 'dev',
        subject: slug(name, 'person'),
        email: typeof email === 'string' && email.includes('@') ? email : null,
        name: name.trim(),
      });
      await this.startSession(res, user);
      res.json({ ok: true });
    });

    router.post('/api/auth/logout', this.checkOrigin, async (req, res) => {
      await this.accounts.endSession(readCookie(req, this.cookie));
      res.clearCookie(this.cookie, { path: '/', secure: this.config.production, sameSite: 'lax', httpOnly: true });
      res.json({ ok: true });
    });

    router.get('/api/me', this.requireUser, async (_req, res) => {
      const user = res.locals.user as User;
      res.json({
        user: {
          id: user.id,
          handle: user.handle,
          name: user.name,
          email: user.email,
          avatar_url: user.avatar_url,
          key: personKey(user.id),
          party: this.parties.publicId('person', user.handle),
        },
        identities: await this.accounts.identities(user.id),
        operator: this.isOperator(user),
        hub: this.config.publicUrl.host,
        mcp_url: this.config.mcpUrl.href,
        production: this.config.production,
      });
    });

    return router;
  }
}
