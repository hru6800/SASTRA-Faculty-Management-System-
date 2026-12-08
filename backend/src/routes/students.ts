import { Router } from 'express';
import {
  and,
  asc,
  desc,
  eq,
  ilike,
  inArray,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import type { AppEnv } from '../config/env.js';
import type { AppDatabase } from '../db/index.js';
import {
  academicYears,
  departments,
  facultyAssignments,
  programs,
  sections,
  semesters,
  studentEnrollments,
  studentSubjectEnrollments,
  students,
  subjectOfferings,
  subjects,
} from '../db/schema.js';
import { requireAuth } from '../middleware/auth.js';
import { HttpError } from '../middleware/error.js';
import { requireRole } from '../middleware/rbac.js';

async function getFacultyAllowedSectionIds(
  db: AppDatabase,
  facultyProfileId: string | undefined,
): Promise<string[]> {
  if (!facultyProfileId) return [];
  const rows = await db
    .select({ sectionId: subjectOfferings.sectionId })
    .from(facultyAssignments)
    .innerJoin(
      subjectOfferings,
      eq(subjectOfferings.id, facultyAssignments.subjectOfferingId),
    )
    .where(
      and(
        eq(facultyAssignments.facultyId, facultyProfileId),
        eq(facultyAssignments.isActive, true),
        eq(subjectOfferings.isActive, true),
      ),
    );
  return Array.from(new Set(rows.map((r) => r.sectionId)));
}

export function createStudentsRouter(db: AppDatabase, env: AppEnv): Router {
  const router = Router();
  router.use(requireAuth(db, env), requireRole('ADMIN', 'FACULTY'));

  router.get('/filter-options', async (req, res, next) => {
    try {
      const [allDepts, allProgs, allSems] = await Promise.all([
        db.select().from(departments).orderBy(departments.code),
        db.select().from(programs).orderBy(programs.code),
        db.select().from(semesters).orderBy(desc(semesters.startDate)),
      ]);

      let sectionRows;
      if (req.authUser?.role === 'ADMIN') {
        sectionRows = await db.select().from(sections).orderBy(sections.name);
      } else {
        const allowedIds = await getFacultyAllowedSectionIds(
          db,
          req.authUser?.facultyProfile?.id,
        );
        sectionRows =
          allowedIds.length === 0
            ? []
            : await db
                .select()
                .from(sections)
                .where(inArray(sections.id, allowedIds))
                .orderBy(sections.name);
      }

      const batches = Array.from(new Set(sectionRows.map((s) => s.batchLabel))).sort();

      res.json({
        departments: allDepts,
        programs: allProgs,
        semesters: allSems,
        sections: sectionRows,
        batches,
      });
    } catch (err) {
      next(err);
    }
  });

  // Paginated student search scoped by faculty assignments
  router.get('/', async (req, res, next) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
      const departmentId =
        typeof req.query.departmentId === 'string' && req.query.departmentId
          ? req.query.departmentId
          : undefined;
      const programId =
        typeof req.query.programId === 'string' && req.query.programId
          ? req.query.programId
          : undefined;
      const semesterId =
        typeof req.query.semesterId === 'string' && req.query.semesterId
          ? req.query.semesterId
          : undefined;
      const sectionId =
        typeof req.query.sectionId === 'string' && req.query.sectionId
          ? req.query.sectionId
          : undefined;
      const batchLabel =
        typeof req.query.batchLabel === 'string' && req.query.batchLabel
          ? req.query.batchLabel.trim()
          : undefined;

      const page = Math.max(1, Number(req.query.page) || 1);
      const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize) || 20));
      const sortBy =
        typeof req.query.sortBy === 'string' ? req.query.sortBy : 'applicationNumber';
      const sortDir = req.query.sortDir === 'desc' ? 'desc' : 'asc';

      const conditions: SQL[] = [];

      if (req.authUser?.role === 'FACULTY') {
        const allowedSectionIds = await getFacultyAllowedSectionIds(
          db,
          req.authUser.facultyProfile?.id,
        );
        if (allowedSectionIds.length === 0) {
          res.json({ items: [], total: 0, page, pageSize, totalPages: 0 });
          return;
        }
        const enrolledRows = await db
          .select({ studentId: studentEnrollments.studentId })
          .from(studentEnrollments)
          .where(inArray(studentEnrollments.sectionId, allowedSectionIds));
        const allowedStudentIds = Array.from(
          new Set(enrolledRows.map((r) => r.studentId)),
        );
        if (allowedStudentIds.length === 0) {
          res.json({ items: [], total: 0, page, pageSize, totalPages: 0 });
          return;
        }
        conditions.push(inArray(students.id, allowedStudentIds));
      }

      if (q) {
        const pattern = `%${q}%`;
        conditions.push(
          or(
            ilike(students.applicationNumber, pattern),
            ilike(students.registerNumber, pattern),
            ilike(students.fullName, pattern),
          )!,
        );
      }
      if (departmentId) conditions.push(eq(students.departmentId, departmentId));
      if (programId) conditions.push(eq(students.programId, programId));
      if (batchLabel) conditions.push(eq(students.batchLabel, batchLabel));

      if (semesterId || sectionId) {
        const enrFilters: SQL[] = [];
        if (semesterId) enrFilters.push(eq(studentEnrollments.semesterId, semesterId));
        if (sectionId) enrFilters.push(eq(studentEnrollments.sectionId, sectionId));
        const matchedEnrollments = await db
          .select({ studentId: studentEnrollments.studentId })
          .from(studentEnrollments)
          .where(and(...enrFilters));
        const ids = Array.from(new Set(matchedEnrollments.map((m) => m.studentId)));
        if (ids.length === 0) {
          res.json({ items: [], total: 0, page, pageSize, totalPages: 0 });
          return;
        }
        conditions.push(inArray(students.id, ids));
      }

      const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

      const countResult = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(students)
        .where(whereClause);
      const total = countResult[0]?.count ?? 0;

      const sortColumn =
        sortBy === 'fullName'
          ? students.fullName
          : sortBy === 'registerNumber'
            ? students.registerNumber
            : sortBy === 'createdAt'
              ? students.createdAt
              : students.applicationNumber;
      const orderExpr = sortDir === 'desc' ? desc(sortColumn) : asc(sortColumn);

      const studentRows = await db
        .select({
          id: students.id,
          applicationNumber: students.applicationNumber,
          registerNumber: students.registerNumber,
          fullName: students.fullName,
          batchLabel: students.batchLabel,
          collegeEmail: students.collegeEmail,
          status: students.status,
          departmentId: departments.id,
          departmentCode: departments.code,
          departmentName: departments.name,
          programId: programs.id,
          programCode: programs.code,
          programName: programs.name,
        })
        .from(students)
        .innerJoin(departments, eq(departments.id, students.departmentId))
        .innerJoin(programs, eq(programs.id, students.programId))
        .where(whereClause)
        .orderBy(orderExpr)
        .limit(pageSize)
        .offset((page - 1) * pageSize);

      // Attach latest enrollment metadata for each student in the page
      const pageIds = studentRows.map((s) => s.id);
      const latestMap = new Map<
        string,
        { semesterCode: string; semesterName: string; sectionName: string }
      >();
      if (pageIds.length > 0) {
        const enrs = await db
          .select({
            studentId: studentEnrollments.studentId,
            semesterCode: semesters.code,
            semesterName: semesters.name,
            sectionName: sections.name,
            startDate: semesters.startDate,
          })
          .from(studentEnrollments)
          .innerJoin(semesters, eq(semesters.id, studentEnrollments.semesterId))
          .innerJoin(sections, eq(sections.id, studentEnrollments.sectionId))
          .where(inArray(studentEnrollments.studentId, pageIds))
          .orderBy(desc(semesters.startDate));

        for (const e of enrs) {
          if (!latestMap.has(e.studentId)) {
            latestMap.set(e.studentId, {
              semesterCode: e.semesterCode,
              semesterName: e.semesterName,
              sectionName: e.sectionName,
            });
          }
        }
      }

      const items = studentRows.map((s) => {
        const latest = latestMap.get(s.id);
        return {
          ...s,
          latestSemesterCode: latest?.semesterCode ?? null,
          latestSemesterName: latest?.semesterName ?? null,
          latestSectionName: latest?.sectionName ?? null,
        };
      });

      res.json({
        items,
        total,
        page,
        pageSize,
        totalPages: Math.ceil(total / pageSize),
      });
    } catch (err) {
      next(err);
    }
  });

  // Student Profile + Multi-Semester Academic History
  router.get('/:studentId', async (req, res, next) => {
    try {
      const studentId = String(req.params.studentId);
      const [student] = await db
        .select({
          id: students.id,
          applicationNumber: students.applicationNumber,
          registerNumber: students.registerNumber,
          fullName: students.fullName,
          batchLabel: students.batchLabel,
          collegeEmail: students.collegeEmail,
          phone: students.phone,
          status: students.status,
          departmentId: departments.id,
          departmentCode: departments.code,
          departmentName: departments.name,
          programId: programs.id,
          programCode: programs.code,
          programName: programs.name,
        })
        .from(students)
        .innerJoin(departments, eq(departments.id, students.departmentId))
        .innerJoin(programs, eq(programs.id, students.programId))
        .where(eq(students.id, studentId))
        .limit(1);

      if (!student) {
        throw new HttpError(404, 'NOT_FOUND', 'Student record not found.');
      }

      const enrollmentRows = await db
        .select({
          enrollmentId: studentEnrollments.id,
          academicYearLabel: academicYears.label,
          semesterId: semesters.id,
          semesterCode: semesters.code,
          semesterName: semesters.name,
          semesterNumber: semesters.semesterNumber,
          termType: semesters.termType,
          isCurrentSemester: semesters.isCurrent,
          sectionId: sections.id,
          sectionName: sections.name,
          batchLabel: studentEnrollments.batchLabel,
          enrollmentStatus: studentEnrollments.status,
          programCode: programs.code,
          programName: programs.name,
        })
        .from(studentEnrollments)
        .innerJoin(academicYears, eq(academicYears.id, studentEnrollments.academicYearId))
        .innerJoin(semesters, eq(semesters.id, studentEnrollments.semesterId))
        .innerJoin(sections, eq(sections.id, studentEnrollments.sectionId))
        .innerJoin(programs, eq(programs.id, studentEnrollments.programId))
        .where(eq(studentEnrollments.studentId, studentId))
        .orderBy(desc(semesters.startDate));

      if (req.authUser?.role === 'FACULTY') {
        const allowedSectionIds = await getFacultyAllowedSectionIds(
          db,
          req.authUser.facultyProfile?.id,
        );
        const hasAccess = enrollmentRows.some((e) =>
          allowedSectionIds.includes(e.sectionId),
        );
        if (!hasAccess) {
          throw new HttpError(
            403,
            'FORBIDDEN_STUDENT_SCOPE',
            'You do not have permission to view this student record.',
          );
        }
      }

      const subjectRecords = await db
        .select({
          id: studentSubjectEnrollments.id,
          studentEnrollmentId: studentSubjectEnrollments.studentEnrollmentId,
          subjectCode: subjects.code,
          subjectName: subjects.name,
          credits: subjects.credits,
          subjectType: subjects.subjectType,
          marks: studentSubjectEnrollments.marks,
          maxMarks: studentSubjectEnrollments.maxMarks,
          grade: studentSubjectEnrollments.grade,
          resultStatus: studentSubjectEnrollments.resultStatus,
        })
        .from(studentSubjectEnrollments)
        .innerJoin(
          subjectOfferings,
          eq(subjectOfferings.id, studentSubjectEnrollments.subjectOfferingId),
        )
        .innerJoin(subjects, eq(subjects.id, subjectOfferings.subjectId))
        .where(eq(studentSubjectEnrollments.studentId, studentId))
        .orderBy(subjects.code);

      const enrollmentsWithSubjects = enrollmentRows.map((enr) => ({
        ...enr,
        subjects: subjectRecords
          .filter((sr) => sr.studentEnrollmentId === enr.enrollmentId)
          .map((sr) => ({
            ...sr,
            // Attendance is added in Phase 4; explicitly null here so UI displays "No data"
            attendancePercentage: null,
          })),
      }));

      res.json({
        student,
        enrollments: enrollmentsWithSubjects,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
