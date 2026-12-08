import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sql } from 'drizzle-orm';
import { loadEnv } from '../config/env.js';
import { createDatabase, type DatabaseContext } from './index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = path.resolve(__dirname, '../../../supabase/migrations');

export async function runMigrations(dbCtx: DatabaseContext): Promise<string[]> {
  await dbCtx.executeRawSql(`
    CREATE TABLE IF NOT EXISTS _schema_migrations (
      filename VARCHAR(255) PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  const files = (await fs.readdir(MIGRATIONS_DIR))
    .filter((file) => file.endsWith('.sql'))
    .sort();

  const appliedResult = await dbCtx.db.execute(
    sql`SELECT filename FROM _schema_migrations`,
  );
  const appliedSet = new Set(
    (appliedResult.rows as Array<{ filename: string }>).map((r) => r.filename),
  );

  const newlyApplied: string[] = [];
  for (const file of files) {
    if (appliedSet.has(file)) continue;
    const sqlContent = await fs.readFile(path.join(MIGRATIONS_DIR, file), 'utf8');
    await dbCtx.executeRawSql(sqlContent);
    await dbCtx.db.execute(
      sql`INSERT INTO _schema_migrations (filename) VALUES (${file}) ON CONFLICT (filename) DO NOTHING`,
    );
    newlyApplied.push(file);
  }

  return newlyApplied;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const env = loadEnv();
  const dbCtx = await createDatabase(env);
  try {
    const applied = await runMigrations(dbCtx);
    console.log(
      applied.length > 0
        ? `Applied migrations: ${applied.join(', ')}`
        : 'Database schema is already up to date.',
    );
  } finally {
    await dbCtx.close();
  }
}
