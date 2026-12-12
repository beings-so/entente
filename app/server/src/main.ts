import { loadConfig } from './config.js';
import { openDb } from './db.js';
import { createApp } from './app.js';

const config = loadConfig();
const db = await openDb({ databaseUrl: config.databaseUrl, dataDir: config.dataDir ?? (config.production ? undefined : '.data/pglite') });
const { app, close } = createApp(config, db);

const server = app.listen(config.port, () => {
  console.log(`Atrium probe on ${config.publicUrl.origin} (port ${config.port})`);
  console.log(`MCP endpoint: ${config.mcpUrl.href}`);
  if (!config.production) console.log('Admin key (development only): dev-only-not-secret');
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
