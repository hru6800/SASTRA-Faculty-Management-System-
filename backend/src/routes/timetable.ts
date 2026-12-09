import { Router, type Request, type RequestHandler } from 'express';
import { alias } from 'drizzle-orm/pg-core';
import {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  or,
  notExists,
  inArray,
  lte,
  sql,
  type SQL,
} from 'drizzle-orm';
import {
  cancelSessionSchema,
  createExtraSessionSchema,
  createHolidaySchema,
  createTimetableEntrySchema,
  demoClockSchema,
  generateSessionsSchema,
  rescheduleSessionSchema,
  type ClassSessionDTO,
  type SessionEntryType,
  type SessionKind,
  type SessionRecordStatus,
} from '@sastra/shared';
import type { AppEnv } from '../config/env.js';
import type { AppDatabase } from '../db/index.js';
import {
  academicHolidays,
  academicYears,
  attendanceSessions,
  auditLogs,
  classSessions,
  facultyAssignments,
  facultyProfiles,
  institutionSettings,
  programs,
  sections,
  semesters,
  studentEnrollments,
  subjectOfferings,
  subjects,
  timetableEntries,
} from '../db/schema.js';
import { writeAuditLog } from '../lib/audit.js';
import {
  type SessionStatusInput,
  campusInstant,
  computeWeeklyTeachingHours,
  deriveStatusesForSessions,
  getLocalDateTimeParts,
} from '../lib/sessionStatus.js';
import {
  getEffectiveNow,
  getInstitutionalRuntimeSettings,
} from '../lib/settings.js';
import {
  type ScheduleDatabase,
  detectClassSessionConflicts,
  detectTimetableEntryConflicts,
  generateSessionsFromTimetable,
} from '../lib/timetableValidation.js';
import { requireAuth } from '../middleware/auth.js';
import { HttpError } from '../middleware/error.js';
import { requireRole } from '../middleware/rbac.js';

async function currentAndNextDates(db: AppDatabase, scope: SQL[], localDate: string): Promise<SQL> {
  const [later] = await db.select({ id: classSessions.id }).from(classSessions)
    .where(and(...scope, gt(classSessions.sessionDate, localDate), eq(classSessions.status, 'SCHEDULED')))
    .orderBy(classSessions.sessionDate, classSessions.startTime, classSessions.id).limit(1);
  return or(eq(classSessions.sessionDate, localDate), later ? eq(classSessions.id, later.id) : undefined)!;
}

export async function loadAndDeriveSessions(
  db: Pick<AppDatabase, 'select'>,
  whereConditions: SQL[],
  settings?: Awaited<ReturnType<typeof getInstitutionalRuntimeSettings>>,
  now?: Date,
  statusContext: SessionStatusInput[] = [],
): Promise<{
  timezone: string;
  localNowDate: string;
  localNowTime: string;
  settings: Awaited<ReturnType<typeof getInstitutionalRuntimeSettings>>;
  sessions: ClassSessionDTO[];
}> {
  settings ??= await getInstitutionalRuntimeSettings(db);
  const effectiveNow = now ?? getEffectiveNow(settings.demoClock);
  const localNow = getLocalDateTimeParts(effectiveNow, settings.timezone);

  const replacement = alias(classSessions, 'replacement');
  const rows = await db
    .select({
      session: classSessions,
      movedDate: replacement.sessionDate,
      movedStart: replacement.startTime,
      movedEnd: replacement.endTime,
      hasConflict: sql<boolean>`${classSessions.status} = 'SCHEDULED' and exists (
        select 1 from class_sessions other where other.id <> ${classSessions.id}
          and other.status = 'SCHEDULED' and other.session_date = ${classSessions.sessionDate}
          and other.start_time < ${classSessions.endTime} and other.end_time > ${classSessions.startTime}
          and (other.faculty_id = ${classSessions.facultyId} or other.section_id = ${classSessions.sectionId}
            or nullif(lower(trim(other.room)), '') = lower(trim(${classSessions.room})))
      )`,
      ayLabel: academicYears.label,
      semCode: semesters.code,
      semName: semesters.name,
      facultyCode: facultyProfiles.facultyCode,
      facultyName: facultyProfiles.fullName,
      subjectCode: subjects.code,
      subjectName: subjects.name,
      subjectType: subjects.subjectType,
      sectionName: sections.name,
      batchLabel: sections.batchLabel,
      programCode: programs.code,
      programName: programs.name,
      attendanceId: attendanceSessions.id,
      attendanceSubmittedAt: attendanceSessions.submittedAt,
    })
    .from(classSessions)
    .innerJoin(academicYears, eq(academicYears.id, classSessions.academicYearId))
    .innerJoin(semesters, eq(semesters.id, classSessions.semesterId))
    .innerJoin(facultyProfiles, eq(facultyProfiles.id, classSessions.facultyId))
    .leftJoin(subjectOfferings, eq(subjectOfferings.id, classSessions.subjectOfferingId))
    .leftJoin(subjects, eq(subjects.id, subjectOfferings.subjectId))
    .leftJoin(sections, eq(sections.id, classSessions.sectionId))
    .leftJoin(programs, eq(programs.id, sections.programId))
    .leftJoin(replacement, eq(replacement.id, classSessions.rescheduledToSessionId))
    .leftJoin(attendanceSessions, eq(attendanceSessions.classSessionId, classSessions.id))
    .where(whereConditions.length > 0 ? and(...whereConditions) : undefined)
    .orderBy(asc(classSessions.sessionDate), asc(classSessions.startTime));

  // Enrolled student counts per sectionId
  const sectionIds = Array.from(
    new Set(
      rows
        .map((r) => r.session.sectionId)
        .filter((id): id is string => Boolean(id)),
    ),
  );
  const countMap = new Map<string, number>();
  if (sectionIds.length > 0) {
    const counts = await db
      .select({
        sectionId: studentEnrollments.sectionId,
        count: sql<number>`count(*)::int`,
      })
      .from(studentEnrollments)
      .where(
        and(
          inArray(studentEnrollments.sectionId, sectionIds),
          eq(studentEnrollments.status, 'ENROLLED'),
        ),
      )
      .groupBy(studentEnrollments.sectionId);
    for (const c of counts) {
      countMap.set(c.sectionId, c.count);
    }
  }

  const derivedMap = deriveStatusesForSessions(
    [...statusContext, ...rows.map((r) => ({
      id: r.session.id,
      sessionDate: r.session.sessionDate,
      startTime: r.session.startTime,
      endTime: r.session.endTime,
      recordStatus: r.session.status as SessionRecordStatus,
      entryType: r.session.entryType as SessionEntryType,
      attendanceSubmitted: Boolean(r.attendanceId),
    }))],
    {
      now: effectiveNow,
      timezone: settings.timezone,
      advanceAttendanceAllowed: settings.advanceAttendanceAllowed,
    },
  );

  const sessions: ClassSessionDTO[] = rows.map((r) => ({
    id: r.session.id,
    timetableEntryId: r.session.timetableEntryId,
    academicYearId: r.session.academicYearId,
    academicYearLabel: r.ayLabel,
    semesterId: r.session.semesterId,
    semesterCode: r.semCode,
    semesterName: r.semName,
    facultyId: r.session.facultyId,
    facultyCode: r.facultyCode,
    facultyName: r.facultyName,
    subjectOfferingId: r.session.subjectOfferingId,
    subjectCode: r.subjectCode,
    subjectName: r.subjectName,
    subjectType: r.subjectType,
    sectionId: r.session.sectionId,
    sectionName: r.sectionName,
    programCode: r.programCode,
    programName: r.programName,
    batchLabel: r.batchLabel,
    entryType: r.session.entryType as SessionEntryType,
    title: r.session.title,
    sessionDate: r.session.sessionDate,
    periodLabel: r.session.periodLabel,
    startTime: r.session.startTime,
    endTime: r.session.endTime,
    room: r.session.room,
    sessionKind: r.session.sessionKind as SessionKind,
    recordStatus: r.session.status as SessionRecordStatus,
    rescheduledToSessionId: r.session.rescheduledToSessionId,
    rescheduledFromDate: r.session.rescheduledFromDate,
    rescheduledFromTime: r.session.rescheduledFromTime,
    cancellationReason: r.session.cancellationReason,
    topicNotes: r.session.topicNotes,
    enrolledStudentCount: r.session.sectionId
      ? (countMap.get(r.session.sectionId) ?? 0)
      : 0,
    attendanceSubmittedAt: r.attendanceSubmittedAt
      ? r.attendanceSubmittedAt.toISOString()
      : null,
    hasConflict: r.hasConflict,
    rescheduledTo: r.movedDate && r.movedStart && r.movedEnd
      ? { date: r.movedDate, startTime: r.movedStart, endTime: r.movedEnd } : null,
    derivedStatus: derivedMap.get(r.session.id)!,
  }));

  return {
    timezone: settings.timezone,
    localNowDate: localNow.localDate,
    localNowTime: localNow.localTime,
    settings,
    sessions,
  };
}

async function resolveScheduleSection(db: ScheduleDatabase, input: {
  academicYearId: string; semesterId: string; sectionId?: string | null; subjectOfferingId?: string | null;
}): Promise<string | null> {
  const [term] = await db.select().from(semesters).where(eq(semesters.id, input.semesterId));
  if (term?.academicYearId !== input.academicYearId) {
    throw new HttpError(400, 'INVALID_TERM', 'Choose a semester in the selected academic year.');
  }
  if (!input.subjectOfferingId) return input.sectionId ?? null;
  const [offering] = await db.select().from(subjectOfferings).where(eq(subjectOfferings.id, input.subjectOfferingId));
  if (offering?.semesterId !== input.semesterId || offering.academicYearId !== input.academicYearId ||
      (input.sectionId && offering.sectionId !== input.sectionId)) {
    throw new HttpError(400, 'INVALID_OFFERING', 'Choose an offering for the selected semester and section.');
  }
  return offering.sectionId;
}

export function createTimetableRouter(db: AppDatabase, env: AppEnv): Router {
  const router = Router();
  router.use(requireAuth(db, env), requireRole('ADMIN', 'FACULTY'));

  // Runtime timetable config (periods, timezone, demo clock)
  router.get('/config', async (_req, res, next) => {
    try {
      const settings = await getInstitutionalRuntimeSettings(db);
      const effectiveNow = getEffectiveNow(settings.demoClock);
      const local = getLocalDateTimeParts(effectiveNow, settings.timezone);
      res.json({
        timezone: settings.timezone,
        bellPeriods: settings.bellPeriods,
        demoClock: settings.demoClock,
        localNowDate: local.localDate,
        localNowTime: local.localTime,
        demoControlsEnabled: env.NODE_ENV !== 'production',
      });
    } catch (err) {
      next(err);
    }
  });

  // Demo clock setting (Admin always; Faculty allowed in non-production demo mode)
  router.put('/demo-clock', async (req, res, next) => {
    try {
      if (req.authUser?.role !== 'ADMIN' && env.NODE_ENV === 'production') {
        throw new HttpError(403, 'FORBIDDEN_ROLE', 'Only administrators can change demo clock.');
      }

      const requested = demoClockSchema.parse(req.body);
      let isoTime = requested.isoTime ?? null;
      if (requested.enabled && requested.localDate && requested.localTime) {
        const { timezone } = await getInstitutionalRuntimeSettings(db);
        const instant = campusInstant(requested.localDate, requested.localTime, timezone);
        const local = getLocalDateTimeParts(instant, timezone);
        if (local.localDate !== requested.localDate || local.localTime !== requested.localTime + ':00') {
          throw new HttpError(400, 'INVALID_DEMO_TIME', 'That local time is skipped by a clock change.');
        }
        isoTime = instant.toISOString();
      }
      const input = { enabled: requested.enabled, isoTime: requested.enabled ? isoTime : null };
      if (input.enabled && (!input.isoTime || Number.isNaN(new Date(input.isoTime).getTime()))) {
        throw new HttpError(400, 'INVALID_DEMO_TIME', 'Valid ISO date/time string required when enabling demo clock.');
      }

      await db
        .insert(institutionSettings)
        .values({
          key: 'demo_clock',
          value: input,
          description: 'Demo clock override for testing class statuses',
          updatedBy: req.authUser?.id ?? null,
        })
        .onConflictDoUpdate({
          target: institutionSettings.key,
          set: {
            value: input,
            updatedBy: req.authUser?.id ?? null,
            updatedAt: new Date(),
          },
        });

      await writeAuditLog(db, {
        actorUserId: req.authUser?.id,
        actorEmail: req.authUser?.email,
        action: 'DEMO_CLOCK_UPDATED',
        entityType: 'institution_setting',
        entityId: 'demo_clock',
        newValues: input,
        ipAddress: req.ip ?? null,
      });

      const settings = await getInstitutionalRuntimeSettings(db);
      const effectiveNow = getEffectiveNow(settings.demoClock);
      const local = getLocalDateTimeParts(effectiveNow, settings.timezone);

      res.json({
        demoClock: settings.demoClock,
        timezone: settings.timezone,
        localNowDate: local.localDate,
        localNowTime: local.localTime,
      });
    } catch (err) {
      next(err);
    }
  });

  // Faculty Dashboard payload with centrally computed status
  router.get('/dashboard', async (req, res, next) => {
    try {
      const settings = await getInstitutionalRuntimeSettings(db);
      const effectiveNow = getEffectiveNow(settings.demoClock);
      const localNow = getLocalDateTimeParts(effectiveNow, settings.timezone);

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

      const facultyProfileId =
        req.authUser?.role === 'ADMIN' && typeof req.query.facultyId === 'string' && req.query.facultyId
          ? req.query.facultyId
          : req.authUser?.facultyProfile?.id;

      const conditions: SQL[] = [];
      if (req.authUser?.role === 'FACULTY' && !facultyProfileId) {
        throw new HttpError(403, 'FORBIDDEN_SCOPE', 'Faculty profile not linked.');
      }
      if (facultyProfileId) {
        conditions.push(eq(classSessions.facultyId, facultyProfileId));
      }

      conditions.push(await currentAndNextDates(db, conditions, localNow.localDate));
      const derived = await loadAndDeriveSessions(db, conditions, settings, effectiveNow);
      const todaySessions = derived.sessions.filter(s => s.sessionDate === localNow.localDate);

      // Weekly teaching hours from recurring rules (excludes Mentor Meeting)
      const recurringEntries = facultyProfileId
        ? await db
            .select()
            .from(timetableEntries)
            .where(
              and(
                eq(timetableEntries.facultyId, facultyProfileId),
                eq(timetableEntries.isActive, true),
                ...(currentSemester ? [eq(timetableEntries.semesterId, currentSemester.id)] : []),
              ),
            )
        : [];
      const weeklyTeachingHours = computeWeeklyTeachingHours(
        recurringEntries.map((e) => ({
          entryType: e.entryType as SessionEntryType,
          startTime: e.startTime,
          endTime: e.endTime,
          isActive: e.isActive,
        })),
      );

      // Total distinct enrolled students in assigned active sections
      let totalAssignedStudents = 0;
      if (facultyProfileId) {
        const assignedSecRows = await db
          .select({ sectionId: subjectOfferings.sectionId })
          .from(subjectOfferings)
          .innerJoin(
            facultyAssignments,
            eq(facultyAssignments.subjectOfferingId, subjectOfferings.id),
          )
          .where(
            and(
              eq(facultyAssignments.facultyId, facultyProfileId),
              eq(facultyAssignments.isActive, true),
              eq(subjectOfferings.isActive, true),
              ...(currentSemester ? [eq(subjectOfferings.semesterId, currentSemester.id)] : []),
            ),
          );
        const secIds = Array.from(
          new Set(assignedSecRows.map((r) => r.sectionId).filter(Boolean)),
        );
        if (secIds.length > 0) {
          const cntRes = await db
            .select({ count: sql<number>`count(distinct ${studentEnrollments.studentId})::int` })
            .from(studentEnrollments)
            .where(
              and(
                inArray(studentEnrollments.sectionId, secIds),
                eq(studentEnrollments.status, 'ENROLLED'),
              ),
            );
          totalAssignedStudents = cntRes[0]?.count ?? 0;
        }
      }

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

      const classesScheduledToday = todaySessions.filter(
        (s) => s.recordStatus === 'SCHEDULED',
      ).length;
      const classesCompletedToday = todaySessions.filter(
        (s) => s.derivedStatus.classStatus === 'COMPLETED',
      ).length;
      const attendancePendingCount = todaySessions.filter(
        (s) => s.derivedStatus.isRedPending,
      ).length;
      const currentClass = todaySessions.find((s) => s.derivedStatus.isCurrent) ?? null;
      const nextClass = derived.sessions.find((s) => s.derivedStatus.isNext) ?? null;

      res.json({
        currentAcademicYear: currentAcademicYear ?? null,
        currentSemester: currentSemester ?? null,
        timezone: derived.timezone,
        localNowDate: derived.localNowDate,
        localNowTime: derived.localNowTime,
        demoClock: settings.demoClock,
        bellPeriods: settings.bellPeriods,
        stats: {
          classesScheduledToday,
          classesCompletedToday,
          attendancePendingCount,
          totalAssignedStudents,
          weeklyTeachingHours,
        },
        currentClass,
        nextClass,
        todaySessions,
        recentActivity,
      });
    } catch (err) {
      next(err);
    }
  });

  // Timetable sessions list (day / week / list views) with backend status & filters
  router.get('/sessions', async (req, res, next) => {
    try {
      const startDate =
        typeof req.query.startDate === 'string' && req.query.startDate
          ? req.query.startDate
          : undefined;
      const endDate =
        typeof req.query.endDate === 'string' && req.query.endDate
          ? req.query.endDate
          : undefined;
      const academicYearId =
        typeof req.query.academicYearId === 'string' && req.query.academicYearId
          ? req.query.academicYearId
          : undefined;
      const semesterId =
        typeof req.query.semesterId === 'string' && req.query.semesterId
          ? req.query.semesterId
          : undefined;
      const sectionId =
        typeof req.query.sectionId === 'string' && req.query.sectionId
          ? req.query.sectionId
          : undefined;
      const subjectId =
        typeof req.query.subjectId === 'string' && req.query.subjectId
          ? req.query.subjectId
          : undefined;
      const programId =
        typeof req.query.programId === 'string' && req.query.programId
          ? req.query.programId
          : undefined;

      const conditions: SQL[] = [];

      // Faculty users can ONLY view their own timetable sessions unless ADMIN
      if (req.authUser?.role === 'FACULTY') {
        const facultyId = req.authUser.facultyProfile?.id;
        if (!facultyId) {
          throw new HttpError(403, 'FORBIDDEN_SCOPE', 'Faculty profile not linked.');
        }
        conditions.push(eq(classSessions.facultyId, facultyId));
      } else if (typeof req.query.facultyId === 'string' && req.query.facultyId) {
        conditions.push(eq(classSessions.facultyId, req.query.facultyId));
      }

      const settings = await getInstitutionalRuntimeSettings(db);
      const now = getEffectiveNow(settings.demoClock);
      const { localDate } = getLocalDateTimeParts(now, settings.timezone);
      // Include the actual next meeting even when a filter or a week boundary hides it.
      const clockScope = await currentAndNextDates(db, conditions, localDate);
      const candidates = await db.select({
        id: classSessions.id, sessionDate: classSessions.sessionDate, startTime: classSessions.startTime,
        endTime: classSessions.endTime, recordStatus: classSessions.status, entryType: classSessions.entryType,
      }).from(classSessions).where(and(...conditions, clockScope, eq(classSessions.status, 'SCHEDULED')));
      if (startDate) conditions.push(gte(classSessions.sessionDate, startDate));
      if (endDate) conditions.push(lte(classSessions.sessionDate, endDate));
      if (academicYearId) conditions.push(eq(classSessions.academicYearId, academicYearId));
      if (semesterId) conditions.push(eq(classSessions.semesterId, semesterId));
      if (sectionId) conditions.push(eq(classSessions.sectionId, sectionId));

      if (subjectId) conditions.push(eq(subjects.id, subjectId));
      if (programId) conditions.push(eq(programs.id, programId));
      const derived = await loadAndDeriveSessions(db, conditions, settings, now,
        candidates.map(c => ({ ...c, recordStatus: 'SCHEDULED', entryType: c.entryType as SessionEntryType, attendanceSubmitted: false })));

      // Compute weekly teaching hours for the scoped faculty
      const targetFacultyId =
        req.authUser?.role === 'FACULTY'
          ? req.authUser.facultyProfile?.id
          : typeof req.query.facultyId === 'string' && req.query.facultyId
            ? req.query.facultyId
            : undefined;

      const recurring = targetFacultyId
        ? await db
            .select()
            .from(timetableEntries)
            .where(
              and(
                eq(timetableEntries.facultyId, targetFacultyId),
                eq(timetableEntries.isActive, true),
                ...(semesterId ? [eq(timetableEntries.semesterId, semesterId)] : []),
              ),
            )
        : [];

      const weeklyTeachingHours = computeWeeklyTeachingHours(
        recurring.map((e) => ({
          entryType: e.entryType as SessionEntryType,
          startTime: e.startTime,
          endTime: e.endTime,
          isActive: e.isActive,
        })),
      );

      res.json({
        timezone: derived.timezone,
        localNowDate: derived.localNowDate,
        localNowTime: derived.localNowTime,
        demoClock: derived.settings.demoClock,
        bellPeriods: derived.settings.bellPeriods,
        weeklyTeachingHours,
        sessions: derived.sessions,
      });
    } catch (err) {
      next(err);
    }
  });

  // Recurring weekly timetable entries (read)
  router.get('/entries', async (req, res, next) => {
    try {
      const conditions: SQL[] = [eq(timetableEntries.isActive, true)];
      if (req.authUser?.role === 'FACULTY') {
        const fid = req.authUser.facultyProfile?.id;
        if (!fid) throw new HttpError(403, 'FORBIDDEN_SCOPE', 'Faculty profile not linked.');
        conditions.push(eq(timetableEntries.facultyId, fid));
      } else if (typeof req.query.facultyId === 'string' && req.query.facultyId) {
        conditions.push(eq(timetableEntries.facultyId, req.query.facultyId));
      }

      if (typeof req.query.semesterId === 'string' && req.query.semesterId) {
        conditions.push(eq(timetableEntries.semesterId, req.query.semesterId));
      }

      const items = await db
        .select({
          id: timetableEntries.id,
          academicYearId: timetableEntries.academicYearId,
          academicYearLabel: academicYears.label,
          semesterId: timetableEntries.semesterId,
          semesterCode: semesters.code,
          facultyId: timetableEntries.facultyId,
          facultyCode: facultyProfiles.facultyCode,
          facultyName: facultyProfiles.fullName,
          subjectOfferingId: timetableEntries.subjectOfferingId,
          subjectCode: subjects.code,
          subjectName: subjects.name,
          sectionId: timetableEntries.sectionId,
          sectionName: sections.name,
          programCode: programs.code,
          entryType: timetableEntries.entryType,
          title: timetableEntries.title,
          dayOfWeek: timetableEntries.dayOfWeek,
          periodLabel: timetableEntries.periodLabel,
          startTime: timetableEntries.startTime,
          endTime: timetableEntries.endTime,
          room: timetableEntries.room,
          isLab: timetableEntries.isLab,
          notes: timetableEntries.notes,
        })
        .from(timetableEntries)
        .innerJoin(academicYears, eq(academicYears.id, timetableEntries.academicYearId))
        .innerJoin(semesters, eq(semesters.id, timetableEntries.semesterId))
        .innerJoin(facultyProfiles, eq(facultyProfiles.id, timetableEntries.facultyId))
        .leftJoin(subjectOfferings, eq(subjectOfferings.id, timetableEntries.subjectOfferingId))
        .leftJoin(subjects, eq(subjects.id, subjectOfferings.subjectId))
        .leftJoin(sections, eq(sections.id, timetableEntries.sectionId))
        .leftJoin(programs, eq(programs.id, sections.programId))
        .where(and(...conditions))
        .orderBy(asc(timetableEntries.dayOfWeek), asc(timetableEntries.startTime));

      const weeklyTeachingHours = computeWeeklyTeachingHours(
        items.map((e) => ({
          entryType: e.entryType as SessionEntryType,
          startTime: e.startTime,
          endTime: e.endTime,
          isActive: true,
        })),
      );

      res.json({ items, weeklyTeachingHours });
    } catch (err) {
      next(err);
    }
  });

  // Filter options for timetable view
  router.get('/filter-options', async (req, res, next) => {
    try {
      const [ays, sems, progs, secs, subs, facs] = await Promise.all([
        db.select().from(academicYears).orderBy(desc(academicYears.startDate)),
        db.select().from(semesters).orderBy(desc(semesters.startDate)),
        db.select().from(programs).orderBy(programs.code),
        db.select().from(sections).orderBy(sections.name),
        db.select().from(subjects).orderBy(subjects.code),
        req.authUser?.role === 'ADMIN'
          ? db.select().from(facultyProfiles).orderBy(facultyProfiles.fullName)
          : Promise.resolve([]),
      ]);
      res.json({
        academicYears: ays,
        semesters: sems,
        programs: progs,
        sections: secs,
        subjects: subs,
        faculty: facs,
      });
    } catch (err) {
      next(err);
    }
  });

  // =========================================================================
  // ADMIN-ONLY TIMETABLE SETUP, SESSION GENERATION, CANCELLATION & RESCHEDULE
  // =========================================================================
  // Serialize conflict checks and commit the change and its audit entry together.
  function scheduleWrite(work: (tx: ScheduleDatabase, req: Request) => Promise<{ status: number; body: unknown }>): RequestHandler {
    return async (req, res, next) => {
      try {
        const result = await db.transaction(async tx => {
          await tx.execute(sql`LOCK TABLE timetable_entries IN SHARE ROW EXCLUSIVE MODE`);
          return work(tx, req);
        });
        res.status(result.status).json(result.body);
      } catch (err) {
        next(err);
      }
    };
  }
  router.post('/admin/entries', requireRole('ADMIN'), scheduleWrite(async (db, req) => {
    const input = createTimetableEntrySchema.parse(req.body);

    if (input.entryType === 'TEACHING' && !input.subjectOfferingId) {
      throw new HttpError(
        400,
        'OFFERING_REQUIRED',
        'Teaching timetable entries must reference a Subject Offering.',
      );
    }

    const resolvedSectionId = await resolveScheduleSection(db, input);

    const conflicts = await detectTimetableEntryConflicts(db, {
      semesterId: input.semesterId,
      facultyId: input.facultyId,
      subjectOfferingId: input.subjectOfferingId ?? null,
      sectionId: resolvedSectionId,
      dayOfWeek: input.dayOfWeek,
      startTime: input.startTime,
      endTime: input.endTime,
      room: input.room ?? null,
    });

    if (conflicts.length > 0 && !input.overrideReason) {
      throw new HttpError(409, 'TIMETABLE_CONFLICT', conflicts.map(c => c.message).join(' '), { conflicts });
    }

    const [created] = await db
      .insert(timetableEntries)
      .values({
        academicYearId: input.academicYearId,
        semesterId: input.semesterId,
        facultyId: input.facultyId,
        subjectOfferingId: input.subjectOfferingId ?? null,
        sectionId: resolvedSectionId,
        entryType: input.entryType,
        title: input.title ?? null,
        dayOfWeek: input.dayOfWeek,
        periodLabel: input.periodLabel ?? null,
        startTime: input.startTime,
        endTime: input.endTime,
        room: input.room ?? null,
        isLab: input.isLab,
        notes: input.notes ?? null,
        overrideReason: conflicts.length > 0 ? input.overrideReason ?? null : null,
        createdBy: req.authUser?.id ?? null,
      })
      .returning();

    await writeAuditLog(db, {
      actorUserId: req.authUser?.id,
      actorEmail: req.authUser?.email,
      action:
        conflicts.length > 0
          ? 'TIMETABLE_CONFLICT_OVERRIDE'
          : 'TIMETABLE_ENTRY_CREATED',
      entityType: 'timetable_entry',
      entityId: created?.id ?? null,
      newValues: { ...input, conflicts },
      reason: input.overrideReason ?? null,
      ipAddress: req.ip ?? null,
    });

    return { status: 201, body: { item: created, conflicts } };
  }));

  router.delete('/admin/entries/:id', requireRole('ADMIN'), scheduleWrite(async (db, req) => {
    const id = String(req.params.id);
    const [updated] = await db
      .update(timetableEntries)
      .set({ isActive: false, updatedAt: new Date() })
      .where(eq(timetableEntries.id, id))
      .returning();
    if (!updated) throw new HttpError(404, 'NOT_FOUND', 'Timetable entry not found.');

    await writeAuditLog(db, {
      actorUserId: req.authUser?.id,
      actorEmail: req.authUser?.email,
      action: 'TIMETABLE_ENTRY_DISABLED',
      entityType: 'timetable_entry',
      entityId: id,
      ipAddress: req.ip ?? null,
    });

    return { status: 200, body: { ok: true } };
  }));

  router.post('/admin/generate-sessions', requireRole('ADMIN'), scheduleWrite(async (db, req) => {
    const input = generateSessionsSchema.parse(req.body);
    const result = await generateSessionsFromTimetable(db, input);

    await writeAuditLog(db, {
      actorUserId: req.authUser?.id,
      actorEmail: req.authUser?.email,
      action: 'CLASS_SESSIONS_GENERATED',
      reason: input.overrideReason,
      entityType: 'class_session',
      newValues: { ...input, ...result },
      ipAddress: req.ip ?? null,
    });

    return { status: 201, body: result };
  }));

  router.post('/admin/sessions/extra', requireRole('ADMIN'), scheduleWrite(async (db, req) => {
    const input = createExtraSessionSchema.parse(req.body);
    if (input.entryType === 'TEACHING' && !input.subjectOfferingId) {
      throw new HttpError(
        400,
        'OFFERING_REQUIRED',
        'Extra teaching sessions must reference a Subject Offering.',
      );
    }

    const resolvedSectionId = await resolveScheduleSection(db, input);

    const conflicts = await detectClassSessionConflicts(db, {
      sessionDate: input.sessionDate,
      facultyId: input.facultyId,
      subjectOfferingId: input.subjectOfferingId ?? null,
      sectionId: resolvedSectionId,
      startTime: input.startTime,
      endTime: input.endTime,
      room: input.room ?? null,
    });

    if (conflicts.length > 0 && !input.overrideReason) {
      throw new HttpError(409, 'TIMETABLE_CONFLICT', conflicts.map(c => c.message).join(' '), { conflicts });
    }

    const [created] = await db
      .insert(classSessions)
      .values({
        academicYearId: input.academicYearId,
        semesterId: input.semesterId,
        facultyId: input.facultyId,
        subjectOfferingId: input.subjectOfferingId ?? null,
        sectionId: resolvedSectionId,
        entryType: input.entryType,
        title: input.title ?? null,
        sessionDate: input.sessionDate,
        periodLabel: input.periodLabel ?? null,
        startTime: input.startTime,
        endTime: input.endTime,
        room: input.room ?? null,
        sessionKind: 'EXTRA',
        status: 'SCHEDULED',
        topicNotes: input.topicNotes ?? null,
        overrideReason: conflicts.length > 0 ? input.overrideReason ?? null : null,
      })
      .returning();

    await writeAuditLog(db, {
      actorUserId: req.authUser?.id,
      actorEmail: req.authUser?.email,
      action:
        conflicts.length > 0
          ? 'EXTRA_SESSION_CONFLICT_OVERRIDE'
          : 'EXTRA_CLASS_SESSION_CREATED',
      entityType: 'class_session',
      entityId: created?.id ?? null,
      newValues: { ...input, conflicts },
      reason: input.overrideReason ?? null,
      ipAddress: req.ip ?? null,
    });

    return { status: 201, body: { item: created, conflicts } };
  }));

  router.post('/admin/sessions/:id/cancel', requireRole('ADMIN'), scheduleWrite(async (db, req) => {
    const id = String(req.params.id);
    const input = cancelSessionSchema.parse(req.body);
    const [submitted] = await db.select({ id: attendanceSessions.id }).from(attendanceSessions)
      .where(eq(attendanceSessions.classSessionId, id));
    if (submitted) throw new HttpError(409, 'ATTENDANCE_SAVED', 'Attendance has already been submitted for this meeting.');

    const [updated] = await db
      .update(classSessions)
      .set({
        status: 'CANCELLED',
        cancellationReason: input.reason,
        updatedAt: new Date(),
      })
      .where(and(eq(classSessions.id, id), eq(classSessions.status, 'SCHEDULED')))
      .returning();

    if (!updated) throw new HttpError(409, 'INACTIVE_SESSION', 'Only a scheduled meeting can be cancelled.');

    await writeAuditLog(db, {
      actorUserId: req.authUser?.id,
      actorEmail: req.authUser?.email,
      action: 'CLASS_SESSION_CANCELLED',
      entityType: 'class_session',
      entityId: id,
      reason: input.reason,
      ipAddress: req.ip ?? null,
    });

    return { status: 200, body: { item: updated } };
  }));

  router.post('/admin/sessions/:id/reschedule', requireRole('ADMIN'), scheduleWrite(async (db, req) => {
    const id = String(req.params.id);
    const input = rescheduleSessionSchema.parse(req.body);
    const [submitted] = await db.select({ id: attendanceSessions.id }).from(attendanceSessions)
      .where(eq(attendanceSessions.classSessionId, id));
    if (submitted) throw new HttpError(409, 'ATTENDANCE_SAVED', 'Attendance has already been submitted for this meeting.');

    const [orig] = await db
      .select()
      .from(classSessions)
      .where(eq(classSessions.id, id))
      .limit(1);
    if (!orig) throw new HttpError(404, 'NOT_FOUND', 'Class session not found.');
    if (orig.status !== 'SCHEDULED') throw new HttpError(409, 'INACTIVE_SESSION', 'Only a scheduled meeting can be moved.');

    const conflicts = await detectClassSessionConflicts(
      db,
      {
        sessionDate: input.newDate,
        facultyId: orig.facultyId,
        subjectOfferingId: orig.subjectOfferingId,
        sectionId: orig.sectionId,
        startTime: input.newStartTime,
        endTime: input.newEndTime,
        room: input.newRoom ?? orig.room,
      },
      id,
    );

    if (conflicts.length > 0 && !input.overrideReason) {
      throw new HttpError(409, 'TIMETABLE_CONFLICT', conflicts.map(c => c.message).join(' '), { conflicts });
    }

    const [newSession] = await db
      .insert(classSessions)
      .values({
        timetableEntryId: orig.timetableEntryId,
        academicYearId: orig.academicYearId,
        semesterId: orig.semesterId,
        facultyId: orig.facultyId,
        subjectOfferingId: orig.subjectOfferingId,
        sectionId: orig.sectionId,
        entryType: orig.entryType,
        title: orig.title,
        sessionDate: input.newDate,
        periodLabel: input.newPeriodLabel ?? orig.periodLabel,
        startTime: input.newStartTime,
        endTime: input.newEndTime,
        room: input.newRoom ?? orig.room,
        sessionKind: 'RESCHEDULED',
        status: 'SCHEDULED',
        rescheduledFromDate: orig.sessionDate,
        rescheduledFromTime: orig.startTime,
        topicNotes: orig.topicNotes,
        overrideReason: conflicts.length > 0 ? input.overrideReason ?? null : null,
      })
      .returning();

    const [oldUpdated] = await db
      .update(classSessions)
      .set({
        status: 'RESCHEDULED',
        rescheduledToSessionId: newSession!.id,
        cancellationReason: input.reason,
        updatedAt: new Date(),
      })
      .where(eq(classSessions.id, id))
      .returning();

    const result = { original: oldUpdated, rescheduledSession: newSession };

    await writeAuditLog(db, {
      actorUserId: req.authUser?.id,
      actorEmail: req.authUser?.email,
      action: conflicts.length ? 'RESCHEDULE_CONFLICT_OVERRIDE' : 'CLASS_SESSION_RESCHEDULED',
      entityType: 'class_session',
      entityId: id,
      newValues: {
        conflicts,
        overrideReason: input.overrideReason,
        newSessionId: result.rescheduledSession?.id,
        newDate: input.newDate,
        newStartTime: input.newStartTime,
        newEndTime: input.newEndTime,
      },
      reason: input.overrideReason ?? input.reason,
      ipAddress: req.ip ?? null,
    });

    return { status: 201, body: result };
  }));

  // Holidays management
  router.get('/admin/holidays', requireRole('ADMIN'), async (_req, res, next) => {
    try {
      const items = await db
        .select()
        .from(academicHolidays)
        .orderBy(asc(academicHolidays.holidayDate));
      res.json({ items });
    } catch (err) {
      next(err);
    }
  });

  router.post('/admin/holidays', requireRole('ADMIN'), scheduleWrite(async (db, req) => {
    const input = createHolidaySchema.parse(req.body);
    const [item] = await db
      .insert(academicHolidays)
      .values({
        academicYearId: input.academicYearId ?? null,
        holidayDate: input.holidayDate,
        name: input.name,
        createdBy: req.authUser?.id ?? null,
      })
      .returning();

    // Cancel any existing regular scheduled sessions on that holiday date
    await db
      .update(classSessions)
      .set({
        status: 'CANCELLED',
        cancellationReason: `Holiday: ${input.name}`,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(classSessions.sessionDate, input.holidayDate),
          input.academicYearId ? eq(classSessions.academicYearId, input.academicYearId) : undefined,
          eq(classSessions.sessionKind, 'REGULAR'),
          notExists(db.select().from(attendanceSessions).where(eq(attendanceSessions.classSessionId, classSessions.id))),
          eq(classSessions.status, 'SCHEDULED'),
        ),
      );

    await writeAuditLog(db, {
      actorUserId: req.authUser?.id,
      actorEmail: req.authUser?.email,
      action: 'ACADEMIC_HOLIDAY_CREATED',
      entityType: 'academic_holiday',
      entityId: item?.id ?? null,
      newValues: input,
      ipAddress: req.ip ?? null,
    });

    return { status: 201, body: { item } };
  }));

  return router;
}
