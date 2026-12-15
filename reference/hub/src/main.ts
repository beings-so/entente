import { loadConfig } from './config.js';
import { openDb } from './db.js';
import { createApp } from './app.js';

const config = loadConfig();
const db = await openDb({ databaseUrl: config.databaseUrl, dataDir: config.dataDir ?? (config.production ? undefined : '.data/pglite') });
// A model that reads message content (spec 08, 8.2) plugs in here as a ContentScreener (screen.ts).
const { app, close } = createApp(config, db);

const server = app.listen(config.port, () => {
  console.log(`Entente reference hub on ${config.publicUrl.origin} (port ${config.port})`);
  console.log(`MCP endpoint: ${config.mcpUrl.href}`);
  const providers = [config.github && 'GitHub', config.google && 'Google', config.devLogin && 'test persons'].filter(Boolean);
  console.log(`Sign-in: ${providers.join(', ') || 'none configured'}`);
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
