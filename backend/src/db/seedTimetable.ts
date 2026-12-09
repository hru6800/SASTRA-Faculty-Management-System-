import { and, eq, gt, inArray, lt, notExists, or, sql } from 'drizzle-orm';
import { hashPassword } from '../lib/password.js';
import { DEFAULT_BELL_PERIODS } from '../lib/settings.js';
import { generateSessionsFromTimetable } from '../lib/timetableValidation.js';
import type { AppDatabase } from './index.js';
import { attendanceSessions, auditLogs, classSessions, departments, facultyAssignments, facultyProfiles, institutionSettings, programs,
  sections, semesters, subjectOfferings, subjects, timetableEntries, users } from './schema.js';

export async function seedFacultyTimetable(database: AppDatabase): Promise<void> {
  await database.transaction(async (db) => {
    await db.execute(sql`LOCK TABLE timetable_entries IN SHARE ROW EXCLUSIVE MODE`);
    const [oddSem] = await db.select().from(semesters).where(eq(semesters.code, '2026-27-ODD'));
    const [adminUser] = await db.select().from(users).where(eq(users.role, 'ADMIN')).limit(1);
    if (!oddSem || !adminUser) throw new Error('The timetable seed requires the 2026-27 odd semester and an admin.');
    const academicYearId = oddSem.academicYearId;

    await db.insert(departments).values([
      { code: 'MAT', name: 'Department of Mathematics' },
      { code: 'MECH', name: 'Department of Mechanical Engineering' },
    ]).onConflictDoNothing();
    const [math] = await db.select().from(departments).where(eq(departments.code, 'MAT'));
    const [mech] = await db.select().from(departments).where(eq(departments.code, 'MECH'));
    await db.insert(programs).values([
      { code: 'BTECH-AS', name: 'B.Tech Aerospace / Applied Sciences', departmentId: math!.id, durationYears: 4 },
      { code: 'BTECH-MECH', name: 'B.Tech Mechanical Engineering', departmentId: mech!.id, durationYears: 4 },
      { code: 'MSC-DS', name: 'M.Sc. Data Science', departmentId: math!.id, durationYears: 2, degreeType: 'PG' },
    ]).onConflictDoNothing();

    const [existingFaculty] = await db.select().from(facultyProfiles).where(eq(facultyProfiles.facultyCode, 'C2335'));
    let faculty = existingFaculty;
    if (!faculty) {
      const email = 'mallikaarjunan.maths@sastra.example.edu';
      await db.insert(users).values({ email, role: 'FACULTY', passwordHash: await hashPassword('SastraFaculty#2026') }).onConflictDoNothing();
      const [user] = await db.select().from(users).where(eq(users.email, email));
      [faculty] = await db.insert(facultyProfiles).values({
        userId: user!.id, facultyCode: 'C2335', fullName: 'Dr. M. Mallikaarjunan',
        designation: 'Senior Assistant Professor', departmentId: math!.id, canImportExcel: true,
      }).returning();
    }
    const facultyId = faculty!.id;
    const courses = [
      { code: 'MAT154', name: 'Calculus', program: 'BTECH-CSE', section: 'I-C', batch: '2026-2030', room: 'VKJ-103' },
      { code: 'MAT201R01', name: 'Engineering Mathematics III', program: 'BTECH-AS', section: 'II-AS', batch: '2025-2029', room: 'SOC-102' },
      { code: 'MAT307R01', name: 'Statistical Methods', program: 'BTECH-MECH', section: 'III MECH-A', batch: '2024-2028', room: 'MECH-201' },
      { code: 'MAT337', name: 'Data Science using Python', program: 'MSC-DS', section: 'I M.Sc. DS', batch: '2026-2028', room: 'MAT-305' },
    ];
    const offerings = new Map<string, typeof subjectOfferings.$inferSelect>();
    for (const course of courses) {
      const [program] = await db.select().from(programs).where(eq(programs.code, course.program));
      if (!program) throw new Error('Missing timetable program ' + course.program);
      const sectionKey = and(eq(sections.programId, program.id), eq(sections.semesterId, oddSem.id),
        eq(sections.batchLabel, course.batch), inArray(sections.name, course.code === 'MAT154' ? ['I-C', 'C'] : [course.section]));
      let [section] = await db.select().from(sections).where(sectionKey).orderBy(sections.name);
      if (!section) {
        [section] = await db.insert(sections).values({ programId: program.id, semesterId: oddSem.id,
          name: course.section, batchLabel: course.batch, defaultRoom: course.room }).returning();
      }

      await db.insert(subjects).values({ code: course.code, name: course.name, departmentId: math!.id,
        subjectType: 'THEORY', credits: course.code === 'MAT337' ? '5.0' : '4.0' }).onConflictDoNothing();
      const [subject] = await db.select().from(subjects).where(eq(subjects.code, course.code));
      const offeringKey = { subjectId: subject!.id, semesterId: oddSem.id, sectionId: section!.id };
      await db.insert(subjectOfferings).values({ ...offeringKey, academicYearId }).onConflictDoNothing();
      const [offering] = await db.select().from(subjectOfferings).where(and(eq(subjectOfferings.subjectId, subject!.id),
        eq(subjectOfferings.semesterId, oddSem.id), eq(subjectOfferings.sectionId, section!.id)));
      offerings.set(course.code, offering!);
      await db.insert(facultyAssignments).values({ facultyId, subjectOfferingId: offering!.id,
        roleType: 'PRIMARY', assignedBy: adminUser.id }).onConflictDoNothing();
    }

    await db.insert(institutionSettings).values([
      { key: 'bell_periods', value: DEFAULT_BELL_PERIODS, description: 'University periods and breaks' },
      { key: 'demo_clock', value: { enabled: false, isoTime: null }, description: 'Institutional demo clock' },
    ]).onConflictDoNothing();
    const slots: Array<[day: number, period: string, subject: string | null]> = [
      [1, 'P1', 'MAT337'],
      [1, 'P3', 'MAT154'],
      [1, 'P5', 'MAT201R01'],
      [1, 'P7', null],
      [2, 'P5', 'MAT307R01'],
      [2, 'P6', 'MAT154'],
      [2, 'P8', 'MAT337'],
      [3, 'P1', 'MAT154'],
      [3, 'P2', 'MAT307R01'],
      [3, 'P4', 'MAT337'],
      [3, 'P6', 'MAT201R01'],
      [3, 'P7', null],
      [4, 'P1', 'MAT337'],
      [4, 'P2', 'MAT201R01'],
      [4, 'P4', 'MAT154'],
      [4, 'P6', 'MAT307R01'],
      [5, 'P2', 'MAT307R01'],
      [5, 'P3+P4', 'MAT337'],
      [5, 'P8', 'MAT201R01'],
    ];
    const existing = await db.select().from(timetableEntries).where(and(
      eq(timetableEntries.facultyId, facultyId), eq(timetableEntries.semesterId, oddSem.id)));
    for (const [dayOfWeek, periodLabel, subject] of slots) {
      const offering = subject ? offerings.get(subject) : undefined;
      if (existing.some(e => e.dayOfWeek === dayOfWeek && e.periodLabel === periodLabel &&
        e.subjectOfferingId === (offering?.id ?? null))) continue;
      const periods = periodLabel.split('+');
      const start = DEFAULT_BELL_PERIODS.find(p => p.code === periods[0])!;
      const end = DEFAULT_BELL_PERIODS.find(p => p.code === periods.at(-1))!;
      const lab = periodLabel === 'P3+P4';
      await db.insert(timetableEntries).values({
        academicYearId, semesterId: oddSem.id, facultyId, dayOfWeek, periodLabel,
        startTime: start.startTime, endTime: end.endTime,
        subjectOfferingId: offering?.id, sectionId: offering?.sectionId,
        entryType: subject ? 'TEACHING' : 'MENTOR_MEETING',
        title: lab ? 'MAT337 LAB' : subject ? null : 'Mentor Meeting',
        room: lab ? 'DS-LAB-1' : courses.find(c => c.code === subject)?.room ?? 'MAT-Faculty Cabin',
        isLab: lab, createdBy: adminUser.id,
      });
    }
    // The original seed generated a rolling window which could extend past the term.
    const corrected = await db.update(classSessions).set({
      status: 'CANCELLED', cancellationReason: 'Outside the odd semester dates', updatedAt: new Date(),
    }).where(and(eq(classSessions.facultyId, facultyId), eq(classSessions.semesterId, oddSem.id),
      eq(classSessions.sessionKind, 'REGULAR'), eq(classSessions.status, 'SCHEDULED'),
      or(lt(classSessions.sessionDate, oddSem.startDate), gt(classSessions.sessionDate, oddSem.endDate)),
      notExists(db.select().from(attendanceSessions).where(eq(attendanceSessions.classSessionId, classSessions.id)))
    )).returning();
    if (corrected.length) await db.insert(auditLogs).values({
      action: 'TIMETABLE_SEED_TERM_CORRECTED', entityType: 'semester', entityId: oddSem.id,
      newValues: { cancelledSessionIds: corrected.map(row => row.id) },
    });
    await generateSessionsFromTimetable(db, { semesterId: oddSem.id, facultyId,
      startDate: oddSem.startDate, endDate: oddSem.endDate });
  });
}
