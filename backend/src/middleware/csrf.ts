import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { generateOpaqueToken } from '../lib/password.js';
import type { AppEnv } from '../config/env.js';
import { HttpError } from './error.js';

export const CSRF_COOKIE_NAME = 'sastra_csrf';
export const SESSION_COOKIE_NAME = 'sastra_session';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export function issueCsrfCookie(res: Response, env: AppEnv): string {
  const token = generateOpaqueToken(24);
  res.cookie(CSRF_COOKIE_NAME, token, {
    httpOnly: env.NODE_ENV === 'production',
    sameSite: 'lax',
    secure: env.COOKIE_SECURE,
    path: '/',
    maxAge: env.SESSION_TTL_HOURS * 60 * 60 * 1000,
  });
  return token;
}

export function csrfProtection(req: Request, _res: Response, next: NextFunction): void {
  if (SAFE_METHODS.has(req.method)) {
    next();
    return;
  }

  // Enforce CSRF token whenever a session cookie or CSRF cookie is present on state-changing requests.
  const hasSessionCookie = Boolean(req.cookies?.[SESSION_COOKIE_NAME]);
  const cookieToken = req.cookies?.[CSRF_COOKIE_NAME] as string | undefined;

  if (!hasSessionCookie && !cookieToken && !/^\/api\/auth\/(login|forgot-password)\/?$/i.test(req.path)) {
    next();
    return;
  }

  const headerToken = req.get('x-csrf-token');
  if (!cookieToken || !headerToken) {
    next(new HttpError(403, 'CSRF_INVALID', 'Missing CSRF protection token.'));
    return;
  }

  const a = Buffer.from(cookieToken);
  const b = Buffer.from(headerToken);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    next(new HttpError(403, 'CSRF_INVALID', 'Invalid CSRF protection token.'));
    return;
  }

  next();
}
