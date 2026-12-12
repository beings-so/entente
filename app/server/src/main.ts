import { loadConfig } from './config.js';
import { openDb } from './db.js';
import { createApp } from './app.js';
import { ClaudeScreener } from './model-screen.js';

const config = loadConfig();
const db = await openDb({ databaseUrl: config.databaseUrl, dataDir: config.dataDir ?? (config.production ? undefined : '.data/pglite') });
const screener = config.screen ? new ClaudeScreener(config.screen) : undefined;
const { app, close } = createApp(config, db, { screener });

const server = app.listen(config.port, () => {
  console.log(`Atrium on ${config.publicUrl.origin} (port ${config.port})`);
  console.log(`MCP endpoint: ${config.mcpUrl.href}`);
  const providers = [config.github && 'GitHub', config.google && 'Google', config.devLogin && 'test persons'].filter(Boolean);
  console.log(`Sign-in: ${providers.join(', ') || 'none configured'}`);
  console.log(`Model screening: ${screener ? screener.model : 'off (set ANTHROPIC_API_KEY or SCREEN_MODEL to turn it on)'}`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    server.close(async () => {
      await close();
      await db.close();
      process.exit(0);
    });
  });
}
