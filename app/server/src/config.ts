/**
 * Runtime configuration, read once from the environment.
 *
 * PUBLIC_URL is the address agents and browsers use (on Railway it defaults to
 * the service's generated domain). Everything that ends up
 * in OAuth metadata, tokens' audience and connector instructions derives from
 * it, so it must be the real public address in production.
 */
export interface Config {
  port: number;
  publicUrl: URL;
  /** The MCP endpoint, which is also the OAuth resource identifier (RFC 8707). */
  mcpUrl: URL;
  /** Postgres connection string. When absent, an embedded database (PGlite) is used. */
  databaseUrl?: string;
  /** Directory for the embedded database. When absent, the database lives in memory. */
  dataDir?: string;
  /** Secret that unlocks the admin pages. */
  adminKey: string;
  /** Secret that signs admin session cookies. */
  sessionSecret: string;
  production: boolean;
  /** Directory with the built web app, served as static files. */
  webDir?: string;
}

const DEV_SECRET = 'dev-only-not-secret';

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const production = env.NODE_ENV === 'production';
  const port = Number(env.PORT ?? 8787);
  // On Railway, the generated domain is a fine default until the app has its own.
  const railway = env.RAILWAY_PUBLIC_DOMAIN ? `https://${env.RAILWAY_PUBLIC_DOMAIN}` : undefined;
  const publicUrl = new URL(env.PUBLIC_URL || railway || `http://localhost:${port}`);
  const adminKey = env.ADMIN_KEY ?? (production ? '' : DEV_SECRET);
  const sessionSecret = env.SESSION_SECRET ?? (production ? '' : DEV_SECRET);

  if (production) {
    const problems: string[] = [];
    if (adminKey.length < 24) problems.push('ADMIN_KEY must be set, at least 24 characters');
    if (sessionSecret.length < 32) problems.push('SESSION_SECRET must be set, at least 32 characters');
    if (publicUrl.protocol !== 'https:') problems.push('PUBLIC_URL must be https in production');
    if (!env.DATABASE_URL) problems.push('DATABASE_URL must be set in production');
    if (problems.length) throw new Error(`Refusing to start:\n- ${problems.join('\n- ')}`);
  }

  return {
    port,
    publicUrl,
    mcpUrl: new URL('/mcp', publicUrl),
    databaseUrl: env.DATABASE_URL || undefined,
    dataDir: env.DATA_DIR || undefined,
    adminKey,
    sessionSecret,
    production,
    webDir: env.WEB_DIR || undefined,
  };
}
