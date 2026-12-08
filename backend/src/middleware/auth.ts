import type { NextFunction, Request, Response } from 'express';
import { and, eq, gt, isNull } from 'drizzle-orm';
import type { AuthUser } from '@sastra/shared';
import type { AppDatabase } from '../db/index.js';
import { departments, facultyProfiles, userSessions, users } from '../db/schema.js';
import type { AppEnv } from '../config/env.js';
import { hashSessionToken } from '../lib/password.js';
import { SESSION_COOKIE_NAME } from './csrf.js';
import { HttpError } from './error.js';

declare module 'express-serve-static-core' {
  interface Request {
    authUser?: AuthUser;
    sessionId?: string;
  }
}

export async function loadAuthUserById(
  db: AppDatabase,
  userId: string,
): Promise<AuthUser | null> {
  const rows = await db
    .select({
      user: users,
      profile: facultyProfiles,
      department: departments,
    })
    .from(users)
    .leftJoin(facultyProfiles, eq(facultyProfiles.userId, users.id))
    .leftJoin(departments, eq(departments.id, facultyProfiles.departmentId))
    .where(eq(users.id, userId))
    .limit(1);

  const row = rows[0];
  if (!row) return null;

  return {
    id: row.user.id,
    email: row.user.email,
    role: row.user.role,
    isActive: row.user.isActive,
    mustResetPassword: row.user.mustResetPassword,
    lastLoginAt: row.user.lastLoginAt ? row.user.lastLoginAt.toISOString() : null,
    facultyProfile: row.profile
      ? {
          id: row.profile.id,
          facultyCode: row.profile.facultyCode,
          fullName: row.profile.fullName,
          designation: row.profile.designation,
          departmentId: row.profile.departmentId,
          departmentCode: row.department?.code ?? null,
          departmentName: row.department?.name ?? null,
          phone: row.profile.phone,
          canImportExcel: row.profile.canImportExcel,
        }
      : null,
  };
}

export function requireAuth(db: AppDatabase, env: AppEnv) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const rawToken = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
      if (!rawToken) {
        throw new HttpError(401, 'UNAUTHENTICATED', 'Authentication required.');
      }

      const tokenHash = hashSessionToken(rawToken, env.SESSION_SECRET);
      const now = new Date();
      const sessionRows = await db
        .select()
        .from(userSessions)
        .where(
          and(
            eq(userSessions.tokenHash, tokenHash),
            isNull(userSessions.revokedAt),
            gt(userSessions.expiresAt, now),
          ),
        )
        .limit(1);

      const session = sessionRows[0];
      if (!session) {
        throw new HttpError(401, 'SESSION_INVALID', 'Session expired or invalidated.');
      }

      const authUser = await loadAuthUserById(db, session.userId);
      if (!authUser) {
        throw new HttpError(401, 'SESSION_INVALID', 'User account no longer exists.');
      }

      if (!authUser.isActive) {
        throw new HttpError(
          403,
          'ACCOUNT_INACTIVE',
          'Your account has been deactivated. Contact the administrator.',
        );
      }

      req.authUser = authUser;
      req.sessionId = session.id;
      next();
    } catch (err) {
      next(err);
    }
  };
}
