import rateLimit from 'express-rate-limit';
import type { AppEnv } from '../config/env.js';

export function createLoginRateLimiter(env: AppEnv) {
  return rateLimit({
    windowMs: env.LOGIN_RATE_LIMIT_WINDOW_MS,
    max: env.LOGIN_RATE_LIMIT_MAX_ATTEMPTS,
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests: false,
    message: {
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many login attempts. Please wait a few minutes before trying again.',
      },
    },
  });
}
