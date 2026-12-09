import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';

export class HttpError extends Error {
  statusCode: number;
  code: string;
  details?: unknown;

  constructor(statusCode: number, code: string, message: string, details?: unknown) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (err instanceof HttpError) {
    res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        details: err.details,
      },
    });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid request payload',
        details: err.flatten(),
      },
    });
    return;
  }

  // Postgres unique violation (23505) and foreign key violation (23503)
  if (typeof err === 'object' && err !== null && 'code' in err) {
    const pgCode = (err as { code?: string; detail?: string }).code;
    if (pgCode === '23505') {
      res.status(409).json({
        error: {
          code: 'CONFLICT',
          message: 'A record with this unique identifier already exists.',
        },
      });
      return;
    }
    if (pgCode === '23503') {
      res.status(400).json({
        error: {
          code: 'REFERENCE_ERROR',
          message: 'Referenced record does not exist or cannot be removed while in use.',
        },
      });
      return;
    }
  }

  console.error('[API Error] Unexpected request failure');
  res.status(500).json({
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected server error occurred.',
    },
  });
}
