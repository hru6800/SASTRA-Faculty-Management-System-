import { createApp } from './app.js';
import { ConfigurationError, loadEnv } from './config/env.js';
import { createDatabase } from './db/index.js';
import { runMigrations } from './db/migrate.js';

async function main() {
  if (import.meta.url.endsWith('/dist/index.js') && process.env.NODE_ENV !== 'production')
    throw new ConfigurationError('Set NODE_ENV=production for npm start. Use npm run dev for local development.');
  const env = loadEnv();
  const dbCtx = await createDatabase(env);
  await runMigrations(dbCtx);

  const app = createApp(dbCtx.db, env);
  const server = app.listen(env.PORT, '0.0.0.0', () => {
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

main().catch((error: unknown) => {
  console.error(error instanceof ConfigurationError ? error.message : 'Failed to start SASTRA API server. Check database connectivity and migrations.');
  process.exit(1);
});
