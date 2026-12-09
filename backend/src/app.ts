import { attendanceRouter } from './routes/attendance.js';
import { reportsRouter } from './routes/reports.js';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { ConfigurationError, type AppEnv } from './config/env.js';
import type { AppDatabase } from './db/index.js';
import { createSupabaseAuthAdapter } from './lib/supabase.js';
import { csrfProtection } from './middleware/csrf.js';
import { errorHandler, HttpError } from './middleware/error.js';
import { createAdminRouter } from './routes/admin.js';
import { createAuthRouter } from './routes/auth.js';
import { createFacultyRouter } from './routes/faculty.js';
import { createImportsRouter } from './routes/imports.js';
import { createStudentsRouter } from './routes/students.js';
import { createTimetableRouter } from './routes/timetable.js';

export function createApp(db: AppDatabase, env: AppEnv) {
  const app = express();
  const supabaseAuth = createSupabaseAuthAdapter(env);

  const production = env.NODE_ENV === 'production';
  app.set('trust proxy', env.TRUSTED_PROXY || (production ? 1 : false));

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

  if (production) {
    app.use((req,_res,next)=>{
      const origin=req.get('Origin');
      next(origin && origin !== 'https://'+req.get('host')
        ? new HttpError(403,'ORIGIN_DENIED','Origin is not allowed.') : undefined);
    });
  }
  app.use(
    cors({
      origin: production ? false : (origin, done) => done(origin && origin !== env.FRONTEND_ORIGIN
        ? new HttpError(403,'ORIGIN_DENIED','Origin is not allowed.') : null, origin === env.FRONTEND_ORIGIN),
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'X-CSRF-Token'],
    }),
  );

  app.use('/api', (_req,res,next)=>{res.set('Cache-Control','no-store');next();});
  app.use('/api',rateLimit({windowMs:60_000,max:600,standardHeaders:true,legacyHeaders:false,
    message:{error:{code:'RATE_LIMITED',message:'Too many requests. Please try again shortly.'}}}));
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

  app.use('/api/attendance', attendanceRouter(db, env));
  app.use('/api/reports', reportsRouter(db, env));
  app.use('/api/auth', createAuthRouter(db, env, supabaseAuth));
  app.use('/api/admin', createAdminRouter(db, env, supabaseAuth));
  app.use('/api/faculty', createFacultyRouter(db, env));
  app.use('/api/imports', createImportsRouter(db, env));
  app.use('/api/students', createStudentsRouter(db, env));
  app.use('/api/timetable', createTimetableRouter(db, env));

  // Explicitly ensure no public registration or student login routes exist
  app.use('/api', (_req, _res, next) => {
    next(new HttpError(404, 'NOT_FOUND', 'API endpoint not found.'));
  });

  if (production) {
    const dist = fileURLToPath(new URL('../../frontend/dist/',import.meta.url));
    if (!existsSync(dist+'index.html')) throw new ConfigurationError('Missing frontend/dist/index.html. Run npm run build before npm start.');
    app.use(express.static(dist));
    app.get('*',(req,res,next)=>{
      if (req.path.startsWith('/assets/') || !req.accepts('html')) return next();
      res.sendFile('index.html',{root:dist});
    });
  }
  app.use(errorHandler);
  return app;
}
