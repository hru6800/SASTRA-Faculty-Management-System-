import { Router, type RequestHandler } from 'express';
import { createHash } from 'node:crypto';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { AppDatabase } from '../db/index.js';
import type { AppEnv } from '../config/env.js';
import { attendanceRecords, attendanceSessions, classSessions, facultyAssignments, facultyProfiles, institutionSettings, studentEnrollments, students, studentSubjectEnrollments, subjectOfferings, subjects, users } from '../db/schema.js';
import { requireAuth } from '../middleware/auth.js';
import { HttpError } from '../middleware/error.js';
import { writeAuditLog } from '../lib/audit.js';
import { loadAndDeriveSessions } from './timetable.js';

const mark = z.enum(['UNMARKED','PRESENT','ABSENT','LATE','EXCUSED']);
const reason = z.string().trim().min(1).max(500);
const submit = z.object({ key: z.string().uuid(), exceptionReason: reason.optional(), revision: z.number().int().nonnegative().default(0),
  records: z.array(z.object({ studentId: z.string().uuid(), status: mark })) });
const correction = z.object({ studentId: z.string().uuid(), previous: mark, status: mark.exclude(['UNMARKED']), reason });
type Reader = Pick<AppDatabase, 'select'>;

async function liveRoster(db: Reader, offeringId: string, sectionId: string, semesterId: string, yearId: string) {
  const [offering] = await db.select({ type: subjects.subjectType }).from(subjectOfferings)
    .innerJoin(subjects, eq(subjects.id, subjectOfferings.subjectId)).where(and(eq(subjectOfferings.id, offeringId),
      eq(subjectOfferings.semesterId, semesterId), eq(subjectOfferings.sectionId, sectionId), eq(subjectOfferings.academicYearId, yearId)));
  if (!offering) throw new HttpError(409,'INVALID_OFFERING','Meeting and offering do not match.');
  const membership = () => db.select({ id: studentSubjectEnrollments.studentEnrollmentId }).from(studentSubjectEnrollments)
    .where(eq(studentSubjectEnrollments.subjectOfferingId, offeringId));
  const explicit = offering.type === 'ELECTIVE' || (await membership().limit(1)).length > 0;
  return db.select({ studentId: students.id, name: students.fullName, applicationNumber: students.applicationNumber,
    status: sql<string>`'UNMARKED'` }).from(studentEnrollments).innerJoin(students, eq(students.id, studentEnrollments.studentId))
    .where(and(eq(studentEnrollments.sectionId, sectionId), eq(studentEnrollments.semesterId, semesterId),
      eq(studentEnrollments.academicYearId, yearId), eq(studentEnrollments.status,'ENROLLED'),
      explicit ? inArray(studentEnrollments.id, membership()) : undefined)).orderBy(students.applicationNumber);
}

export function attendanceRouter(db: AppDatabase, env: AppEnv) {
  const router = Router();
  router.use(requireAuth(db, env));
  const handler: RequestHandler = async (req,res,next) => {
    try {
      const id = z.string().uuid().parse(req.params.id);
      const actor = req.authUser!;
      const admin = actor.role === 'ADMIN';
      const result = await db.transaction(async tx => {
        if (req.method !== 'GET') await tx.execute(sql`LOCK TABLE timetable_entries IN ROW EXCLUSIVE MODE`);
        const [meeting] = await tx.select().from(classSessions).where(eq(classSessions.id,id)).for('update');
        if (!meeting) throw new HttpError(404,'NOT_FOUND','Meeting not found.');
        if (!admin && actor.facultyProfile?.id !== meeting.facultyId) throw new HttpError(403,'FORBIDDEN','This meeting is outside your assignment.');
        if (meeting.status !== 'SCHEDULED' || meeting.entryType !== 'TEACHING' || !meeting.subjectOfferingId || !meeting.sectionId)
          throw new HttpError(409,'INELIGIBLE','Attendance is unavailable for this meeting.');
        if (!admin) {
          const [assignment] = await tx.select().from(facultyAssignments).where(and(eq(facultyAssignments.facultyId,meeting.facultyId),
            eq(facultyAssignments.subjectOfferingId,meeting.subjectOfferingId),eq(facultyAssignments.isActive,true))).for('share');
          if (!assignment) throw new HttpError(403,'FORBIDDEN','An active offering assignment is required.');
        }
        const [saved] = await tx.select({ sheet: attendanceSessions, name: facultyProfiles.fullName, email: users.email }).from(attendanceSessions)
          .innerJoin(users,eq(users.id,attendanceSessions.submittedBy)).leftJoin(facultyProfiles,eq(facultyProfiles.userId,users.id))
          .where(eq(attendanceSessions.classSessionId,id));
        const options = await tx.select().from(institutionSettings).where(inArray(institutionSettings.key,['attendance_allow_late','attendance_allow_excused']));
        const statuses = ['PRESENT','ABSENT', ...options.filter(x => x.value === true).map(x => x.key === 'attendance_allow_late' ? 'LATE' : 'EXCUSED')];
        const { sessions: [session] } = await loadAndDeriveSessions(tx,[eq(classSessions.id,id)]);
        if (!saved && (req.method === 'POST' || req.method === 'PUT')) {
          // Keep imports from changing membership between validation and commit.
          await tx.execute(sql`LOCK TABLE student_enrollments, student_subject_enrollments IN SHARE MODE`);
        }
        const rows = saved ? await tx.select({ studentId: students.id, name: students.fullName, applicationNumber: students.applicationNumber,
          status: attendanceRecords.status }).from(attendanceRecords).innerJoin(students,eq(students.id,attendanceRecords.studentId))
          .where(eq(attendanceRecords.attendanceSessionId,saved.sheet.id)).orderBy(students.applicationNumber)
          : await liveRoster(tx,meeting.subjectOfferingId,meeting.sectionId,meeting.semesterId,meeting.academicYearId);
        const draft = !saved && (await tx.execute(sql`SELECT marks, revision FROM attendance_drafts WHERE class_session_id = ${id}`)).rows[0];
        const revision = draft ? Number(draft.revision) : 0;
        if (draft && req.method === 'GET') {
          const marks = draft.marks as Record<string,string>;
          for (const row of rows) {
            const value = marks[row.studentId];
            if (value && statuses.includes(value)) row.status = value;
          }
        }
        if (req.method === 'GET' || req.method === 'HEAD') return { code: 200, body: { session, rows, statuses, admin, revision,
          saved: saved ? { at: saved.sheet.submittedAt, by: saved.name ?? saved.email, reason: saved.sheet.notes } : null } };
        if (req.method === 'PATCH') {
          if (!admin) throw new HttpError(403,'FORBIDDEN','Administrator permission is required for corrections.');
          const input = correction.parse(req.body);
          const row = rows.find(r => r.studentId === input.studentId);
          if (!saved || !row || row.status !== input.previous || row.status === input.status || !statuses.includes(input.status))
            throw new HttpError(409,'INVALID_CORRECTION','Reload and select a changed, permitted status.');
          await tx.update(attendanceRecords).set({status:input.status}).where(and(eq(attendanceRecords.attendanceSessionId,saved.sheet.id),eq(attendanceRecords.studentId,row.studentId)));
          await writeAuditLog(tx,{actorUserId:actor.id,actorEmail:actor.email,action:'ATTENDANCE_CORRECTED',entityType:'attendance_session',entityId:saved.sheet.id,
            reason:input.reason,oldValues:{studentId:row.studentId,status:row.status},newValues:{studentId:row.studentId,status:input.status}});
          return {code:200,body:{ok:true}};
        }
        if (req.method === 'PUT') {
          if (saved || session!.derivedStatus.attendanceStatus === 'UPCOMING')
            throw new HttpError(409,'DRAFT_CLOSED','This meeting is closed to draft changes.');
          const input = submit.pick({records:true,revision:true}).parse(req.body);
          const enrolled = new Set(rows.map(row => row.studentId));
          const marks = Object.fromEntries(input.records.map(row => [row.studentId,row.status]));
          if (!rows.length || new Set(input.records.map(row => row.studentId)).size !== input.records.length ||
              input.records.some(row => !enrolled.has(row.studentId) || (row.status !== 'UNMARKED' && !statuses.includes(row.status))))
            throw new HttpError(400,'INVALID_DRAFT','Draft contains an invalid student or mark.');
          if (input.revision !== revision) throw new HttpError(409,'STALE_DRAFT','The draft changed. Reload before saving.');
          await tx.execute(sql`INSERT INTO attendance_drafts(class_session_id,marks,revision)
            VALUES (${id},${JSON.stringify(marks)}::jsonb,${revision+1})
            ON CONFLICT (class_session_id) DO UPDATE SET marks=excluded.marks, revision=excluded.revision`);
          return {code:200,body:{revision:revision+1}};
        }
        const input = submit.parse(req.body);
        const records = input.records.sort((a,b)=>a.studentId.localeCompare(b.studentId));
        const hash = createHash('sha256').update(JSON.stringify([records,input.exceptionReason ?? null])).digest('hex');
        if (saved) {
          if (saved.sheet.requestKey === input.key && saved.sheet.requestHash === hash && saved.sheet.submittedBy === actor.id)
            return {code:200,body:{id:saved.sheet.id}};
          throw new HttpError(409,'ALREADY_SUBMITTED','Attendance was already submitted. Reload the saved sheet.');
        }
        if (session!.derivedStatus.attendanceStatus === 'UPCOMING') throw new HttpError(409,'UPCOMING','Attendance opens when the meeting starts.');
        if (input.revision !== revision) throw new HttpError(409,'STALE_DRAFT','The draft changed. Reload before submitting.');
        if (input.exceptionReason && !admin) throw new HttpError(403,'FORBIDDEN','Only administrators may authorize an exception.');
        const enrolled = new Set(rows.map(r=>r.studentId));
        if (!rows.length || records.length !== rows.length || new Set(records.map(r=>r.studentId)).size !== rows.length ||
          records.some(r=>!enrolled.has(r.studentId))) throw new HttpError(400,'ROSTER_MISMATCH','Submit the entire current roster exactly once.');
        if (records.some(r=>!statuses.includes(r.status) && !(r.status === 'UNMARKED' && admin && input.exceptionReason)))
          throw new HttpError(400,'INVALID_MARK','Mark every student with a permitted status.');
        const [sheet] = await tx.insert(attendanceSessions).values({classSessionId:id,submittedBy:actor.id,requestKey:input.key,requestHash:hash,notes:input.exceptionReason}).returning();
        await tx.insert(attendanceRecords).values(records.map(r=>({...r,attendanceSessionId:sheet!.id})));
        if (draft) await tx.execute(sql`DELETE FROM attendance_drafts WHERE class_session_id = ${id}`);
        await writeAuditLog(tx,{actorUserId:actor.id,actorEmail:actor.email,action:'ATTENDANCE_SUBMITTED',entityType:'attendance_session',entityId:sheet!.id,reason:input.exceptionReason,newValues:{classSessionId:id,total:rows.length}});
        return {code:201,body:{id:sheet!.id}};
      });
      res.status(result.code).json(result.body);
    } catch(err) {next(err);}
  };
  router.get('/:id',handler);
  router.put('/:id/draft',handler);
  router.post('/:id',handler);
  router.patch('/:id',handler);
  return router;
}
