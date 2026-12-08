import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import type { AppEnv } from './config/env.js';
import type { AppDatabase } from './db/index.js';
import { createSupabaseAuthAdapter } from './lib/supabase.js';
import { csrfProtection } from './middleware/csrf.js';
import { errorHandler, HttpError } from './middleware/error.js';
import { createAdminRouter } from './routes/admin.js';
import { createAuthRouter } from './routes/auth.js';
import { createFacultyRouter } from './routes/faculty.js';
import { createImportsRouter } from './routes/imports.js';
import { createStudentsRouter } from './routes/students.js';

export function createApp(db: AppDatabase, env: AppEnv) {
  const app = express();
  const supabaseAuth = createSupabaseAuthAdapter(env);

  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:'],
        },
      },
    }),
  );

  app.use(
    cors({
      origin: env.FRONTEND_ORIGIN,
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'X-CSRF-Token'],
    }),
  );

  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  app.use(csrfProtection);

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      authProvider: env.AUTH_PROVIDER,
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/auth', createAuthRouter(db, env, supabaseAuth));
  app.use('/api/admin', createAdminRouter(db, env, supabaseAuth));
  app.use('/api/faculty', createFacultyRouter(db, env));
  app.use('/api/imports', createImportsRouter(db, env));
  app.use('/api/students', createStudentsRouter(db, env));

  // Explicitly ensure no public registration or student login routes exist
  app.use('/api', (_req, _res, next) => {
    next(new HttpError(404, 'NOT_FOUND', 'API endpoint not found.'));
  });

  app.use(errorHandler);
  return app;
}
