import { eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { ConfigurationError, loadEnv } from '../config/env.js';
import { hashPassword } from '../lib/password.js';
import { writeAuditLog } from '../lib/audit.js';
import { createDatabase } from './index.js';
import { users } from './schema.js';

async function bootstrap() {
  const env = loadEnv();
  if (!env.DATABASE_URL || env.AUTH_PROVIDER !== 'local')
    throw new ConfigurationError('Admin bootstrap requires DATABASE_URL and AUTH_PROVIDER=local.');
  const email = z.string().trim().email().max(255).safeParse(process.env.ADMIN_EMAIL);
  const password = process.env.ADMIN_PASSWORD;
  if (!email.success || !password || password.length<16 || Buffer.byteLength(password)>72)
    throw new ConfigurationError('Set ADMIN_EMAIL and ADMIN_PASSWORD (at least 16 characters and at most 72 UTF-8 bytes).');
  const address = email.data.toLowerCase();
  const ctx = await createDatabase(env);
  try {
    const message = await ctx.db.transaction(async tx=>{
      await tx.execute(sql`LOCK TABLE users IN SHARE ROW EXCLUSIVE MODE`);
      const [admin] = await tx.select({email:users.email}).from(users).where(eq(users.role,'ADMIN')).limit(1);
      if (admin) {
        if (admin.email.toLowerCase()===address) return 'Administrator already exists.';
        throw new ConfigurationError('An administrator already exists. Bootstrap cannot create another.');
      }
      const [existing] = await tx.select({id:users.id}).from(users).where(sql`lower(${users.email})=${address}`);
      if (existing) throw new ConfigurationError('ADMIN_EMAIL belongs to an existing account.');
      const [created] = await tx.insert(users).values({email:address,passwordHash:await hashPassword(password),role:'ADMIN'}).returning();
      await writeAuditLog(tx,{actorUserId:created!.id,actorEmail:address,action:'ADMIN_BOOTSTRAPPED',entityType:'user',entityId:created!.id});
      return 'Administrator created.';
    });
    console.log(message);
  } finally { await ctx.close(); }
}
bootstrap().catch((error:unknown)=>{
  console.error(error instanceof ConfigurationError ? error.message : 'Admin bootstrap failed. Verify database access and apply migrations first.');
  process.exitCode=1;
});
