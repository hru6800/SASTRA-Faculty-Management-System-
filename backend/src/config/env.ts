import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootEnvPath = path.resolve(__dirname, '../../../.env');
dotenv.config({ path: rootEnvPath });
dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  FRONTEND_ORIGIN: z.string().url().default('http://localhost:5173'),
  TRUSTED_PROXY: z.string().optional(),
  DATABASE_URL: z.string().optional().default(''),
  PGLITE_DATA_DIR: z.string().optional().default('./.pglite-data'),
  AUTH_PROVIDER: z.enum(['local', 'supabase']).default('local'),
  SUPABASE_URL: z.string().optional().default(''),
  SUPABASE_ANON_KEY: z.string().optional().default(''),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional().default(''),
  SESSION_SECRET: z
    .string()
    .min(16)
    .default('dev-only-insecure-session-secret-change-me'),
  SESSION_TTL_HOURS: z.coerce.number().positive().default(12),
  COOKIE_SECURE: z
    .string()
    .optional()
    .transform((val) => val === 'true'),
  LOGIN_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(15 * 60 * 1000),
  LOGIN_RATE_LIMIT_MAX_ATTEMPTS: z.coerce.number().int().positive().default(10),
});

export type AppEnv = z.infer<typeof envSchema>;
export class ConfigurationError extends Error {}

export function loadEnv(): AppEnv {
  const result = envSchema.safeParse(process.env);
  if (!result.success) throw new ConfigurationError('Invalid environment settings: ' +
    result.error.issues.map(issue=>issue.path.join('.')).join(', '));
  const parsed = result.data;
  if (parsed.NODE_ENV === 'production' && (parsed.SESSION_SECRET.length<32 || /dev-only|replace-with/.test(parsed.SESSION_SECRET))) {
    throw new ConfigurationError('SESSION_SECRET must contain at least 32 random characters in production.');
  }
  if (parsed.NODE_ENV === 'production') {
    if (!process.env.PORT || parsed.PORT>65535) throw new ConfigurationError('Set PORT to a valid TCP port in production.');
    if (!URL.canParse(parsed.DATABASE_URL) || !/^postgres(?:ql)?:\/\//.test(parsed.DATABASE_URL) || !new URL(parsed.DATABASE_URL).hostname)
      throw new ConfigurationError('Set DATABASE_URL to a PostgreSQL connection URL in production.');
    parsed.COOKIE_SECURE=true;
  }
  if (
    parsed.AUTH_PROVIDER === 'supabase' &&
    (!parsed.SUPABASE_URL || !parsed.SUPABASE_ANON_KEY || !parsed.SUPABASE_SERVICE_ROLE_KEY)
  ) {
    throw new ConfigurationError(
      'SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY are required when AUTH_PROVIDER=supabase.',
    );
  }
  return parsed;
}
