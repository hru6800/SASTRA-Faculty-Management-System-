import { Router } from 'express';
import { and, desc, eq } from 'drizzle-orm';
import type { AppDatabase } from '../db/index.js';
import {
  academicYears,
  auditLogs,
  departments,
  facultyAssignments,
  facultyProfiles,
  programs,
  sections,
  semesters,
  subjectOfferings,
  subjects,
} from '../db/schema.js';
import type { AppEnv } from '../config/env.js';
import { requireAuth } from '../middleware/auth.js';
import { HttpError } from '../middleware/error.js';
import {
  requireOfferingAccess,
  requireRole,
  requireSectionAccess,
} from '../middleware/rbac.js';

export function createFacultyRouter(db: AppDatabase, env: AppEnv): Router {
  const router = Router();
  router.use(requireAuth(db, env), requireRole('ADMIN', 'FACULTY'));

  router.get('/dashboard-summary', async (req, res, next) => {
    try {
      const [currentAcademicYear] = await db
        .select()
        .from(academicYears)
        .where(eq(academicYears.isCurrent, true))
        .limit(1);

      const [currentSemester] = await db
        .select()
        .from(semesters)
        .where(eq(semesters.isCurrent, true))
        .limit(1);

      const facultyProfileId = req.authUser?.facultyProfile?.id;
      const assignments = facultyProfileId
        ? await db
            .select({
              assignmentId: facultyAssignments.id,
              sectionId: sections.id,
              subjectId: subjects.id,
            })
            .from(facultyAssignments)
            .innerJoin(
              subjectOfferings,
              eq(subjectOfferings.id, facultyAssignments.subjectOfferingId),
            )
            .innerJoin(sections, eq(sections.id, subjectOfferings.sectionId))
            .innerJoin(subjects, eq(subjects.id, subjectOfferings.subjectId))
            .where(
              and(
                eq(facultyAssignments.facultyId, facultyProfileId),
                eq(facultyAssignments.isActive, true),
                eq(subjectOfferings.isActive, true),
              ),
            )
        : [];

      const uniqueSections = new Set(assignments.map((a) => a.sectionId));
      const uniqueSubjects = new Set(assignments.map((a) => a.subjectId));

      const recentActivity = req.authUser?.id
        ? await db
            .select({
              id: auditLogs.id,
              action: auditLogs.action,
              entityType: auditLogs.entityType,
              createdAt: auditLogs.createdAt,
            })
            .from(auditLogs)
            .where(eq(auditLogs.actorUserId, req.authUser.id))
            .orderBy(desc(auditLogs.createdAt))
            .limit(8)
        : [];

      res.json({
        currentAcademicYear: currentAcademicYear ?? null,
        currentSemester: currentSemester ?? null,
        stats: {
          assignedOfferingsCount: assignments.length,
          assignedSectionsCount: uniqueSections.size,
          assignedSubjectsCount: uniqueSubjects.size,
        },
        recentActivity,
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/assignments', async (req, res, next) => {
    try {
      const facultyProfileId = req.authUser?.facultyProfile?.id;
      if (!facultyProfileId && req.authUser?.role !== 'ADMIN') {
        throw new HttpError(403, 'FORBIDDEN_SCOPE', 'Faculty profile not found.');
      }

      const whereClause =
        req.authUser?.role === 'ADMIN' && req.query.all === 'true'
          ? eq(facultyAssignments.isActive, true)
          : and(
              eq(facultyAssignments.facultyId, facultyProfileId!),
              eq(facultyAssignments.isActive, true),
              eq(subjectOfferings.isActive, true),
            );

      const items = await db
        .select({
          assignmentId: facultyAssignments.id,
          roleType: facultyAssignments.roleType,
          facultyId: facultyProfiles.id,
          facultyName: facultyProfiles.fullName,
          facultyCode: facultyProfiles.facultyCode,
          offeringId: subjectOfferings.id,
          subjectId: subjects.id,
          subjectCode: subjects.code,
          subjectName: subjects.name,
          subjectType: subjects.subjectType,
          credits: subjects.credits,
          departmentCode: departments.code,
          departmentName: departments.name,
          academicYearLabel: academicYears.label,
          semesterId: semesters.id,
          semesterCode: semesters.code,
          semesterName: semesters.name,
          sectionId: sections.id,
          sectionName: sections.name,
          batchLabel: sections.batchLabel,
          defaultRoom: sections.defaultRoom,
          programCode: programs.code,
          programName: programs.name,
        })
        .from(facultyAssignments)
        .innerJoin(facultyProfiles, eq(facultyProfiles.id, facultyAssignments.facultyId))
        .innerJoin(
          subjectOfferings,
          eq(subjectOfferings.id, facultyAssignments.subjectOfferingId),
        )
        .innerJoin(subjects, eq(subjects.id, subjectOfferings.subjectId))
        .innerJoin(departments, eq(departments.id, subjects.departmentId))
        .innerJoin(academicYears, eq(academicYears.id, subjectOfferings.academicYearId))
        .innerJoin(semesters, eq(semesters.id, subjectOfferings.semesterId))
        .innerJoin(sections, eq(sections.id, subjectOfferings.sectionId))
        .innerJoin(programs, eq(programs.id, sections.programId))
        .where(whereClause)
        .orderBy(semesters.code, subjects.code, sections.name);

      res.json({ items });
    } catch (err) {
      next(err);
    }
  });

  // Protected by section-level faculty assignment scope
  router.get(
    '/sections/:sectionId',
    requireSectionAccess(db, (req) =>
      typeof req.params.sectionId === 'string' ? req.params.sectionId : undefined,
    ),
    async (req, res, next) => {
      try {
        const sectionId = String(req.params.sectionId);
        const [section] = await db
          .select({
            id: sections.id,
            name: sections.name,
            batchLabel: sections.batchLabel,
            defaultRoom: sections.defaultRoom,
            programCode: programs.code,
            programName: programs.name,
            semesterCode: semesters.code,
            semesterName: semesters.name,
          })
          .from(sections)
          .innerJoin(programs, eq(programs.id, sections.programId))
          .innerJoin(semesters, eq(semesters.id, sections.semesterId))
          .where(eq(sections.id, sectionId))
          .limit(1);

        if (!section) {
          throw new HttpError(404, 'NOT_FOUND', 'Section not found.');
        }

        res.json({ section });
      } catch (err) {
        next(err);
      }
    },
  );

  // Protected by subject-offering-level faculty assignment scope
  router.get(
    '/offerings/:offeringId',
    requireOfferingAccess(db, (req) =>
      typeof req.params.offeringId === 'string' ? req.params.offeringId : undefined,
    ),
    async (req, res, next) => {
      try {
        const offeringId = String(req.params.offeringId);
        const [offering] = await db
          .select({
            id: subjectOfferings.id,
            subjectCode: subjects.code,
            subjectName: subjects.name,
            subjectType: subjects.subjectType,
            credits: subjects.credits,
            semesterCode: semesters.code,
            semesterName: semesters.name,
            sectionId: sections.id,
            sectionName: sections.name,
            batchLabel: sections.batchLabel,
            programCode: programs.code,
          })
          .from(subjectOfferings)
          .innerJoin(subjects, eq(subjects.id, subjectOfferings.subjectId))
          .innerJoin(semesters, eq(semesters.id, subjectOfferings.semesterId))
          .innerJoin(sections, eq(sections.id, subjectOfferings.sectionId))
          .innerJoin(programs, eq(programs.id, sections.programId))
          .where(eq(subjectOfferings.id, offeringId))
          .limit(1);

        if (!offering) {
          throw new HttpError(404, 'NOT_FOUND', 'Subject offering not found.');
        }

        res.json({ offering });
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
