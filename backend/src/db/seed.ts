import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sql } from 'drizzle-orm';
import { loadEnv } from '../config/env.js';
import { hashPassword } from '../lib/password.js';
import { createDatabase, type DatabaseContext } from './index.js';
import { seedFacultyTimetable } from './seedTimetable.js';
import { runMigrations } from './migrate.js';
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
  studentEnrollments,
  studentSubjectEnrollments,
  students,
  subjectOfferings,
  subjects,
  users,
} from './schema.js';

export interface SeedResult {
  adminEmail: string;
  facultyEmails: string[];
  departmentCodes: string[];
  semesterCodes: string[];
}

export async function seedDatabase(
  dbCtx: DatabaseContext,
  options?: { reset?: boolean },
): Promise<SeedResult> {
  await runMigrations(dbCtx);

  if (options?.reset) {
    await dbCtx.executeRawSql(`
      TRUNCATE TABLE
        attendance_sessions,
        class_sessions,
        academic_holidays,
        timetable_entries,
        excel_import_errors,
        excel_import_jobs,
        student_subject_enrollments,
        audit_logs,
        faculty_assignments,
        subject_offerings,
        subjects,
        student_enrollments,
        students,
        sections,
        semesters,
        academic_years,
        programs,
        faculty_profiles,
        departments,
        user_sessions,
        users,
        institution_settings
      RESTART IDENTITY CASCADE;
    `);
  }

  const existingUsers = await dbCtx.db.select({ id: users.id }).from(users).limit(1);
  if (existingUsers.length > 0 && !options?.reset) {
    await seedFacultyTimetable(dbCtx.db);
    return {
      adminEmail: 'admin.demo@sastra.example.edu',
      facultyEmails: [
        'ananya.cse@sastra.example.edu',
        'karthik.cse@sastra.example.edu',
        'meera.ece@sastra.example.edu',
        'mallikaarjunan.maths@sastra.example.edu',
      ],
      departmentCodes: ['CSE', 'ECE', 'MAT', 'MECH'],
      semesterCodes: ['2026-27-ODD', '2026-27-EVEN'],
    };
  }

  const db = dbCtx.db;
  const adminPasswordHash = await hashPassword('SastraAdmin#2026');
  const facultyPasswordHash = await hashPassword('SastraFaculty#2026');

  // 1. Departments (2 departments)
  const [cseDept, eceDept] = await db
    .insert(departments)
    .values([
      {
        code: 'CSE',
        name: 'School of Computing — Computer Science & Engineering',
        isActive: true,
      },
      {
        code: 'ECE',
        name: 'School of Electrical & Electronics — ECE',
        isActive: true,
      },
    ])
    .returning();

  if (!cseDept || !eceDept) throw new Error('Failed to seed departments');

  // 2. Programs
  const [btechCse, btechEce] = await db
    .insert(programs)
    .values([
      {
        departmentId: cseDept.id,
        code: 'BTECH-CSE',
        name: 'B.Tech Computer Science and Engineering',
        degreeType: 'UG',
        durationYears: 4,
      },
      {
        departmentId: eceDept.id,
        code: 'BTECH-ECE',
        name: 'B.Tech Electronics and Communication Engineering',
        degreeType: 'UG',
        durationYears: 4,
      },
    ])
    .returning();

  if (!btechCse || !btechEce) throw new Error('Failed to seed programs');

  // 3. Academic Years & Semesters
  const [ay2025, ay2026] = await db
    .insert(academicYears)
    .values([
      {
        label: '2025-2026',
        startDate: '2025-07-01',
        endDate: '2026-05-31',
        isCurrent: false,
      },
      {
        label: '2026-2027',
        startDate: '2026-07-01',
        endDate: '2027-05-31',
        isCurrent: true,
      },
    ])
    .returning();

  if (!ay2025 || !ay2026) throw new Error('Failed to seed academic years');

  const [prevEvenSem, oddSem, evenSem] = await db
    .insert(semesters)
    .values([
      {
        academicYearId: ay2025.id,
        code: '2025-26-EVEN',
        name: 'Even Semester (2025-26)',
        semesterNumber: 4,
        termType: 'EVEN',
        startDate: '2026-01-05',
        endDate: '2026-05-20',
        isCurrent: false,
        isActive: true,
      },
      {
        academicYearId: ay2026.id,
        code: '2026-27-ODD',
        name: 'Odd Semester (2026-27)',
        semesterNumber: 5,
        termType: 'ODD',
        startDate: '2026-07-15',
        endDate: '2026-12-20',
        isCurrent: true,
        isActive: true,
      },
      {
        academicYearId: ay2026.id,
        code: '2026-27-EVEN',
        name: 'Even Semester (2026-27)',
        semesterNumber: 6,
        termType: 'EVEN',
        startDate: '2027-01-06',
        endDate: '2027-05-20',
        isCurrent: false,
        isActive: true,
      },
    ])
    .returning();

  if (!prevEvenSem || !oddSem || !evenSem) throw new Error('Failed to seed semesters');

  // 4. Sections
  const [csePrevSecA, cseSecA, cseSecB, cseSecC, eceSecA] = await db
    .insert(sections)
    .values([
      {
        programId: btechCse.id,
        semesterId: prevEvenSem.id,
        batchLabel: '2024-2028',
        name: 'A',
        defaultRoom: 'VKJ-201',
      },
      {
        programId: btechCse.id,
        semesterId: oddSem.id,
        batchLabel: '2024-2028',
        name: 'A',
        defaultRoom: 'VKJ-301',
      },
      {
        programId: btechCse.id,
        semesterId: oddSem.id,
        batchLabel: '2024-2028',
        name: 'B',
        defaultRoom: 'VKJ-302',
      },
      {
        programId: btechCse.id,
        semesterId: oddSem.id,
        batchLabel: '2026-2030',
        name: 'I-C',
        defaultRoom: 'VKJ-103',
      },
      {
        programId: btechEce.id,
        semesterId: oddSem.id,
        batchLabel: '2024-2028',
        name: 'A',
        defaultRoom: 'SOC-204',
      },
    ])
    .returning();

  if (!csePrevSecA || !cseSecA || !cseSecB || !cseSecC || !eceSecA) {
    throw new Error('Failed to seed sections');
  }

  // 5. Subjects
  const [subDbms, subOs, subCn, subVlsi] = await db
    .insert(subjects)
    .values([
      {
        departmentId: cseDept.id,
        code: 'CSE301',
        name: 'Database Management Systems',
        credits: '4.0',
        subjectType: 'THEORY',
      },
      {
        departmentId: cseDept.id,
        code: 'CSE302',
        name: 'Operating Systems',
        credits: '4.0',
        subjectType: 'THEORY',
      },
      {
        departmentId: cseDept.id,
        code: 'CSE303L',
        name: 'Computer Networks Laboratory',
        credits: '2.0',
        subjectType: 'LAB',
      },
      {
        departmentId: eceDept.id,
        code: 'ECE301',
        name: 'VLSI Design Fundamentals',
        credits: '3.0',
        subjectType: 'THEORY',
      },
    ])
    .returning();

  if (!subDbms || !subOs || !subCn || !subVlsi) throw new Error('Failed to seed subjects');

  // 6. Subject Offerings
  const [offPrevOsA, offDbmsA, offDbmsB, offOsA, offDbmsC, offCnB, offVlsiA] = await db
    .insert(subjectOfferings)
    .values([
      {
        subjectId: subOs.id,
        academicYearId: ay2025.id,
        semesterId: prevEvenSem.id,
        sectionId: csePrevSecA.id,
      },
      {
        subjectId: subDbms.id,
        academicYearId: ay2026.id,
        semesterId: oddSem.id,
        sectionId: cseSecA.id,
      },
      {
        subjectId: subDbms.id,
        academicYearId: ay2026.id,
        semesterId: oddSem.id,
        sectionId: cseSecB.id,
      },
      {
        subjectId: subOs.id,
        academicYearId: ay2026.id,
        semesterId: oddSem.id,
        sectionId: cseSecA.id,
      },
      {
        subjectId: subDbms.id,
        academicYearId: ay2026.id,
        semesterId: oddSem.id,
        sectionId: cseSecC.id,
      },
      {
        subjectId: subCn.id,
        academicYearId: ay2026.id,
        semesterId: oddSem.id,
        sectionId: cseSecB.id,
      },
      {
        subjectId: subVlsi.id,
        academicYearId: ay2026.id,
        semesterId: oddSem.id,
        sectionId: eceSecA.id,
      },
    ])
    .returning();

  if (!offPrevOsA || !offDbmsA || !offDbmsB || !offOsA || !offDbmsC || !offCnB || !offVlsiA) {
    throw new Error('Failed to seed offerings');
  }

  // 7. Users (1 Admin, 3 Faculty — synthetic only)
  const [adminUser, fac1User, fac2User, fac3User] = await db
    .insert(users)
    .values([
      {
        email: 'admin.demo@sastra.example.edu',
        passwordHash: adminPasswordHash,
        role: 'ADMIN',
        isActive: true,
      },
      {
        email: 'ananya.cse@sastra.example.edu',
        passwordHash: facultyPasswordHash,
        role: 'FACULTY',
        isActive: true,
      },
      {
        email: 'karthik.cse@sastra.example.edu',
        passwordHash: facultyPasswordHash,
        role: 'FACULTY',
        isActive: true,
      },
      {
        email: 'meera.ece@sastra.example.edu',
        passwordHash: facultyPasswordHash,
        role: 'FACULTY',
        isActive: true,
      },
    ])
    .returning();

  if (!adminUser || !fac1User || !fac2User || !fac3User) {
    throw new Error('Failed to seed users');
  }

  const [adminProf, fac1Prof, fac2Prof, fac3Prof] = await db
    .insert(facultyProfiles)
    .values([
      {
        userId: adminUser.id,
        facultyCode: 'SASTRA-ADM-001',
        fullName: 'Dr. Ramesh Sundaram (Demo Admin)',
        designation: 'Academic Dean (Demo)',
        departmentId: cseDept.id,
        canImportExcel: true,
      },
      {
        userId: fac1User.id,
        facultyCode: 'SASTRA-FAC-101',
        fullName: 'Dr. Ananya Krishnan',
        designation: 'Associate Professor',
        departmentId: cseDept.id,
        canImportExcel: true,
      },
      {
        userId: fac2User.id,
        facultyCode: 'SASTRA-FAC-102',
        fullName: 'Prof. Karthik Narayanan',
        designation: 'Assistant Professor',
        departmentId: cseDept.id,
        canImportExcel: false,
      },
      {
        userId: fac3User.id,
        facultyCode: 'SASTRA-FAC-201',
        fullName: 'Dr. Meera Venkatraman',
        designation: 'Professor',
        departmentId: eceDept.id,
        canImportExcel: false,
      },
    ])
    .returning();

  if (!adminProf || !fac1Prof || !fac2Prof || !fac3Prof) {
    throw new Error('Failed to seed faculty profiles');
  }

  // 8. Faculty Assignments
  await db.insert(facultyAssignments).values([
    {
      facultyId: fac1Prof.id,
      subjectOfferingId: offPrevOsA.id,
      roleType: 'PRIMARY',
      assignedBy: adminUser.id,
    },
    {
      facultyId: fac1Prof.id,
      subjectOfferingId: offDbmsA.id,
      roleType: 'PRIMARY',
      assignedBy: adminUser.id,
    },
    {
      facultyId: fac1Prof.id,
      subjectOfferingId: offOsA.id,
      roleType: 'PRIMARY',
      assignedBy: adminUser.id,
    },
    {
      facultyId: fac1Prof.id,
      subjectOfferingId: offDbmsC.id,
      roleType: 'PRIMARY',
      assignedBy: adminUser.id,
    },
    {
      facultyId: fac2Prof.id,
      subjectOfferingId: offDbmsB.id,
      roleType: 'PRIMARY',
      assignedBy: adminUser.id,
    },
    {
      facultyId: fac2Prof.id,
      subjectOfferingId: offCnB.id,
      roleType: 'LAB_INSTRUCTOR',
      assignedBy: adminUser.id,
    },
    {
      facultyId: fac3Prof.id,
      subjectOfferingId: offVlsiA.id,
      roleType: 'PRIMARY',
      assignedBy: adminUser.id,
    },
  ]);

  // 8b. Synthetic Students (application_number required & unique; register_number nullable)
  const [stu1, stu2, stu3] = await db
    .insert(students)
    .values([
      {
        applicationNumber: 'BTMTI2400101',
        registerNumber: '126003001',
        fullName: 'Aarav Raghuraman (Demo)',
        departmentId: cseDept.id,
        programId: btechCse.id,
        batchLabel: '2024-2028',
        collegeEmail: '126003001@sastra.example.edu',
        status: 'ACTIVE',
      },
      {
        applicationNumber: '002400202',
        registerNumber: null,
        fullName: 'Divya Venkatesh (Demo)',
        departmentId: cseDept.id,
        programId: btechCse.id,
        batchLabel: '2024-2028',
        collegeEmail: null,
        status: 'ACTIVE',
      },
      {
        applicationNumber: 'BTMTI2400303',
        registerNumber: '126004015',
        fullName: 'Siddharth Balaji (Demo)',
        departmentId: eceDept.id,
        programId: btechEce.id,
        batchLabel: '2024-2028',
        collegeEmail: '126004015@sastra.example.edu',
        status: 'ACTIVE',
      },
    ])
    .returning();

  if (!stu1 || !stu2 || !stu3) throw new Error('Failed to seed synthetic students');

  const [enr1Prev, enr1Curr, enr2Curr, enr3Curr] = await db
    .insert(studentEnrollments)
    .values([
      {
        studentId: stu1.id,
        academicYearId: ay2025.id,
        semesterId: prevEvenSem.id,
        programId: btechCse.id,
        sectionId: csePrevSecA.id,
        batchLabel: '2024-2028',
        status: 'COMPLETED',
      },
      {
        studentId: stu1.id,
        academicYearId: ay2026.id,
        semesterId: oddSem.id,
        programId: btechCse.id,
        sectionId: cseSecA.id,
        batchLabel: '2024-2028',
        status: 'ENROLLED',
      },
      {
        studentId: stu2.id,
        academicYearId: ay2026.id,
        semesterId: oddSem.id,
        programId: btechCse.id,
        sectionId: cseSecB.id,
        batchLabel: '2024-2028',
        status: 'ENROLLED',
      },
      {
        studentId: stu3.id,
        academicYearId: ay2026.id,
        semesterId: oddSem.id,
        programId: btechEce.id,
        sectionId: eceSecA.id,
        batchLabel: '2024-2028',
        status: 'ENROLLED',
      },
    ])
    .returning();

  if (!enr1Prev || !enr1Curr || !enr2Curr || !enr3Curr) {
    throw new Error('Failed to seed student enrollments');
  }

  await db.insert(studentSubjectEnrollments).values([
    {
      studentId: stu1.id,
      studentEnrollmentId: enr1Prev.id,
      subjectOfferingId: offPrevOsA.id,
      marks: '88.50',
      maxMarks: '100.00',
      grade: 'A+',
      resultStatus: 'PASS',
    },
    {
      studentId: stu1.id,
      studentEnrollmentId: enr1Curr.id,
      subjectOfferingId: offDbmsA.id,
      marks: null,
      maxMarks: null,
      grade: null,
      resultStatus: null,
    },
    {
      studentId: stu2.id,
      studentEnrollmentId: enr2Curr.id,
      subjectOfferingId: offDbmsB.id,
      marks: null,
      maxMarks: null,
      grade: null,
      resultStatus: null,
    },
  ]);

  // 9. Institution Settings
  await db
    .insert(institutionSettings)
    .values([
      {
        key: 'timezone',
        value: 'Asia/Kolkata',
        description: 'Official institutional timezone for schedules and attendance',
        updatedBy: adminUser.id,
      },
      {
        key: 'institution_name',
        value: 'SASTRA Deemed University',
        description: 'Display name shown in portal header and reports',
        updatedBy: adminUser.id,
      },
      {
        key: 'advance_attendance_allowed',
        value: false,
        description: 'Whether future classes are marked pending before start time',
        updatedBy: adminUser.id,
      },
      {
        key: 'late_counts_as_present',
        value: true,
        description: 'Whether Late attendance counts toward present percentage',
        updatedBy: adminUser.id,
      },
      {
        key: 'excused_counts_as_present',
        value: true,
        description: 'Whether Excused attendance counts toward present percentage',
        updatedBy: adminUser.id,
      },
    ])
    .onConflictDoNothing();

  await seedFacultyTimetable(db);

  // 10. Initial Audit Entry
  await db.insert(auditLogs).values({
    actorUserId: adminUser.id,
    actorEmail: adminUser.email,
    action: 'SYSTEM_SEED_COMPLETED',
    entityType: 'system',
    newValues: { departments: 2, faculty: 3, semesters: 2, sections: 3, subjects: 4 },
  });

  // Ensure sql import is referenced cleanly
  void sql;

  return {
    adminEmail: adminUser.email,
    facultyEmails: [fac1User.email, fac2User.email, fac3User.email, 'mallikaarjunan.maths@sastra.example.edu'],
    departmentCodes: ['CSE', 'ECE', 'MAT', 'MECH'],
    semesterCodes: ['2026-27-ODD', '2026-27-EVEN'],
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const reset = process.argv.includes('--reset');
  const env = loadEnv();
  if (env.NODE_ENV === 'production') throw new Error('Demo seeding and reset require a development or test environment.');
  const dbCtx = await createDatabase(env);
  try {
    const result = await seedDatabase(dbCtx, { reset });
    console.log('Seed complete:', result);
  } finally {
    await dbCtx.close();
  }
}
