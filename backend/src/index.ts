import { createApp } from './app.js';
import { loadEnv } from './config/env.js';
import { createDatabase } from './db/index.js';
import { runMigrations } from './db/migrate.js';

async function main() {
  const env = loadEnv();
  const dbCtx = await createDatabase(env);
  await runMigrations(dbCtx);

  const app = createApp(dbCtx.db, env);
  const server = app.listen(env.PORT, () => {
    console.log(
      `[SASTRA API] Listening on http://localhost:${env.PORT} (db=${dbCtx.kind}, auth=${env.AUTH_PROVIDER})`,
    );
  });

  const shutdown = async () => {
    server.close(async () => {
      await dbCtx.close();
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('Failed to start SASTRA API server:', err);
  process.exit(1);
});
