import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { ClassSessionDTO } from '@sastra/shared';
import { and, eq } from 'drizzle-orm';
import { createApp } from '../app.js';
import type { AppEnv } from '../config/env.js';
import { createDatabase, type DatabaseContext } from '../db/index.js';
import {
  academicYears,
  auditLogs,
  attendanceSessions,
  classSessions,
  institutionSettings,
  timetableEntries,
  users,
  departments,
  facultyProfiles,
  programs,
  sections,
  semesters,
  studentEnrollments,
  students,
  subjectOfferings,
  subjects,
} from '../db/schema.js';
import { seedDatabase } from '../db/seed.js';
import {
  computeWeeklyTeachingHours,
  deriveSingleSessionStatus,
  deriveStatusesForSessions,
  getLocalDateTimeParts,
} from '../lib/sessionStatus.js';

const testEnv: AppEnv = {
  NODE_ENV: 'test',
  PORT: 4000,
  FRONTEND_ORIGIN: 'http://localhost:5173',
  DATABASE_URL: '',
  PGLITE_DATA_DIR: '',
  AUTH_PROVIDER: 'local',
  SUPABASE_URL: '',
  SUPABASE_ANON_KEY: '',
  SUPABASE_SERVICE_ROLE_KEY: '',
  SESSION_SECRET: 'test-only-session-secret-minimum-32-chars',
  SESSION_TTL_HOURS: 12,
  COOKIE_SECURE: false,
  LOGIN_RATE_LIMIT_WINDOW_MS: 60_000,
  LOGIN_RATE_LIMIT_MAX_ATTEMPTS: 200,
};

describe('Phase 3: Central Session Status Engine (SPEC §15)', () => {
  it('derives all status cases accurately in Asia/Kolkata', () => {
    const base = {
      sessionDate: '2026-12-08',
      startTime: '14:00',
      endTime: '15:00',
      recordStatus: 'SCHEDULED' as const,
      entryType: 'TEACHING' as const,
    };

    // 1. Future class -> Upcoming (neutral)
    const future = deriveSingleSessionStatus(
      { ...base, id: 's1', attendanceSubmitted: false },
      { now: new Date('2026-12-08T13:30:00+05:30'), timezone: 'Asia/Kolkata' },
    );
    expect(future.classStatus).toBe('UPCOMING');
    expect(future.attendanceStatus).toBe('UPCOMING');
    expect(future.attendanceTone).toBe('neutral');
    expect(future.isRedPending).toBe(false);

    // 2. Future class with advanceAttendanceAllowed=true -> Pending (red)
    const futureAdvance = deriveSingleSessionStatus(
      { ...base, id: 's1', attendanceSubmitted: false },
      {
        now: new Date('2026-12-08T13:30:00+05:30'),
        timezone: 'Asia/Kolkata',
        advanceAttendanceAllowed: true,
      },
    );
    expect(futureAdvance.attendanceStatus).toBe('PENDING');
    expect(futureAdvance.isRedPending).toBe(true);

    // 3. Current class, attendance not submitted -> In Progress + red Attendance Pending
    const currentPending = deriveSingleSessionStatus(
      { ...base, id: 's1', attendanceSubmitted: false },
      { now: new Date('2026-12-08T14:20:00+05:30'), timezone: 'Asia/Kolkata' },
    );
    expect(currentPending.classStatus).toBe('IN_PROGRESS');
    expect(currentPending.isCurrent).toBe(true);
    expect(currentPending.attendanceStatus).toBe('PENDING');
    expect(currentPending.attendanceStatusLabel).toBe('Attendance Pending');
    expect(currentPending.attendanceTone).toBe('red');
    expect(currentPending.isRedPending).toBe(true);
    expect(currentPending.countdownSeconds).toBe(40 * 60);

    // 4. Current class, attendance submitted -> In Progress + green Attendance Taken
    const currentSubmitted = deriveSingleSessionStatus(
      { ...base, id: 's1', attendanceSubmitted: true },
      { now: new Date('2026-12-08T14:20:00+05:30'), timezone: 'Asia/Kolkata' },
    );
    expect(currentSubmitted.classStatus).toBe('IN_PROGRESS');
    expect(currentSubmitted.isCurrent).toBe(true);
    expect(currentSubmitted.attendanceStatus).toBe('SUBMITTED');
    expect(currentSubmitted.attendanceStatusLabel).toBe('Attendance Taken');
    expect(currentSubmitted.attendanceTone).toBe('green');
    expect(currentSubmitted.isRedPending).toBe(false);

    // 5. Ended class today, attendance missing -> Completed + red Attendance Not Taken
    const endedMissing = deriveSingleSessionStatus(
      { ...base, id: 's1', attendanceSubmitted: false },
      { now: new Date('2026-12-08T15:00:00+05:30'), timezone: 'Asia/Kolkata' },
    );
    expect(endedMissing.classStatus).toBe('COMPLETED');
    expect(endedMissing.isCurrent).toBe(false);
    expect(endedMissing.attendanceStatus).toBe('NOT_TAKEN');
    expect(endedMissing.attendanceStatusLabel).toBe('Attendance Not Taken');
    expect(endedMissing.attendanceTone).toBe('red');
    expect(endedMissing.isRedPending).toBe(true);

    // 6. Ended class, attendance submitted -> Completed + green Attendance Taken
    const endedSubmitted = deriveSingleSessionStatus(
      { ...base, id: 's1', attendanceSubmitted: true },
      { now: new Date('2026-12-08T16:00:00+05:30'), timezone: 'Asia/Kolkata' },
    );
    expect(endedSubmitted.classStatus).toBe('COMPLETED');
    expect(endedSubmitted.attendanceStatus).toBe('SUBMITTED');
    expect(endedSubmitted.attendanceTone).toBe('green');
    expect(endedSubmitted.isRedPending).toBe(false);

    // 7. Cancelled class -> Cancelled, never red, never in progress
    const cancelled = deriveSingleSessionStatus(
      { ...base, id: 's1', recordStatus: 'CANCELLED', attendanceSubmitted: false },
      { now: new Date('2026-12-08T15:30:00+05:30'), timezone: 'Asia/Kolkata' },
    );
    expect(cancelled.classStatus).toBe('CANCELLED');
    expect(cancelled.attendanceStatus).toBe('CANCELLED');
    expect(cancelled.attendanceTone).toBe('neutral');
    expect(cancelled.isRedPending).toBe(false);
    expect(cancelled.requiresAttendance).toBe(false);

    // 8. Rescheduled old meeting -> Rescheduled, never red/pending
    const rescheduled = deriveSingleSessionStatus(
      { ...base, id: 's1', recordStatus: 'RESCHEDULED', attendanceSubmitted: false },
      { now: new Date('2026-12-08T15:30:00+05:30'), timezone: 'Asia/Kolkata' },
    );
    expect(rescheduled.classStatus).toBe('RESCHEDULED');
    expect(rescheduled.attendanceTone).toBe('neutral');
    expect(rescheduled.isRedPending).toBe(false);

    // 9. Non-teaching Mentor Meeting -> Not required, never red
    const mentor = deriveSingleSessionStatus(
      {
        ...base,
        id: 'm1',
        entryType: 'MENTOR_MEETING',
        attendanceSubmitted: false,
      },
      { now: new Date('2026-12-08T14:20:00+05:30'), timezone: 'Asia/Kolkata' },
    );
    expect(mentor.classStatus).toBe('IN_PROGRESS');
    expect(mentor.attendanceStatus).toBe('NOT_REQUIRED');
    expect(mentor.attendanceTone).toBe('neutral');
    expect(mentor.isRedPending).toBe(false);
    expect(mentor.requiresAttendance).toBe(false);
  });

  it('handles timezone boundaries and midnight h23 edge cases accurately', () => {
    // 2026-12-08T18:30:00Z is exactly 2026-12-09 00:00:00 in Asia/Kolkata (+05:30)
    const istMidnight = getLocalDateTimeParts(
      new Date('2026-12-08T18:30:00Z'),
      'Asia/Kolkata',
    );
    expect(istMidnight.localDate).toBe('2026-12-09');
    expect(istMidnight.localTime).toBe('00:00:00');

    // A class on 2026-12-08 19:00-20:00 is COMPLETED in Asia/Kolkata at 18:30Z (already Dec 9),
    // but UPCOMING in America/New_York (where 18:30Z is 13:30 EST on Dec 8).
    const session = {
      id: 'tz1',
      sessionDate: '2026-12-08',
      startTime: '19:00',
      endTime: '20:00',
      recordStatus: 'SCHEDULED' as const,
      entryType: 'TEACHING' as const,
      attendanceSubmitted: false,
    };

    const inIst = deriveSingleSessionStatus(session, {
      now: new Date('2026-12-08T18:30:00Z'),
      timezone: 'Asia/Kolkata',
    });
    expect(inIst.classStatus).toBe('COMPLETED');
    expect(inIst.attendanceStatus).toBe('NOT_TAKEN');

    const inNy = deriveSingleSessionStatus(session, {
      now: new Date('2026-12-08T18:30:00Z'),
      timezone: 'America/New_York',
    });
    expect(inNy.classStatus).toBe('UPCOMING');
    expect(inNy.attendanceStatus).toBe('UPCOMING');
  });

  it.each([
    ['2026-03-08', '01:30', '03:30', '2026-03-08T06:30:00Z', 3600],
    ['2026-11-01', '00:30', '02:30', '2026-11-01T04:30:00Z', 10800],
    ['2026-11-01', '01:15', '01:45', '2026-11-01T06:15:00Z', 1800],
  ] as const)('counts elapsed seconds across US clock changes on %s at %s', (sessionDate, startTime, endTime, instant, duration) => {
    const result = deriveSingleSessionStatus({
      id: 'dst', sessionDate, startTime, endTime, recordStatus: 'SCHEDULED',
      entryType: 'TEACHING', attendanceSubmitted: false,
    }, { now: new Date(instant), timezone: 'America/New_York' });
    expect(result.isCurrent).toBe(true);
    expect(result.countdownSeconds).toBe(duration);
  });

  it('marks Next indicator on the earliest upcoming scheduled session today', () => {
    const map = deriveStatusesForSessions(
      [
        {
          id: 'p5',
          sessionDate: '2026-12-08',
          startTime: '13:00',
          endTime: '14:00',
          recordStatus: 'SCHEDULED',
          entryType: 'TEACHING',
          attendanceSubmitted: false,
        },
        {
          id: 'p6-cancelled',
          sessionDate: '2026-12-08',
          startTime: '14:00',
          endTime: '15:00',
          recordStatus: 'CANCELLED',
          entryType: 'TEACHING',
          attendanceSubmitted: false,
        },
        {
          id: 'p8',
          sessionDate: '2026-12-08',
          startTime: '16:15',
          endTime: '17:15',
          recordStatus: 'SCHEDULED',
          entryType: 'TEACHING',
          attendanceSubmitted: false,
        },
      ],
      { now: new Date('2026-12-08T13:15:00+05:30'), timezone: 'Asia/Kolkata' },
    );

    expect(map.get('p5')?.isCurrent).toBe(true);
    expect(map.get('p6-cancelled')?.isNext).toBe(false);
    expect(map.get('p8')?.isNext).toBe(true);
    expect(map.get('p8')?.countdownSeconds).toBe(3 * 3600);
  });

  it('computes weekly teaching hours excluding Mentor Meetings', () => {
    expect(
      computeWeeklyTeachingHours([
        { entryType: 'TEACHING', startTime: '08:45', endTime: '09:45' },
        { entryType: 'TEACHING', startTime: '11:00', endTime: '13:00' }, // 2-hr lab
        { entryType: 'MENTOR_MEETING', startTime: '15:15', endTime: '16:15' },
      ]),
    ).toBe(3);
  });
});

describe('Phase 3: Real Timetable (C2335), Conflict Validation, Demo Clock & Sessions', () => {
  let dbCtx: DatabaseContext;
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    dbCtx = await createDatabase(testEnv, { inMemory: true });
    await seedDatabase(dbCtx, { reset: true });
    app = createApp(dbCtx.db, testEnv);
  });

  afterAll(async () => {
    await dbCtx.close();
  });

  async function loginAs(identifier: string, password: string) {
    const agent = request.agent(app);
    const csrfRes = await agent.get('/api/auth/csrf');
    const csrfToken = csrfRes.body.csrfToken as string;
    const loginRes = await agent
      .post('/api/auth/login')
      .set('X-CSRF-Token', csrfToken)
      .send({ identifier, password });
    return {
      agent,
      csrfToken: (loginRes.body.csrfToken as string) || csrfToken,
    };
  }

  it('seeds Dr. M. Mallikaarjunan (C2335) with exactly 18 weekly teaching hours and Mentor Meetings excluded', async () => {
    const fac = await loginAs('C2335', 'SastraFaculty#2026');
    const entriesRes = await fac.agent.get('/api/timetable/entries');
    expect(entriesRes.status).toBe(200);
    expect(entriesRes.body.weeklyTeachingHours).toBe(18);
    expect(entriesRes.body.items.length).toBe(19);
  });

  it('verifies Friday 2-hour MAT337 lab session and Mentor Meeting non-teaching behavior', async () => {
    const fac = await loginAs('C2335', 'SastraFaculty#2026');
    const entriesRes = await fac.agent.get('/api/timetable/entries');
    const items = entriesRes.body.items as Array<{
      dayOfWeek: number;
      periodLabel: string;
      startTime: string;
      endTime: string;
      entryType: string;
      subjectCode: string | null;
      sectionName: string | null;
      isLab: boolean;
    }>;

    // Sixteen single periods, one double lab and two mentor meetings.
    expect(items.length).toBe(19);

    const friLab = items.find((i) => i.dayOfWeek === 5 && i.periodLabel === 'P3+P4');
    expect(friLab).toBeDefined();
    expect(friLab?.startTime).toBe('11:00');
    expect(friLab?.endTime).toBe('13:00');
    expect(friLab?.subjectCode).toBe('MAT337');
    expect(friLab?.isLab).toBe(true);

    const mentorSlots = items.filter((i) => i.entryType === 'MENTOR_MEETING');
    expect(mentorSlots.length).toBe(2);
    expect(mentorSlots.map((m) => m.dayOfWeek).sort()).toEqual([1, 3]);
  });

  it('links Section I-C students to MAT154 sessions and drives status transitions via demo clock', async () => {
    // Enroll a synthetic student in Section I-C so enrolledStudentCount reflects Phase 2 link
    const [secIC] = await dbCtx.db
      .select()
      .from(sections)
      .where(eq(sections.name, 'I-C'));
    const [ay] = await dbCtx.db
      .select()
      .from(academicYears)
      .where(eq(academicYears.label, '2026-2027'));
    const [oddSem] = await dbCtx.db
      .select()
      .from(semesters)
      .where(eq(semesters.code, '2026-27-ODD'));
    const [cseDept] = await dbCtx.db
      .select()
      .from(departments)
      .where(eq(departments.code, 'CSE'));
    const [btechCse] = await dbCtx.db
      .select()
      .from(programs)
      .where(eq(programs.code, 'BTECH-CSE'));

    const [icStu] = await dbCtx.db
      .insert(students)
      .values({
        applicationNumber: 'BTMTI2619671',
        registerNumber: null,
        fullName: 'Section C Linked Demo Student',
        departmentId: cseDept!.id,
        programId: btechCse!.id,
        batchLabel: '2026-2030',
      })
      .returning();

    await dbCtx.db.insert(studentEnrollments).values({
      studentId: icStu!.id,
      academicYearId: ay!.id,
      semesterId: oddSem!.id,
      programId: btechCse!.id,
      sectionId: secIC!.id,
      batchLabel: '2026-2030',
      status: 'ENROLLED',
    });

    const fac = await loginAs('C2335', 'SastraFaculty#2026');
    const tuesdayStr = '2026-12-08';

    // 1. Move demo clock to Tue 12:30 IST -> all Tue classes Upcoming
    await fac.agent
      .put('/api/timetable/demo-clock')
      .set('X-CSRF-Token', fac.csrfToken)
      .send({ enabled: true, isoTime: `${tuesdayStr}T12:30:00+05:30` });

    const dashBefore = await fac.agent.get('/api/timetable/dashboard');
    expect(dashBefore.status).toBe(200);
    expect(dashBefore.body.stats.attendancePendingCount).toBe(0);
    expect(dashBefore.body.nextClass.subjectCode).toBe('MAT307R01');

    // 2. Move demo clock to Tue 14:20 IST -> P6 I-C MAT154 is NOW + red Attendance Pending!
    await fac.agent
      .put('/api/timetable/demo-clock')
      .set('X-CSRF-Token', fac.csrfToken)
      .send({ enabled: true, isoTime: `${tuesdayStr}T14:20:00+05:30` });

    const dashDuring = await fac.agent.get('/api/timetable/dashboard');
    expect(dashDuring.body.currentClass.subjectCode).toBe('MAT154');
    expect(dashDuring.body.currentClass.sectionName).toBe('I-C');
    expect(dashDuring.body.currentClass.enrolledStudentCount).toBeGreaterThanOrEqual(1);
    expect(dashDuring.body.currentClass.derivedStatus.isCurrent).toBe(true);
    expect(dashDuring.body.currentClass.derivedStatus.attendanceStatus).toBe('PENDING');
    expect(dashDuring.body.currentClass.derivedStatus.isRedPending).toBe(true);
    expect(dashDuring.body.nextClass.subjectCode).toBe('MAT337');

    // 3. Move demo clock to Tue 15:05 IST -> P6 I-C MAT154 is COMPLETED + red Attendance Not Taken
    await fac.agent
      .put('/api/timetable/demo-clock')
      .set('X-CSRF-Token', fac.csrfToken)
      .send({ enabled: true, isoTime: `${tuesdayStr}T15:05:00+05:30` });

    const dashAfter = await fac.agent.get('/api/timetable/dashboard');
    const icSession = (
      dashAfter.body.todaySessions as Array<{
        subjectCode: string;
        derivedStatus: { classStatus: string; attendanceStatus: string; isRedPending: boolean };
      }>
    ).find((s) => s.subjectCode === 'MAT154');
    expect(icSession?.derivedStatus.classStatus).toBe('COMPLETED');
    expect(icSession?.derivedStatus.attendanceStatus).toBe('NOT_TAKEN');
    expect(icSession?.derivedStatus.isRedPending).toBe(true);

    // 4. Move demo clock to Wednesday 15:30 IST -> Mentor Meeting is IN_PROGRESS, NEVER red
    const wedStr = '2026-12-09';

    await fac.agent
      .put('/api/timetable/demo-clock')
      .set('X-CSRF-Token', fac.csrfToken)
      .send({ enabled: true, isoTime: `${wedStr}T15:30:00+05:30` });

    const dashWed = await fac.agent.get('/api/timetable/dashboard');
    expect(dashWed.body.currentClass.entryType).toBe('MENTOR_MEETING');
    expect(dashWed.body.currentClass.derivedStatus.attendanceStatus).toBe('NOT_REQUIRED');
    expect(dashWed.body.currentClass.derivedStatus.isRedPending).toBe(false);

    // Reset demo clock
    await fac.agent
      .put('/api/timetable/demo-clock')
      .set('X-CSRF-Token', fac.csrfToken)
      .send({ enabled: false, isoTime: null });
  });

  it('validates timetable conflicts, permits admin override with audit log, and supports cancel/reschedule/holidays', async () => {
    const fac = await loginAs('C2335', 'SastraFaculty#2026');
    const blocked = await fac.agent
      .post('/api/timetable/admin/entries')
      .set('X-CSRF-Token', fac.csrfToken)
      .send({});
    expect(blocked.status).toBe(403);

    const admin = await loginAs('admin.demo@sastra.example.edu', 'SastraAdmin#2026');
    const [ay] = await dbCtx.db
      .select()
      .from(academicYears)
      .where(eq(academicYears.label, '2026-2027'));
    const [oddSem] = await dbCtx.db
      .select()
      .from(semesters)
      .where(eq(semesters.code, '2026-27-ODD'));
    const [mallika] = await dbCtx.db
      .select()
      .from(facultyProfiles)
      .where(eq(facultyProfiles.facultyCode, 'C2335'));
    const [mat154] = await dbCtx.db
      .select()
      .from(subjects)
      .where(eq(subjects.code, 'MAT154'));
    const [offMat154] = await dbCtx.db
      .select()
      .from(subjectOfferings)
      .where(eq(subjectOfferings.subjectId, mat154!.id));

    // Invalid end <= start
    const badTimeRes = await admin.agent
      .post('/api/timetable/admin/entries')
      .set('X-CSRF-Token', admin.csrfToken)
      .send({
        academicYearId: ay!.id,
        semesterId: oddSem!.id,
        facultyId: mallika!.id,
        subjectOfferingId: offMat154!.id,
        dayOfWeek: 6,
        startTime: '10:00',
        endTime: '09:00',
        room: 'VKJ-103',
      });
    expect(badTimeRes.status).toBe(400);

    // Overlap with Mon P1 (08:45-09:45) without overrideReason -> 409 conflict
    const overlapRes = await admin.agent
      .post('/api/timetable/admin/entries')
      .set('X-CSRF-Token', admin.csrfToken)
      .send({
        academicYearId: ay!.id,
        semesterId: oddSem!.id,
        facultyId: mallika!.id,
        subjectOfferingId: offMat154!.id,
        dayOfWeek: 1,
        startTime: '09:00',
        endTime: '10:00',
        room: 'MAT-305',
      });
    expect(overlapRes.status).toBe(409);
    expect(overlapRes.body.error.code).toBe('TIMETABLE_CONFLICT');

    // Override with reason succeeds & writes audit log
    const overrideRes = await admin.agent
      .post('/api/timetable/admin/entries')
      .set('X-CSRF-Token', admin.csrfToken)
      .send({
        academicYearId: ay!.id,
        semesterId: oddSem!.id,
        facultyId: mallika!.id,
        subjectOfferingId: offMat154!.id,
        dayOfWeek: 1,
        startTime: '09:00',
        endTime: '10:00',
        room: 'MAT-305',
        overrideReason: 'Approved special tutorial overlap',
      });
    expect(overrideRes.status).toBe(201);

    // Disable the extra override entry so weekly hours stay clean
    await admin.agent
      .delete(`/api/timetable/admin/entries/${overrideRes.body.item.id}`)
      .set('X-CSRF-Token', admin.csrfToken);

    const logs = await dbCtx.db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.action, 'TIMETABLE_CONFLICT_OVERRIDE'));
    expect(logs.length).toBeGreaterThanOrEqual(1);

    // Create extra session, then cancel & reschedule another session
    const extraRes = await admin.agent
      .post('/api/timetable/admin/sessions/extra')
      .set('X-CSRF-Token', admin.csrfToken)
      .send({
        academicYearId: ay!.id,
        semesterId: oddSem!.id,
        facultyId: mallika!.id,
        subjectOfferingId: offMat154!.id,
        sessionDate: '2026-12-12', // Saturday extra class
        periodLabel: 'EXTRA',
        startTime: '10:00',
        endTime: '11:00',
        room: 'VKJ-103',
      });
    expect(extraRes.status).toBe(201);

    const extraId = extraRes.body.item.id as string;
    const cancelRes = await admin.agent
      .post(`/api/timetable/admin/sessions/${extraId}/cancel`)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({ reason: 'Lab maintenance' });
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.item.status).toBe('CANCELLED');

    // Reschedule extra session cleanly on a new date
    const extra2Res = await admin.agent
      .post('/api/timetable/admin/sessions/extra')
      .set('X-CSRF-Token', admin.csrfToken)
      .send({
        academicYearId: ay!.id,
        semesterId: oddSem!.id,
        facultyId: mallika!.id,
        subjectOfferingId: offMat154!.id,
        sessionDate: '2026-12-13',
        startTime: '10:00',
        endTime: '11:00',
        room: 'VKJ-103',
      });
    expect(extra2Res.status).toBe(201);

    const reschedRes = await admin.agent
      .post(`/api/timetable/admin/sessions/${extra2Res.body.item.id}/reschedule`)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({
        newDate: '2026-12-19',
        newStartTime: '10:00',
        newEndTime: '11:00',
        reason: 'Moved to next Saturday',
      });
    expect(reschedRes.status).toBe(201);
    expect(reschedRes.body.original.status).toBe('RESCHEDULED');
    expect(reschedRes.body.rescheduledSession.sessionKind).toBe('RESCHEDULED');
  });

  it('uses the configured zone for local demo input and rejects a skipped hour', async () => {
    const fac = await loginAs('C2335', 'SastraFaculty#2026');
    await dbCtx.db.update(institutionSettings).set({ value: 'America/New_York' }).where(eq(institutionSettings.key, 'timezone'));
    const set = (localDate: string, localTime: string) => fac.agent.put('/api/timetable/demo-clock')
      .set('X-CSRF-Token', fac.csrfToken).send({ enabled: true, localDate, localTime });
    try {
      expect((await set('2026-03-08', '02:30')).status).toBe(400);
      const clock = await set('2026-12-08', '14:20');
      expect(clock.body.demoClock.isoTime).toBe('2026-12-08T19:20:00.000Z');
      expect((await fac.agent.get('/api/timetable/dashboard')).body.currentClass.subjectCode).toBe('MAT154');
    } finally {
      await dbCtx.db.update(institutionSettings).set({ value: 'Asia/Kolkata' }).where(eq(institutionSettings.key, 'timezone'));
      await fac.agent.put('/api/timetable/demo-clock').set('X-CSRF-Token', fac.csrfToken).send({ enabled: false });
    }
  });

  it('checks room conflicts and rejects a duplicate submitted concurrently', async () => {
    const admin = await loginAs('admin.demo@sastra.example.edu', 'SastraAdmin#2026');
    const [term] = await dbCtx.db.select().from(semesters).where(eq(semesters.code, '2026-27-ODD'));
    const [faculty] = await dbCtx.db.select().from(facultyProfiles).where(eq(facultyProfiles.facultyCode, 'SASTRA-FAC-102'));
    const entry = { semesterId: term!.id, academicYearId: term!.academicYearId, facultyId: faculty!.id,
      entryType: 'OTHER_NON_TEACHING', title: 'Meeting', dayOfWeek: 1, startTime: '08:45', endTime: '09:45', room: '  mat-305 ' };
    const post = (body: typeof entry) => admin.agent.post('/api/timetable/admin/entries').set('X-CSRF-Token', admin.csrfToken).send(body);
    expect((await post(entry)).body.error.details.conflicts[0].type).toBe('ROOM_OVERLAP');
    const requests = await Promise.all([post({ ...entry, dayOfWeek: 7 }), post({ ...entry, dayOfWeek: 7 })]);
    expect(requests.map(r => r.status).sort()).toEqual([201, 409]);
    expect(requests.find(r => r.status === 409)?.body.error.details.conflicts[0].type).toBe('DUPLICATE');
  });

  it('preserves moved sessions and holidays when regenerating a range twice', async () => {
    const admin = await loginAs('admin.demo@sastra.example.edu', 'SastraAdmin#2026');
    const post = (path: string, body: object) => admin.agent.post('/api/timetable/admin/' + path)
      .set('X-CSRF-Token', admin.csrfToken).send(body);
    const [src] = await dbCtx.db.select().from(classSessions).where(and(
      eq(classSessions.sessionDate, '2026-11-02'), eq(classSessions.periodLabel, 'P3')));
    const targetDate = '2026-11-09';
    // Simulate a week that the administrator has not generated yet.
    await dbCtx.db.delete(classSessions).where(eq(classSessions.sessionDate, targetDate));
    const move = { newDate: targetDate, newStartTime: '17:30', newEndTime: '18:30', reason: 'Class moved' };
    expect((await post('sessions/' + src!.id + '/reschedule', move)).status).toBe(201);
    expect((await post('sessions/' + src!.id + '/reschedule', move)).status).toBe(409);
    const generated = { semesterId: src!.semesterId, facultyId: src!.facultyId, startDate: targetDate, endDate: targetDate };
    expect((await post('generate-sessions', generated)).body.createdCount).toBe(4);
    expect((await post('generate-sessions', generated)).body.createdCount).toBe(0);
    const details = await admin.agent.get('/api/timetable/sessions').query({ startDate: '2026-11-02', endDate: '2026-11-02' });
    const old = (details.body.sessions as ClassSessionDTO[]).find(row => row.id === src!.id)!;
    expect(old.rescheduledTo).toEqual({ date: targetDate, startTime: '17:30', endTime: '18:30' });
    expect(old.derivedStatus.isRedPending).toBe(false);
    expect((await post('holidays', { holidayDate: targetDate, name: 'Campus holiday' })).status).toBe(201);
    const onHoliday = await dbCtx.db.select().from(classSessions).where(eq(classSessions.sessionDate, targetDate));
    expect(onHoliday.filter(s => s.sessionKind === 'REGULAR').every(s => s.status === 'CANCELLED')).toBe(true);
    expect((await post('generate-sessions', generated)).body.skippedHolidayCount).toBe(1);
  });

  it('filters by subject and program and reads attendance for the exact meeting', async () => {
    const fac = await loginAs('C2335', 'SastraFaculty#2026');
    const [subject] = await dbCtx.db.select().from(subjects).where(eq(subjects.code, 'MAT154'));
    const [program] = await dbCtx.db.select().from(programs).where(eq(programs.code, 'BTECH-CSE'));
    const query = { startDate: '2026-12-07', endDate: '2026-12-11', subjectId: subject!.id, programId: program!.id };
    const get = async () => (await fac.agent.get('/api/timetable/sessions').query(query)).body.sessions as ClassSessionDTO[];
    const week = await get();
    expect(week).toHaveLength(4);
    expect(week.every(s => s.subjectCode === 'MAT154' && s.programCode === 'BTECH-CSE')).toBe(true);
    const [wrong] = await dbCtx.db.select().from(programs).where(eq(programs.code, 'MSC-DS'));
    expect((await fac.agent.get('/api/timetable/sessions').query({ ...query, programId: wrong!.id })).body.sessions).toEqual([]);
    expect(await dbCtx.db.select().from(attendanceSessions)).toHaveLength(0);
    const [admin] = await dbCtx.db.select().from(users).where(eq(users.role, 'ADMIN'));
    await dbCtx.db.insert(attendanceSessions).values({ classSessionId: week[0]!.id, submittedBy: admin!.id });
    const refreshed = await get();
    expect(refreshed.filter(s => s.derivedStatus.attendanceStatus === 'SUBMITTED').map(s => s.id)).toEqual([week[0]!.id]);
  });

  it('adds missing timetable data on a populated database and retains Section C enrollments across retries', async () => {
    const [section] = await dbCtx.db.select().from(sections).where(eq(sections.name, 'I-C'));
    const original = await dbCtx.db.select().from(studentEnrollments).where(eq(studentEnrollments.sectionId, section!.id));
    expect(original.length).toBeGreaterThan(0);
    const [faculty] = await dbCtx.db.select().from(facultyProfiles).where(eq(facultyProfiles.facultyCode, 'C2335'));
    await dbCtx.db.delete(classSessions).where(eq(classSessions.facultyId, faculty!.id));
    await dbCtx.db.delete(timetableEntries).where(eq(timetableEntries.facultyId, faculty!.id));
    await seedDatabase(dbCtx);
    await seedDatabase(dbCtx);
    const rules = await dbCtx.db.select().from(timetableEntries).where(eq(timetableEntries.facultyId, faculty!.id));
    expect(rules).toHaveLength(19);
    expect(rules.filter(rule => rule.sectionId === section!.id)).toHaveLength(4);
    expect(await dbCtx.db.select().from(studentEnrollments).where(eq(studentEnrollments.sectionId, section!.id))).toEqual(original);
  });
});
