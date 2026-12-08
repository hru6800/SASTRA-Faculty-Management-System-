import { PGlite } from '@electric-sql/pglite';
import { drizzle as drizzlePg, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { drizzle as drizzlePglite, type PgliteDatabase } from 'drizzle-orm/pglite';
import pg from 'pg';
import * as schema from './schema.js';
import type { AppEnv } from '../config/env.js';

export type AppDatabase =
  | NodePgDatabase<typeof schema>
  | PgliteDatabase<typeof schema>;

export interface DatabaseContext {
  db: AppDatabase;
  executeRawSql: (sql: string) => Promise<void>;
  close: () => Promise<void>;
  kind: 'postgres' | 'pglite';
}

export async function createDatabase(
  env: Pick<AppEnv, 'DATABASE_URL' | 'PGLITE_DATA_DIR'>,
  options?: { inMemory?: boolean },
): Promise<DatabaseContext> {
  if (env.DATABASE_URL && !options?.inMemory) {
    const pool = new pg.Pool({
      connectionString: env.DATABASE_URL,
      ssl:
        env.DATABASE_URL.includes('supabase.co') || env.DATABASE_URL.includes('supabase.com')
          ? { rejectUnauthorized: false }
          : undefined,
    });
    const db = drizzlePg(pool, { schema });
    return {
      db,
      kind: 'postgres',
      executeRawSql: async (sqlText: string) => {
        await pool.query(sqlText);
      },
      close: async () => {
        await pool.end();
      },
    };
  }

  const client = options?.inMemory
    ? new PGlite()
    : new PGlite(env.PGLITE_DATA_DIR || './.pglite-data');
  await client.waitReady;
  const db = drizzlePglite(client, { schema });

  return {
    db,
    kind: 'pglite',
    executeRawSql: async (sqlText: string) => {
      await client.exec(sqlText);
    },
    close: async () => {
      await client.close();
    },
  };
}
