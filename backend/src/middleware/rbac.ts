import type { NextFunction, Request, Response } from 'express';
import { and, eq } from 'drizzle-orm';
import type { UserRole } from '@sastra/shared';
import type { AppDatabase } from '../db/index.js';
import { facultyAssignments, subjectOfferings } from '../db/schema.js';
import { HttpError } from './error.js';

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      next(new HttpError(401, 'UNAUTHENTICATED', 'Authentication required.'));
      return;
    }

    if (!allowedRoles.includes(req.authUser.role)) {
      next(
        new HttpError(
          403,
          'FORBIDDEN_ROLE',
          'You do not have permission to access this resource.',
        ),
      );
      return;
    }

    next();
  };
}

/**
 * Enforces that a FACULTY user can only access sections or subject offerings
 * explicitly assigned to them via `faculty_assignments`.
 * ADMIN users are permitted across all sections/offerings.
 */
export function requireSectionAccess(
  db: AppDatabase,
  getSectionId: (req: Request) => string | undefined,
) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.authUser) {
        throw new HttpError(401, 'UNAUTHENTICATED', 'Authentication required.');
      }

      if (req.authUser.role === 'ADMIN') {
        next();
        return;
      }

      const sectionId = getSectionId(req);
      if (!sectionId) {
        throw new HttpError(400, 'BAD_REQUEST', 'Section identifier is required.');
      }

      const facultyProfileId = req.authUser.facultyProfile?.id;
      if (!facultyProfileId) {
        throw new HttpError(403, 'FORBIDDEN_SCOPE', 'Faculty profile not linked.');
      }

      const matches = await db
        .select({ assignmentId: facultyAssignments.id })
        .from(facultyAssignments)
        .innerJoin(
          subjectOfferings,
          eq(subjectOfferings.id, facultyAssignments.subjectOfferingId),
        )
        .where(
          and(
            eq(facultyAssignments.facultyId, facultyProfileId),
            eq(facultyAssignments.isActive, true),
            eq(subjectOfferings.sectionId, sectionId),
            eq(subjectOfferings.isActive, true),
          ),
        )
        .limit(1);

      if (matches.length === 0) {
        throw new HttpError(
          403,
          'FORBIDDEN_SECTION_SCOPE',
          'Access denied: you are not assigned to this section.',
        );
      }

      next();
    } catch (err) {
      next(err);
    }
  };
}

export function requireOfferingAccess(
  db: AppDatabase,
  getOfferingId: (req: Request) => string | undefined,
) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.authUser) {
        throw new HttpError(401, 'UNAUTHENTICATED', 'Authentication required.');
      }

      if (req.authUser.role === 'ADMIN') {
        next();
        return;
      }

      const offeringId = getOfferingId(req);
      if (!offeringId) {
        throw new HttpError(400, 'BAD_REQUEST', 'Subject offering identifier is required.');
      }

      const facultyProfileId = req.authUser.facultyProfile?.id;
      if (!facultyProfileId) {
        throw new HttpError(403, 'FORBIDDEN_SCOPE', 'Faculty profile not linked.');
      }

      const matches = await db
        .select({ assignmentId: facultyAssignments.id })
        .from(facultyAssignments)
        .where(
          and(
            eq(facultyAssignments.facultyId, facultyProfileId),
            eq(facultyAssignments.subjectOfferingId, offeringId),
            eq(facultyAssignments.isActive, true),
          ),
        )
        .limit(1);

      if (matches.length === 0) {
        throw new HttpError(
          403,
          'FORBIDDEN_OFFERING_SCOPE',
          'Access denied: you are not assigned to this subject offering.',
        );
      }

      next();
    } catch (err) {
      next(err);
    }
  };
}
