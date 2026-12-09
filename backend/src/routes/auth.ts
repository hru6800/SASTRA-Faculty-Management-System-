import { Router } from 'express';
import { eq, sql, or } from 'drizzle-orm';
import { forgotPasswordRequestSchema, loginSchema } from '@sastra/shared';
import type { AppDatabase } from '../db/index.js';
import { facultyProfiles, userSessions, users } from '../db/schema.js';
import type { AppEnv } from '../config/env.js';
import { writeAuditLog } from '../lib/audit.js';
import {
  generateOpaqueToken,
  hashSessionToken,
  verifyPassword,
} from '../lib/password.js';
import type { SupabaseAuthAdapter } from '../lib/supabase.js';
import { loadAuthUserById, requireAuth } from '../middleware/auth.js';
import {
  CSRF_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  issueCsrfCookie,
} from '../middleware/csrf.js';
import { HttpError } from '../middleware/error.js';
import { createLoginRateLimiter } from '../middleware/rateLimit.js';

export function createAuthRouter(
  db: AppDatabase,
  env: AppEnv,
  supabaseAuth: SupabaseAuthAdapter,
): Router {
  const router = Router();
  const loginLimiter = createLoginRateLimiter(env);

  router.get('/csrf', (req, res) => {
    const previous = req.cookies?.[CSRF_COOKIE_NAME];
    const csrfToken = typeof previous === 'string' && /^[a-f0-9]{48}$/.test(previous) ? previous : issueCsrfCookie(res, env);
    res.json({ csrfToken });
  });

  router.post('/login', loginLimiter, async (req, res, next) => {
    try {
      const parsed = loginSchema.parse(req.body);
      const identifier = parsed.identifier.trim();
      const ipAddress = req.ip ?? null;

      // Look up by email (case-insensitive) or faculty code
      const matched = await db
        .select({
          user: users,
          profile: facultyProfiles,
        })
        .from(users)
        .leftJoin(facultyProfiles, eq(facultyProfiles.userId, users.id))
        .where(
          or(
            eq(sql`lower(${users.email})`, identifier.toLowerCase()),
            eq(sql`lower(${facultyProfiles.facultyCode})`, identifier.toLowerCase()),
          ),
        )
        .limit(1);

      const record = matched[0];
      if (!record) {
        await writeAuditLog(db, {
          action: 'AUTH_LOGIN_FAILED',
          entityType: 'user',
          newValues: { identifier, reason: 'USER_NOT_FOUND' },
          ipAddress,
        });
        throw new HttpError(401, 'INVALID_CREDENTIALS', 'Invalid credentials.');
      }

      if (!record.user.isActive) {
        await writeAuditLog(db, {
          actorUserId: record.user.id,
          actorEmail: record.user.email,
          action: 'AUTH_LOGIN_INACTIVE_REJECTED',
          entityType: 'user',
          entityId: record.user.id,
          ipAddress,
        });
        throw new HttpError(
          403,
          'ACCOUNT_INACTIVE',
          'This account is inactive. Please contact the administrator.',
        );
      }

      let passwordValid = false;
      if (supabaseAuth.enabled) {
        const sbResult = await supabaseAuth.signInWithPassword(
          record.user.email,
          parsed.password,
        );
        if (sbResult && (!record.user.supabaseAuthId || record.user.supabaseAuthId === sbResult.supabaseUserId)) {
          passwordValid = true;
          if (!record.user.supabaseAuthId) {
            await db
              .update(users)
              .set({ supabaseAuthId: sbResult.supabaseUserId, updatedAt: new Date() })
              .where(eq(users.id, record.user.id));
          }
        }
      } else {
        passwordValid = await verifyPassword(
          parsed.password,
          record.user.passwordHash ?? '',
        );
      }

      if (!passwordValid) {
        await writeAuditLog(db, {
          actorUserId: record.user.id,
          actorEmail: record.user.email,
          action: 'AUTH_LOGIN_FAILED',
          entityType: 'user',
          entityId: record.user.id,
          newValues: { reason: 'BAD_PASSWORD' },
          ipAddress,
        });
        throw new HttpError(401, 'INVALID_CREDENTIALS', 'Invalid credentials.');
      }

      const rawToken = generateOpaqueToken(32);
      const tokenHash = hashSessionToken(rawToken, env.SESSION_SECRET);
      const expiresAt = new Date(
        Date.now() + env.SESSION_TTL_HOURS * 60 * 60 * 1000,
      );

      await db.insert(userSessions).values({
        userId: record.user.id,
        tokenHash,
        expiresAt,
        ipAddress,
        userAgent: req.get('user-agent') ?? null,
      });

      await db
        .update(users)
        .set({ lastLoginAt: new Date(), updatedAt: new Date() })
        .where(eq(users.id, record.user.id));

      await writeAuditLog(db, {
        actorUserId: record.user.id,
        actorEmail: record.user.email,
        action: 'AUTH_LOGIN_SUCCESS',
        entityType: 'user',
        entityId: record.user.id,
        ipAddress,
      });

      res.cookie(SESSION_COOKIE_NAME, rawToken, {
        httpOnly: true,
        sameSite: 'lax',
        secure: env.COOKIE_SECURE,
        path: '/',
        maxAge: env.SESSION_TTL_HOURS * 60 * 60 * 1000,
      });
      const csrfToken = issueCsrfCookie(res, env);

      const authUser = await loadAuthUserById(db, record.user.id);
      res.json({ user: authUser, csrfToken });
    } catch (err) {
      next(err);
    }
  });

  router.post('/logout', requireAuth(db, env), async (req, res, next) => {
    try {
      if (req.sessionId) {
        await db
          .update(userSessions)
          .set({ revokedAt: new Date() })
          .where(eq(userSessions.id, req.sessionId));
      }

      await writeAuditLog(db, {
        actorUserId: req.authUser?.id,
        actorEmail: req.authUser?.email,
        action: 'AUTH_LOGOUT',
        entityType: 'user',
        entityId: req.authUser?.id,
        ipAddress: req.ip ?? null,
      });

      res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
      res.clearCookie(CSRF_COOKIE_NAME, { path: '/' });
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.get('/me', requireAuth(db, env), (req, res) => {
    res.json({ user: req.authUser });
  });

  router.post('/forgot-password', loginLimiter, async (req, res, next) => {
    try {
      const parsed = forgotPasswordRequestSchema.parse(req.body);
      const matched = await db
        .select({ user: users })
        .from(users)
        .leftJoin(facultyProfiles, eq(facultyProfiles.userId, users.id))
        .where(
          or(
            eq(sql`lower(${users.email})`, parsed.identifier.toLowerCase()),
            eq(sql`lower(${facultyProfiles.facultyCode})`, parsed.identifier.toLowerCase()),
          ),
        )
        .limit(1);

      if (matched[0]) {
        await writeAuditLog(db, {
          actorUserId: matched[0].user.id,
          actorEmail: matched[0].user.email,
          action: 'AUTH_PASSWORD_RESET_REQUESTED',
          entityType: 'user',
          entityId: matched[0].user.id,
          ipAddress: req.ip ?? null,
        });
      }

      // Generic message prevents account enumeration
      res.json({
        message:
          'If a matching faculty or administrator account exists, a password reset request has been logged for administrator action.',
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
