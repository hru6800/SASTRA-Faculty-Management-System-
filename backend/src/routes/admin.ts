import { Router } from 'express';
import { and, desc, eq, ilike, gte, lt } from 'drizzle-orm';
import { z } from 'zod';
import {
  academicYearSchema,
  bellPeriodsSchema,
  createFacultyAccountSchema,
  departmentSchema,
  facultyAssignmentSchema,
  programSchema,
  resetFacultyPasswordSchema,
  sectionSchema,
  semesterSchema,
  subjectOfferingSchema,
  subjectSchema,
  updateFacultyAccountSchema,
} from '@sastra/shared';
import type { AppDatabase } from '../db/index.js';
import {
  academicYears,
  auditLogs,
  departments,
  facultyAssignments,
  facultyProfiles,
  institutionSettings,
  programs,
  sections,
  semesters,
  subjectOfferings,
  subjects,
  userSessions,
  users,
} from '../db/schema.js';
import type { AppEnv } from '../config/env.js';
import { writeAuditLog } from '../lib/audit.js';
import { hashPassword } from '../lib/password.js';
import type { SupabaseAuthAdapter } from '../lib/supabase.js';
import { requireAuth } from '../middleware/auth.js';
import { HttpError } from '../middleware/error.js';
import { requireRole } from '../middleware/rbac.js';

export function createAdminRouter(
  db: AppDatabase,
  env: AppEnv,
  supabaseAuth: SupabaseAuthAdapter,
): Router {
  const router = Router();
  router.use(requireAuth(db, env), requireRole('ADMIN'));

  // -------------------------------------------------------------------------
  // Faculty Accounts
  // -------------------------------------------------------------------------
  router.get('/faculty', async (_req, res, next) => {
    try {
      const rows = await db
        .select({
          userId: users.id,
          email: users.email,
          role: users.role,
          isActive: users.isActive,
          mustResetPassword: users.mustResetPassword,
          lastLoginAt: users.lastLoginAt,
          createdAt: users.createdAt,
          profileId: facultyProfiles.id,
          facultyCode: facultyProfiles.facultyCode,
          fullName: facultyProfiles.fullName,
          designation: facultyProfiles.designation,
          departmentId: facultyProfiles.departmentId,
          departmentCode: departments.code,
          departmentName: departments.name,
          phone: facultyProfiles.phone,
          canImportExcel: facultyProfiles.canImportExcel,
        })
        .from(users)
        .leftJoin(facultyProfiles, eq(facultyProfiles.userId, users.id))
        .leftJoin(departments, eq(departments.id, facultyProfiles.departmentId))
        .orderBy(facultyProfiles.fullName, users.email);

      res.json({ items: rows });
    } catch (err) {
      next(err);
    }
  });

  router.post('/faculty', async (req, res, next) => {
    try {
      const input = createFacultyAccountSchema.parse(req.body);
      const email = input.email.toLowerCase();

      let supabaseUserId: string | null = null;
      if (supabaseAuth.enabled) {
        const sbUser = await supabaseAuth.createAuthUser(email, input.password);
        supabaseUserId = sbUser.supabaseUserId;
      }

      const passwordHash = await hashPassword(input.password);

      const created = await db.transaction(async (tx) => {
        const [newUser] = await tx
          .insert(users)
          .values({
            email,
            supabaseAuthId: supabaseUserId,
            passwordHash,
            role: input.role,
            isActive: input.isActive,
            mustResetPassword: false,
          })
          .returning();

        if (!newUser) {
          throw new Error('Failed to insert user');
        }

        const [newProfile] = await tx
          .insert(facultyProfiles)
          .values({
            userId: newUser.id,
            facultyCode: input.facultyCode.toUpperCase(),
            fullName: input.fullName,
            designation: input.designation ?? null,
            departmentId: input.departmentId ?? null,
            phone: input.phone ?? null,
            canImportExcel: input.canImportExcel,
          })
          .returning();

        return { user: newUser, profile: newProfile };
      });

      await writeAuditLog(db, {
        actorUserId: req.authUser?.id,
        actorEmail: req.authUser?.email,
        action: 'FACULTY_ACCOUNT_CREATED',
        entityType: 'user',
        entityId: created.user.id,
        newValues: {
          email: created.user.email,
          role: created.user.role,
          facultyCode: created.profile?.facultyCode,
          fullName: created.profile?.fullName,
          isActive: created.user.isActive,
        },
        ipAddress: req.ip ?? null,
      });

      res.status(201).json({
        item: {
          userId: created.user.id,
          email: created.user.email,
          role: created.user.role,
          isActive: created.user.isActive,
          profileId: created.profile?.id,
          facultyCode: created.profile?.facultyCode,
          fullName: created.profile?.fullName,
          designation: created.profile?.designation,
          departmentId: created.profile?.departmentId,
          phone: created.profile?.phone,
          canImportExcel: created.profile?.canImportExcel,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/faculty/:userId', async (req, res, next) => {
    try {
      const userId = req.params.userId;
      if (!userId) throw new HttpError(400, 'BAD_REQUEST', 'User ID required');
      const input = updateFacultyAccountSchema.parse(req.body);

      const existingRows = await db
        .select({ user: users, profile: facultyProfiles })
        .from(users)
        .leftJoin(facultyProfiles, eq(facultyProfiles.userId, users.id))
        .where(eq(users.id, userId))
        .limit(1);

      const existing = existingRows[0];
      if (!existing) {
        throw new HttpError(404, 'NOT_FOUND', 'Faculty account not found.');
      }

      if (req.authUser?.id === userId && input.isActive === false) {
        throw new HttpError(
          400,
          'SELF_DEACTIVATE_BLOCKED',
          'You cannot deactivate your own active administrator account.',
        );
      }

      await db.transaction(async (tx) => {
        if (input.role !== undefined || input.isActive !== undefined) {
          await tx
            .update(users)
            .set({
              role: input.role ?? existing.user.role,
              isActive: input.isActive ?? existing.user.isActive,
              updatedAt: new Date(),
            })
            .where(eq(users.id, userId));
        }

        if (
          existing.profile &&
          (input.fullName !== undefined ||
            input.designation !== undefined ||
            input.departmentId !== undefined ||
            input.phone !== undefined ||
            input.canImportExcel !== undefined)
        ) {
          await tx
            .update(facultyProfiles)
            .set({
              fullName: input.fullName ?? existing.profile.fullName,
              designation:
                input.designation !== undefined
                  ? input.designation
                  : existing.profile.designation,
              departmentId:
                input.departmentId !== undefined
                  ? input.departmentId
                  : existing.profile.departmentId,
              phone: input.phone !== undefined ? input.phone : existing.profile.phone,
              canImportExcel:
                input.canImportExcel ?? existing.profile.canImportExcel,
              updatedAt: new Date(),
            })
            .where(eq(facultyProfiles.userId, userId));
        }

        // Revoke active sessions immediately when account is deactivated
        if (input.isActive === false) {
          await tx
            .update(userSessions)
            .set({ revokedAt: new Date() })
            .where(eq(userSessions.userId, userId));
        }
      });

      if (supabaseAuth.enabled && existing.user.supabaseAuthId && input.isActive !== undefined) {
        await supabaseAuth.updateAuthUser(existing.user.supabaseAuthId, {
          banDuration: input.isActive ? 'none' : '876000h',
        });
      }

      await writeAuditLog(db, {
        actorUserId: req.authUser?.id,
        actorEmail: req.authUser?.email,
        action: 'FACULTY_ACCOUNT_UPDATED',
        entityType: 'user',
        entityId: userId,
        oldValues: {
          role: existing.user.role,
          isActive: existing.user.isActive,
          fullName: existing.profile?.fullName,
          canImportExcel: existing.profile?.canImportExcel,
        },
        newValues: input as Record<string, unknown>,
        ipAddress: req.ip ?? null,
      });

      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.post('/faculty/:userId/reset-password', async (req, res, next) => {
    try {
      const userId = req.params.userId;
      if (!userId) throw new HttpError(400, 'BAD_REQUEST', 'User ID required');
      const input = resetFacultyPasswordSchema.parse(req.body);

      const [existing] = await db
        .select()
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);
      if (!existing) {
        throw new HttpError(404, 'NOT_FOUND', 'User not found.');
      }

      const passwordHash = await hashPassword(input.newPassword);
      if (supabaseAuth.enabled && existing.supabaseAuthId) {
        await supabaseAuth.updateAuthUser(existing.supabaseAuthId, {
          password: input.newPassword,
        });
      }

      await db.transaction(async (tx) => {
        await tx
          .update(users)
          .set({
            passwordHash,
            mustResetPassword: input.mustResetPassword,
            updatedAt: new Date(),
          })
          .where(eq(users.id, userId));
        await tx
          .update(userSessions)
          .set({ revokedAt: new Date() })
          .where(eq(userSessions.userId, userId));
      });

      await writeAuditLog(db, {
        actorUserId: req.authUser?.id,
        actorEmail: req.authUser?.email,
        action: 'FACULTY_PASSWORD_RESET',
        entityType: 'user',
        entityId: userId,
        ipAddress: req.ip ?? null,
      });

      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // -------------------------------------------------------------------------
  // Departments
  // -------------------------------------------------------------------------
  router.get('/departments', async (_req, res, next) => {
    try {
      const items = await db.select().from(departments).orderBy(departments.code);
      res.json({ items });
    } catch (err) {
      next(err);
    }
  });

  router.post('/departments', async (req, res, next) => {
    try {
      const input = departmentSchema.parse(req.body);
      const [item] = await db.insert(departments).values(input).returning();
      await writeAuditLog(db, {
        actorUserId: req.authUser?.id,
        actorEmail: req.authUser?.email,
        action: 'DEPARTMENT_CREATED',
        entityType: 'department',
        entityId: item?.id,
        newValues: input,
        ipAddress: req.ip ?? null,
      });
      res.status(201).json({ item });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/departments/:id', async (req, res, next) => {
    try {
      const id = req.params.id!;
      const input = departmentSchema.partial().parse(req.body);
      const [item] = await db
        .update(departments)
        .set({ ...input, updatedAt: new Date() })
        .where(eq(departments.id, id))
        .returning();
      if (!item) throw new HttpError(404, 'NOT_FOUND', 'Department not found.');
      res.json({ item });
    } catch (err) {
      next(err);
    }
  });

  // -------------------------------------------------------------------------
  // Programs
  // -------------------------------------------------------------------------
  router.get('/programs', async (_req, res, next) => {
    try {
      const items = await db
        .select({
          id: programs.id,
          departmentId: programs.departmentId,
          departmentCode: departments.code,
          departmentName: departments.name,
          code: programs.code,
          name: programs.name,
          degreeType: programs.degreeType,
          durationYears: programs.durationYears,
          isActive: programs.isActive,
        })
        .from(programs)
        .innerJoin(departments, eq(departments.id, programs.departmentId))
        .orderBy(programs.code);
      res.json({ items });
    } catch (err) {
      next(err);
    }
  });

  router.post('/programs', async (req, res, next) => {
    try {
      const input = programSchema.parse(req.body);
      const [item] = await db.insert(programs).values(input).returning();
      await writeAuditLog(db, {
        actorUserId: req.authUser?.id,
        actorEmail: req.authUser?.email,
        action: 'PROGRAM_CREATED',
        entityType: 'program',
        entityId: item?.id,
        newValues: input,
        ipAddress: req.ip ?? null,
      });
      res.status(201).json({ item });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/programs/:id', async (req, res, next) => {
    try {
      const id = req.params.id!;
      const input = programSchema.partial().parse(req.body);
      const [item] = await db
        .update(programs)
        .set({ ...input, updatedAt: new Date() })
        .where(eq(programs.id, id))
        .returning();
      if (!item) throw new HttpError(404, 'NOT_FOUND', 'Program not found.');
      res.json({ item });
    } catch (err) {
      next(err);
    }
  });

  // -------------------------------------------------------------------------
  // Academic Years & Semesters
  // -------------------------------------------------------------------------
  router.get('/academic-years', async (_req, res, next) => {
    try {
      const items = await db
        .select()
        .from(academicYears)
        .orderBy(desc(academicYears.startDate));
      res.json({ items });
    } catch (err) {
      next(err);
    }
  });

  router.post('/academic-years', async (req, res, next) => {
    try {
      const input = academicYearSchema.parse(req.body);
      const item = await db.transaction(async (tx) => {
        if (input.isCurrent) {
          await tx.update(academicYears).set({ isCurrent: false });
        }
        const [created] = await tx.insert(academicYears).values(input).returning();
        return created;
      });
      await writeAuditLog(db, {
        actorUserId: req.authUser?.id,
        actorEmail: req.authUser?.email,
        action: 'ACADEMIC_YEAR_CREATED',
        entityType: 'academic_year',
        entityId: item?.id,
        newValues: input,
        ipAddress: req.ip ?? null,
      });
      res.status(201).json({ item });
    } catch (err) {
      next(err);
    }
  });

  router.get('/semesters', async (_req, res, next) => {
    try {
      const items = await db
        .select({
          id: semesters.id,
          academicYearId: semesters.academicYearId,
          academicYearLabel: academicYears.label,
          code: semesters.code,
          name: semesters.name,
          semesterNumber: semesters.semesterNumber,
          termType: semesters.termType,
          startDate: semesters.startDate,
          endDate: semesters.endDate,
          isCurrent: semesters.isCurrent,
          isActive: semesters.isActive,
        })
        .from(semesters)
        .innerJoin(academicYears, eq(academicYears.id, semesters.academicYearId))
        .orderBy(desc(semesters.startDate));
      res.json({ items });
    } catch (err) {
      next(err);
    }
  });

  router.post('/semesters', async (req, res, next) => {
    try {
      const input = semesterSchema.parse(req.body);
      const item = await db.transaction(async (tx) => {
        if (input.isCurrent) {
          await tx.update(semesters).set({ isCurrent: false });
        }
        const [created] = await tx.insert(semesters).values(input).returning();
        return created;
      });
      await writeAuditLog(db, {
        actorUserId: req.authUser?.id,
        actorEmail: req.authUser?.email,
        action: 'SEMESTER_CREATED',
        entityType: 'semester',
        entityId: item?.id,
        newValues: input,
        ipAddress: req.ip ?? null,
      });
      res.status(201).json({ item });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/semesters/:id', async (req, res, next) => {
    try {
      const id = req.params.id!;
      const body = req.body as { isCurrent?: boolean; isActive?: boolean };
      const item = await db.transaction(async (tx) => {
        if (body.isCurrent) {
          await tx.update(semesters).set({ isCurrent: false });
        }
        const [updated] = await tx
          .update(semesters)
          .set({
            ...(body.isCurrent !== undefined ? { isCurrent: body.isCurrent } : {}),
            ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
            updatedAt: new Date(),
          })
          .where(eq(semesters.id, id))
          .returning();
        return updated;
      });
      if (!item) throw new HttpError(404, 'NOT_FOUND', 'Semester not found.');
      res.json({ item });
    } catch (err) {
      next(err);
    }
  });

  // -------------------------------------------------------------------------
  // Sections
  // -------------------------------------------------------------------------
  router.get('/sections', async (_req, res, next) => {
    try {
      const items = await db
        .select({
          id: sections.id,
          programId: sections.programId,
          programCode: programs.code,
          programName: programs.name,
          semesterId: sections.semesterId,
          semesterCode: semesters.code,
          semesterName: semesters.name,
          batchLabel: sections.batchLabel,
          name: sections.name,
          defaultRoom: sections.defaultRoom,
          isActive: sections.isActive,
        })
        .from(sections)
        .innerJoin(programs, eq(programs.id, sections.programId))
        .innerJoin(semesters, eq(semesters.id, sections.semesterId))
        .orderBy(programs.code, semesters.code, sections.name);
      res.json({ items });
    } catch (err) {
      next(err);
    }
  });

  router.post('/sections', async (req, res, next) => {
    try {
      const input = sectionSchema.parse(req.body);
      const [item] = await db
        .insert(sections)
        .values({
          ...input,
          defaultRoom: input.defaultRoom ?? null,
        })
        .returning();
      await writeAuditLog(db, {
        actorUserId: req.authUser?.id,
        actorEmail: req.authUser?.email,
        action: 'SECTION_CREATED',
        entityType: 'section',
        entityId: item?.id,
        newValues: input,
        ipAddress: req.ip ?? null,
      });
      res.status(201).json({ item });
    } catch (err) {
      next(err);
    }
  });

  // -------------------------------------------------------------------------
  // Subjects & Subject Offerings
  // -------------------------------------------------------------------------
  router.get('/subjects', async (_req, res, next) => {
    try {
      const items = await db
        .select({
          id: subjects.id,
          departmentId: subjects.departmentId,
          departmentCode: departments.code,
          departmentName: departments.name,
          code: subjects.code,
          name: subjects.name,
          credits: subjects.credits,
          subjectType: subjects.subjectType,
          isActive: subjects.isActive,
        })
        .from(subjects)
        .innerJoin(departments, eq(departments.id, subjects.departmentId))
        .orderBy(subjects.code);
      res.json({ items });
    } catch (err) {
      next(err);
    }
  });

  router.post('/subjects', async (req, res, next) => {
    try {
      const input = subjectSchema.parse(req.body);
      const [item] = await db
        .insert(subjects)
        .values({
          departmentId: input.departmentId,
          code: input.code,
          name: input.name,
          credits: input.credits != null ? String(input.credits) : null,
          subjectType: input.subjectType,
          isActive: input.isActive,
        })
        .returning();
      await writeAuditLog(db, {
        actorUserId: req.authUser?.id,
        actorEmail: req.authUser?.email,
        action: 'SUBJECT_CREATED',
        entityType: 'subject',
        entityId: item?.id,
        newValues: input,
        ipAddress: req.ip ?? null,
      });
      res.status(201).json({ item });
    } catch (err) {
      next(err);
    }
  });

  router.get('/offerings', async (_req, res, next) => {
    try {
      const items = await db
        .select({
          id: subjectOfferings.id,
          subjectId: subjectOfferings.subjectId,
          subjectCode: subjects.code,
          subjectName: subjects.name,
          subjectType: subjects.subjectType,
          credits: subjects.credits,
          academicYearId: subjectOfferings.academicYearId,
          academicYearLabel: academicYears.label,
          semesterId: subjectOfferings.semesterId,
          semesterCode: semesters.code,
          semesterName: semesters.name,
          sectionId: subjectOfferings.sectionId,
          sectionName: sections.name,
          batchLabel: sections.batchLabel,
          programCode: programs.code,
          isActive: subjectOfferings.isActive,
        })
        .from(subjectOfferings)
        .innerJoin(subjects, eq(subjects.id, subjectOfferings.subjectId))
        .innerJoin(academicYears, eq(academicYears.id, subjectOfferings.academicYearId))
        .innerJoin(semesters, eq(semesters.id, subjectOfferings.semesterId))
        .innerJoin(sections, eq(sections.id, subjectOfferings.sectionId))
        .innerJoin(programs, eq(programs.id, sections.programId))
        .orderBy(semesters.code, subjects.code, sections.name);
      res.json({ items });
    } catch (err) {
      next(err);
    }
  });

  router.post('/offerings', async (req, res, next) => {
    try {
      const input = subjectOfferingSchema.parse(req.body);
      const [item] = await db.insert(subjectOfferings).values(input).returning();
      await writeAuditLog(db, {
        actorUserId: req.authUser?.id,
        actorEmail: req.authUser?.email,
        action: 'SUBJECT_OFFERING_CREATED',
        entityType: 'subject_offering',
        entityId: item?.id,
        newValues: input,
        ipAddress: req.ip ?? null,
      });
      res.status(201).json({ item });
    } catch (err) {
      next(err);
    }
  });

  // -------------------------------------------------------------------------
  // Faculty Assignments
  // -------------------------------------------------------------------------
  router.get('/assignments', async (_req, res, next) => {
    try {
      const items = await db
        .select({
          id: facultyAssignments.id,
          facultyId: facultyAssignments.facultyId,
          facultyCode: facultyProfiles.facultyCode,
          facultyName: facultyProfiles.fullName,
          subjectOfferingId: facultyAssignments.subjectOfferingId,
          roleType: facultyAssignments.roleType,
          isActive: facultyAssignments.isActive,
          subjectCode: subjects.code,
          subjectName: subjects.name,
          semesterCode: semesters.code,
          semesterName: semesters.name,
          academicYearLabel: academicYears.label,
          sectionId: sections.id,
          sectionName: sections.name,
          batchLabel: sections.batchLabel,
          programCode: programs.code,
          createdAt: facultyAssignments.createdAt,
        })
        .from(facultyAssignments)
        .innerJoin(facultyProfiles, eq(facultyProfiles.id, facultyAssignments.facultyId))
        .innerJoin(
          subjectOfferings,
          eq(subjectOfferings.id, facultyAssignments.subjectOfferingId),
        )
        .innerJoin(subjects, eq(subjects.id, subjectOfferings.subjectId))
        .innerJoin(semesters, eq(semesters.id, subjectOfferings.semesterId))
        .innerJoin(academicYears, eq(academicYears.id, subjectOfferings.academicYearId))
        .innerJoin(sections, eq(sections.id, subjectOfferings.sectionId))
        .innerJoin(programs, eq(programs.id, sections.programId))
        .orderBy(desc(facultyAssignments.createdAt));
      res.json({ items });
    } catch (err) {
      next(err);
    }
  });

  router.post('/assignments', async (req, res, next) => {
    try {
      const input = facultyAssignmentSchema.parse(req.body);
      const [item] = await db
        .insert(facultyAssignments)
        .values({
          ...input,
          assignedBy: req.authUser?.id ?? null,
        })
        .returning();

      await writeAuditLog(db, {
        actorUserId: req.authUser?.id,
        actorEmail: req.authUser?.email,
        action: 'FACULTY_ASSIGNMENT_CREATED',
        entityType: 'faculty_assignment',
        entityId: item?.id,
        newValues: input,
        ipAddress: req.ip ?? null,
      });

      res.status(201).json({ item });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/assignments/:id', async (req, res, next) => {
    try {
      const id = req.params.id!;
      const body = req.body as { isActive?: boolean; roleType?: string };
      const [item] = await db
        .update(facultyAssignments)
        .set({
          ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
          ...(body.roleType !== undefined ? { roleType: body.roleType } : {}),
          updatedAt: new Date(),
        })
        .where(eq(facultyAssignments.id, id))
        .returning();
      if (!item) throw new HttpError(404, 'NOT_FOUND', 'Assignment not found.');

      await writeAuditLog(db, {
        actorUserId: req.authUser?.id,
        actorEmail: req.authUser?.email,
        action: 'FACULTY_ASSIGNMENT_UPDATED',
        entityType: 'faculty_assignment',
        entityId: id,
        newValues: { isActive: item.isActive, roleType: item.roleType },
        ipAddress: req.ip ?? null,
      });

      res.json({ item });
    } catch (err) {
      next(err);
    }
  });

  // -------------------------------------------------------------------------
  // Institution Settings & Audit Logs
  // -------------------------------------------------------------------------
  router.get('/settings', async (_req, res, next) => {
    try {
      const items = await db
        .select()
        .from(institutionSettings)
        .orderBy(institutionSettings.key);
      res.json({ items });
    } catch (err) {
      next(err);
    }
  });

  router.put('/settings/:key', async (req, res, next) => {
    try {
      const key = req.params.key!;
      const { value, description } = req.body as {
        value: unknown;
        description?: string;
      };
      if (key === 'timezone') {
        try {
          if (typeof value !== 'string' || !value.trim()) throw new Error();
          new Intl.DateTimeFormat('en', { timeZone: value }).format();
        } catch {
          throw new HttpError(400, 'INVALID_TIMEZONE', 'Enter a valid IANA timezone.');
        }
      }
      if (key === 'bell_periods') bellPeriodsSchema.parse(value);
      const [item] = await db
        .insert(institutionSettings)
        .values({
          key,
          value,
          description: description ?? null,
          updatedBy: req.authUser?.id ?? null,
        })
        .onConflictDoUpdate({
          target: institutionSettings.key,
          set: {
            value,
            description: description ?? undefined,
            updatedBy: req.authUser?.id ?? null,
            updatedAt: new Date(),
          },
        })
        .returning();

      await writeAuditLog(db, {
        actorUserId: req.authUser?.id,
        actorEmail: req.authUser?.email,
        action: 'INSTITUTION_SETTING_UPDATED',
        entityType: 'institution_setting',
        entityId: key,
        newValues: { value },
        ipAddress: req.ip ?? null,
      });

      res.json({ item });
    } catch (err) {
      next(err);
    }
  });

  router.get('/audit-logs', async (req, res, next) => {
    try {
      const term = z.string().trim().max(160).optional();
      const q = z.object({action:term,actor:term,entity:term,from:z.string().datetime().optional(),
        until:z.string().datetime().optional(),page:z.coerce.number().int().min(1).max(100000).default(1)}).parse(req.query);
      if (q.from && q.until && Date.parse(q.from)>=Date.parse(q.until)) throw new HttpError(400,'DATE_RANGE','Choose a valid date range.');
      const items = await db
        .select({id:auditLogs.id,actorEmail:auditLogs.actorEmail,action:auditLogs.action,entityType:auditLogs.entityType,
          entityId:auditLogs.entityId,ipAddress:auditLogs.ipAddress,createdAt:auditLogs.createdAt})
        .from(auditLogs)
        .where(and(q.action ? ilike(auditLogs.action,`%${q.action}%`) : undefined,
          q.actor ? ilike(auditLogs.actorEmail,`%${q.actor}%`) : undefined,
          q.entity ? ilike(auditLogs.entityType,`%${q.entity}%`) : undefined,
          q.from ? gte(auditLogs.createdAt,new Date(q.from)) : undefined,
          q.until ? lt(auditLogs.createdAt,new Date(q.until)) : undefined))
        .orderBy(desc(auditLogs.createdAt),desc(auditLogs.id))
        .offset((q.page-1)*100).limit(101);
      res.json({ items:items.slice(0,100),hasMore:items.length>100 });
    } catch (err) {
      next(err);
    }
  });

  // Verify admin-only academic year / semester listing helper
  router.get('/overview', async (_req, res, next) => {
    try {
      const [allDepts, allFaculty, allSubjects, allSections, allAssignments, currentSem] =
        await Promise.all([
          db.select().from(departments),
          db.select().from(users).where(eq(users.role, 'FACULTY')),
          db.select().from(subjects),
          db.select().from(sections),
          db.select().from(facultyAssignments).where(eq(facultyAssignments.isActive, true)),
          db.select().from(semesters).where(eq(semesters.isCurrent, true)).limit(1),
        ]);

      res.json({
        counts: {
          departments: allDepts.length,
          faculty: allFaculty.length,
          subjects: allSubjects.length,
          sections: allSections.length,
          activeAssignments: allAssignments.length,
        },
        currentSemester: currentSem[0] ?? null,
      });
    } catch (err) {
      next(err);
    }
  });

  // Keep reference to `and` so eslint doesn't complain if unused later
  void and;

  return router;
}
