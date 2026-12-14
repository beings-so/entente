/**
 * Runtime configuration, read once from the environment.
 *
 * PUBLIC_URL is the address agents and browsers use (on Railway it defaults to
 * the service's generated domain). Everything that ends up
 * in OAuth metadata, tokens' audience and connector instructions derives from
 * it, so it must be the real public address in production.
 */
export interface OAuthApp {
  clientId: string;
  clientSecret: string;
}

export interface Config {
  port: number;
  publicUrl: URL;
  /** The MCP endpoint, which is also the OAuth resource identifier (RFC 8707). */
  mcpUrl: URL;
  /** Postgres connection string. When absent, an embedded database (PGlite) is used. */
  databaseUrl?: string;
  /** Directory for the embedded database. When absent, the database lives in memory. */
  dataDir?: string;
  production: boolean;
  /** Directory with the built web app, served as static files. */
  webDir?: string;
  /** Sign-in providers. A provider without credentials is not offered. */
  github?: OAuthApp;
  google?: OAuthApp;
  /** "Sign in as a test person". Never in production. */
  devLogin: boolean;
  /** E-mail addresses of operators, who see every call and adopt agents without an owner. */
  operatorEmails: string[];
  /**
   * Reading message content with Jev, TypeSafe's judgment model (spec 08,
   * 8.2). On when TYPESAFE_API_KEY is set; SCREEN_MODEL picks the model, and
   * SCREEN_MODEL=off turns it off. Without a model, the screener's default is used.
   */
  screen?: { model?: string; timeoutMs?: number };
  /**
   * How many messages an agent sends under each new relation before its own
   * person stops reviewing them, unless the person set another number for
   * that agent. TRUST_REVIEW, 3 by default; 0 turns it off.
   */
  trustReview: number;
  /**
   * Key material that seals secrets Atrium must send on (agents' webhook keys).
   * Outside production a fixed development key stands in.
   */
  secretsKey?: string;
}

function screenConfig(env: NodeJS.ProcessEnv): Config['screen'] {
  const model = env.SCREEN_MODEL?.trim();
  if (model === 'off' || (!model && !env.TYPESAFE_API_KEY)) return undefined;
  const timeoutMs = Number(env.SCREEN_TIMEOUT_MS);
  return { model: model || undefined, timeoutMs: timeoutMs > 0 ? timeoutMs : undefined };
}

export const MAX_TRUST_REVIEW = 20;

function trustReview(value: string | undefined): number {
  const n = Number(value);
  return value !== undefined && value.trim() !== '' && Number.isInteger(n) && n >= 0 ? Math.min(n, MAX_TRUST_REVIEW) : 3;
}

function oauthApp(id: string | undefined, secret: string | undefined): OAuthApp | undefined {
  return id && secret ? { clientId: id, clientSecret: secret } : undefined;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const production = env.NODE_ENV === 'production';
  const port = Number(env.PORT ?? 8787);
  // On Railway, the generated domain is a fine default until the app has its own.
  const railway = env.RAILWAY_PUBLIC_DOMAIN ? `https://${env.RAILWAY_PUBLIC_DOMAIN}` : undefined;
  const publicUrl = new URL(env.PUBLIC_URL || railway || `http://localhost:${port}`);

  if (production) {
    const problems: string[] = [];
    if (publicUrl.protocol !== 'https:') problems.push('PUBLIC_URL must be https in production');
    if (!env.DATABASE_URL) problems.push('DATABASE_URL must be set in production');
    if (problems.length) throw new Error(`Refusing to start:\n- ${problems.join('\n- ')}`);
  }

  const config: Config = {
    port,
    publicUrl,
    mcpUrl: new URL('/mcp', publicUrl),
    databaseUrl: env.DATABASE_URL || undefined,
    dataDir: env.DATA_DIR || undefined,
    production,
    webDir: env.WEB_DIR || undefined,
    github: oauthApp(env.GITHUB_CLIENT_ID, env.GITHUB_CLIENT_SECRET),
    google: oauthApp(env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET),
    devLogin: !production && env.DEV_LOGIN !== '0',
    operatorEmails: (env.OPERATOR_EMAILS ?? '')
      .split(',')
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
    screen: screenConfig(env),
    trustReview: trustReview(env.TRUST_REVIEW),
    secretsKey: env.SECRETS_KEY || (production ? undefined : 'atrium-development-only'),
  };
  if (production && !config.secretsKey) console.warn('SECRETS_KEY is not set: agents\' webhooks can be saved only without a key.');
  if (production && !config.github && !config.google) {
    console.warn('No sign-in provider is configured: set GITHUB_CLIENT_ID/SECRET or GOOGLE_CLIENT_ID/SECRET.');
  }
  return config;
}

/** Operators see every call and can adopt agents without an owner. */
export function isOperator(config: Config, email: string | null): boolean {
  return !!email && config.operatorEmails.includes(email.toLowerCase());
}
