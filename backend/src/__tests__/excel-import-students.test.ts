import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import * as XLSX from 'xlsx';
import { eq } from 'drizzle-orm';
import { createApp } from '../app.js';
import type { AppEnv } from '../config/env.js';
import { createDatabase, type DatabaseContext } from '../db/index.js';
import {
  academicYears,
  departments,
  programs,
  sections,
  semesters,
  students,
} from '../db/schema.js';
import { seedDatabase } from '../db/seed.js';
import { executeImportTransaction } from '../lib/excelImport.js';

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

function makeWorkbookBuffer(sheets: Array<{ name: string; rows: unknown[][] }>): Buffer {
  const wb = XLSX.utils.book_new();
  for (const s of sheets) {
    const ws = XLSX.utils.aoa_to_sheet(s.rows);
    XLSX.utils.book_append_sheet(wb, ws, s.name);
  }
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

function buildSectionCWorkbook(studentRows: Array<[number | string, string, string]>): Buffer {
  const rows: unknown[][] = [
    ['SASTRA Deemed University — Section C Students (Synthetic Demo)'],
    [`Total Students: ${studentRows.length}`],
    ['Dates:', '', '', '', '', '10-Aug-2026', '11-Aug-2026', '12-Aug-2026'],
    ['No.', 'Application No.', 'Student Name', 'Column1', 'Column2', '10-Aug', '11-Aug', '12-Aug'],
    ...studentRows.map(([no, appNo, name]) => [
      no,
      appNo,
      name,
      'x',
      'y',
      'P',
      'A',
      'P',
    ]),
  ];
  return makeWorkbookBuffer([
    { name: 'Summary', rows: [['Cover sheet']] },
    { name: 'Section C', rows },
  ]);
}

describe('Phase 2: Excel Import Wizard, Validation, & Student Academic Records', () => {
  let dbCtx: DatabaseContext;
  let app: ReturnType<typeof createApp>;

  let cseDeptId: string;
  let btechCseProgId: string;
  let ay2026Id: string;
  let oddSemId: string;
  let evenSemId: string;
  let secICId: string;

  beforeAll(async () => {
    dbCtx = await createDatabase(testEnv, { inMemory: true });
    await seedDatabase(dbCtx, { reset: true });
    app = createApp(dbCtx.db, testEnv);

    const [cse] = await dbCtx.db
      .select()
      .from(departments)
      .where(eq(departments.code, 'CSE'));
    const [prog] = await dbCtx.db
      .select()
      .from(programs)
      .where(eq(programs.code, 'BTECH-CSE'));
    const [ay] = await dbCtx.db
      .select()
      .from(academicYears)
      .where(eq(academicYears.label, '2026-2027'));
    const [oddSem] = await dbCtx.db
      .select()
      .from(semesters)
      .where(eq(semesters.code, '2026-27-ODD'));
    const [evenSem] = await dbCtx.db
      .select()
      .from(semesters)
      .where(eq(semesters.code, '2026-27-EVEN'));
    const [secIC] = await dbCtx.db
      .select()
      .from(sections)
      .where(eq(sections.name, 'I-C'));

    cseDeptId = cse!.id;
    btechCseProgId = prog!.id;
    ay2026Id = ay!.id;
    oddSemId = oddSem!.id;
    evenSemId = evenSem!.id;
    secICId = secIC!.id;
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

  it('auto-detects row 4 header, skips title rows, extracts Total Students: 63, and ignores No./Column1/2/dates', async () => {
    const admin = await loginAs('admin.demo@sastra.example.edu', 'SastraAdmin#2026');
    const fake63: Array<[number, string, string]> = Array.from({ length: 63 }, (_, i) => [
      i + 1,
      i === 0 ? '002619671' : `BTMTI2619${String(i + 100).padStart(3, '0')}`,
      i === 1 ? 'Synthetic Student Two  ' : `Synthetic Student ${i + 1}`,
    ]);
    const buffer = buildSectionCWorkbook(fake63);

    const parseRes = await admin.agent
      .post('/api/imports/parse')
      .set('X-CSRF-Token', admin.csrfToken)
      .attach('file', buffer, 'Section C Students.xlsx');

    expect(parseRes.status).toBe(200);
    expect(parseRes.body.parsed.sheetName).toBe('Section C');
    expect(parseRes.body.parsed.autoDetectedHeaderRow).toBe(4);
    expect(parseRes.body.parsed.headerRow).toBe(4);
    expect(parseRes.body.parsed.detectedTotalStudents).toBe(63);
    expect(parseRes.body.parsed.skippedTitleRows.length).toBe(3);

    const cols = parseRes.body.parsed.columns as Array<{
      columnIndex: number;
      headerText: string;
      suggestedTarget: string;
    }>;
    expect(cols.find((c) => c.headerText === 'No.')?.suggestedTarget).toBe('IGNORE');
    expect(cols.find((c) => c.headerText === 'Application No.')?.suggestedTarget).toBe(
      'APPLICATION_NUMBER',
    );
    expect(cols.find((c) => c.headerText === 'Student Name')?.suggestedTarget).toBe(
      'STUDENT_NAME',
    );
    expect(cols.find((c) => c.headerText === 'Column1')?.suggestedTarget).toBe('IGNORE');
    expect(cols.find((c) => c.headerText === 'Column2')?.suggestedTarget).toBe('IGNORE');
    expect(cols.find((c) => c.headerText === '10-Aug')?.suggestedTarget).toBe('IGNORE');
    expect(cols.find((c) => c.headerText === '11-Aug')?.suggestedTarget).toBe('IGNORE');
    expect(cols.find((c) => c.headerText === '12-Aug')?.suggestedTarget).toBe('IGNORE');

    // Build mapping from suggestedTarget
    const columnMapping: Record<string, string> = {};
    for (const c of cols) columnMapping[String(c.columnIndex)] = c.suggestedTarget;

    const options = {
      sheetName: 'Section C',
      headerRow: 4,
      importMode: 'ADD_NEW_ONLY',
      columnMapping,
      context: {
        departmentId: cseDeptId,
        programId: btechCseProgId,
        academicYearId: ay2026Id,
        semesterId: oddSemId,
        sectionId: secICId,
      },
    };

    const valRes = await admin.agent
      .post('/api/imports/validate')
      .set('X-CSRF-Token', admin.csrfToken)
      .field('options', JSON.stringify(options))
      .attach('file', buffer, 'Section C Students.xlsx');

    expect(valRes.status).toBe(200);
    expect(valRes.body.validation.canConfirm).toBe(true);
    expect(valRes.body.validation.countMismatch).toBe(false);
    expect(valRes.body.validation.counts.rowsRead).toBe(63);
    expect(valRes.body.validation.counts.newStudents).toBe(63);
    expect(valRes.body.validation.counts.trailingSpaceWarnings).toBe(1);

    const execRes = await admin.agent
      .post('/api/imports/execute')
      .set('X-CSRF-Token', admin.csrfToken)
      .field('options', JSON.stringify(options))
      .attach('file', buffer, 'Section C Students.xlsx');

    expect(execRes.status).toBe(200);
    expect(execRes.body.status).toBe('COMPLETED');
    expect(execRes.body.importedCount).toBe(63);
    const maths = await loginAs('C2335', 'SastraFaculty#2026');
    const timetable = await maths.agent.get('/api/timetable/sessions').query({
      startDate: '2026-12-08', endDate: '2026-12-08', sectionId: secICId,
    });
    expect(timetable.body.sessions).toHaveLength(1);
    const attendance = await maths.agent.get('/api/attendance/' + timetable.body.sessions[0].id);
    expect(attendance.status).toBe(200);
    expect(attendance.body.rows).toHaveLength(63);
    expect(attendance.body.rows.every((row: {status: string}) => row.status === 'UNMARKED')).toBe(true);
    expect(timetable.body.sessions[0]).toMatchObject({ subjectCode: 'MAT154', sectionId: secICId, enrolledStudentCount: 63 });


    // Leading-zero Application No. preserved as text & nullable Register No. is null
    const [leadingZeroStudent] = await dbCtx.db
      .select()
      .from(students)
      .where(eq(students.applicationNumber, '002619671'));
    expect(leadingZeroStudent).toBeDefined();
    expect(leadingZeroStudent?.registerNumber).toBeNull();
  });

  it('updates existing student with optional Register No. matched by Application No. without duplicating', async () => {
    const admin = await loginAs('admin.demo@sastra.example.edu', 'SastraAdmin#2026');
    const regUpdateBuf = makeWorkbookBuffer([
      {
        name: 'Register Update',
        rows: [
          ['Application No.', 'Student Name', 'Register No.'],
          ['002619671', 'Synthetic Student 1', '126003777'],
        ],
      },
    ]);

    const options = {
      sheetName: 'Register Update',
      headerRow: 1,
      importMode: 'ADD_OR_UPDATE_ENROLLMENT',
      columnMapping: {
        '0': 'APPLICATION_NUMBER',
        '1': 'STUDENT_NAME',
        '2': 'REGISTER_NUMBER',
      },
      context: {
        departmentId: cseDeptId,
        programId: btechCseProgId,
        academicYearId: ay2026Id,
        semesterId: oddSemId,
        sectionId: secICId,
      },
    };

    const execRes = await admin.agent
      .post('/api/imports/execute')
      .set('X-CSRF-Token', admin.csrfToken)
      .field('options', JSON.stringify(options))
      .attach('file', regUpdateBuf, 'reg-update.xlsx');

    expect(execRes.status).toBe(200);
    expect(execRes.body.importedCount).toBe(0);
    expect(execRes.body.updatedCount).toBe(1);

    const matching = await dbCtx.db
      .select()
      .from(students)
      .where(eq(students.applicationNumber, '002619671'));
    expect(matching.length).toBe(1);
    expect(matching[0]?.registerNumber).toBe('126003777');
  });

  it('does not silently overwrite existing students in ADD_NEW_ONLY mode and flags duplicates', async () => {
    const admin = await loginAs('admin.demo@sastra.example.edu', 'SastraAdmin#2026');
    const dupDbBuf = makeWorkbookBuffer([
      {
        name: 'Sheet1',
        rows: [
          ['Application No.', 'Student Name'],
          ['002619671', 'Attempted Overwrite Name'],
        ],
      },
    ]);

    const valRes = await admin.agent
      .post('/api/imports/validate')
      .set('X-CSRF-Token', admin.csrfToken)
      .field(
        'options',
        JSON.stringify({
          sheetName: 'Sheet1',
          headerRow: 1,
          importMode: 'ADD_NEW_ONLY',
          columnMapping: { '0': 'APPLICATION_NUMBER', '1': 'STUDENT_NAME' },
          context: {
            departmentId: cseDeptId,
            programId: btechCseProgId,
            academicYearId: ay2026Id,
            semesterId: oddSemId,
            sectionId: secICId,
          },
        }),
      )
      .attach('file', dupDbBuf, 'dup-db.xlsx');

    expect(valRes.status).toBe(200);
    expect(valRes.body.validation.counts.duplicatesInDb).toBe(1);
    expect(valRes.body.validation.counts.skipped).toBe(1);
    expect(valRes.body.validation.preview[0].action).toBe('DUPLICATE');

    const [unchanged] = await dbCtx.db
      .select()
      .from(students)
      .where(eq(students.applicationNumber, '002619671'));
    expect(unchanged?.fullName).toBe('Synthetic Student 1');
  });

  it('stops on Total Students count mismatch, blank fields, duplicates in file, missing required columns, and date-column mapping', async () => {
    const admin = await loginAs('admin.demo@sastra.example.edu', 'SastraAdmin#2026');

    // Count mismatch: header says 63, only 2 rows
    const badBuf = makeWorkbookBuffer([
      {
        name: 'Section C',
        rows: [
          ['SASTRA Title'],
          ['Total Students: 63'],
          ['10-Aug'],
          ['No.', 'Application No.', 'Student Name', '10-Aug'],
          [1, 'BTMTI2699001', 'Valid Name', 'P'],
          [2, '', 'Missing App No', 'A'],
          [3, 'BTMTI2699001', '', 'P'],
        ],
      },
    ]);

    const valRes = await admin.agent
      .post('/api/imports/validate')
      .set('X-CSRF-Token', admin.csrfToken)
      .field(
        'options',
        JSON.stringify({
          sheetName: 'Section C',
          headerRow: 4,
          importMode: 'ADD_NEW_ONLY',
          columnMapping: {
            '0': 'IGNORE',
            '1': 'APPLICATION_NUMBER',
            '2': 'STUDENT_NAME',
            '3': 'GRADE', // Attempt to map date column!
          },
          context: {
            departmentId: cseDeptId,
            programId: btechCseProgId,
            academicYearId: ay2026Id,
            semesterId: oddSemId,
            sectionId: secICId,
          },
        }),
      )
      .attach('file', badBuf, 'bad-section-c.xlsx');

    expect(valRes.status).toBe(200);
    expect(valRes.body.validation.canConfirm).toBe(false);
    expect(valRes.body.validation.countMismatch).toBe(true);
    const codes = (valRes.body.validation.errors as Array<{ code: string }>).map(
      (e) => e.code,
    );
    expect(codes).toContain('COUNT_MISMATCH');
    expect(codes).toContain('ATTENDANCE_COLUMN_BLOCKED');
    expect(codes).toContain('BLANK_APPLICATION_NUMBER');
    expect(codes).toContain('BLANK_STUDENT_NAME');

    // Duplicate in file + missing required column check
    const dupFileBuf = makeWorkbookBuffer([
      {
        name: 'Sheet1',
        rows: [
          ['Application No.', 'Student Name'],
          ['BTMTI2699010', 'Student A'],
          ['BTMTI2699010', 'Student B'],
        ],
      },
    ]);

    const missingColRes = await admin.agent
      .post('/api/imports/validate')
      .set('X-CSRF-Token', admin.csrfToken)
      .field(
        'options',
        JSON.stringify({
          sheetName: 'Sheet1',
          headerRow: 1,
          importMode: 'ADD_NEW_ONLY',
          columnMapping: { '0': 'APPLICATION_NUMBER', '1': 'IGNORE' },
          context: {
            departmentId: cseDeptId,
            programId: btechCseProgId,
            academicYearId: ay2026Id,
            semesterId: oddSemId,
            sectionId: secICId,
          },
        }),
      )
      .attach('file', dupFileBuf, 'dup-file.xlsx');

    const missingCodes = (
      missingColRes.body.validation.errors as Array<{ code: string }>
    ).map((e) => e.code);
    expect(missingCodes).toContain('MISSING_REQUIRED_COLUMN');
    expect(missingCodes).toContain('DUPLICATE_IN_FILE');

    // Invalid semester/section context reported
    const badCtxRes = await admin.agent
      .post('/api/imports/validate')
      .set('X-CSRF-Token', admin.csrfToken)
      .field(
        'options',
        JSON.stringify({
          sheetName: 'Sheet1',
          headerRow: 1,
          importMode: 'ADD_NEW_ONLY',
          columnMapping: { '0': 'APPLICATION_NUMBER', '1': 'STUDENT_NAME' },
          context: {
            departmentId: cseDeptId,
            programId: btechCseProgId,
            academicYearId: ay2026Id,
            semesterId: evenSemId, // secICId belongs to oddSemId, not evenSemId!
            sectionId: secICId,
          },
        }),
      )
      .attach('file', dupFileBuf, 'bad-ctx.xlsx');
    const ctxCodes = (badCtxRes.body.validation.errors as Array<{ code: string }>).map(
      (e) => e.code,
    );
    expect(ctxCodes).toContain('INVALID_ACADEMIC_CONTEXT');
  });

  it('rolls back student inserts on mid-transaction error with valid uploader user', async () => {
    const admin = await loginAs('admin.demo@sastra.example.edu', 'SastraAdmin#2026');
    const meRes = await admin.agent.get('/api/auth/me');
    const adminUserId = meRes.body.user.id as string;

    const rollbackBuf = makeWorkbookBuffer([
      {
        name: 'Sheet1',
        rows: [
          ['Application No.', 'Student Name'],
          ['BTMTI26ROLL01', 'Rollback Student One'],
          ['BTMTI26ROLL02', 'Rollback Student Two'],
        ],
      },
    ]);

    const result = await executeImportTransaction(dbCtx.db, {
      actorUserId: adminUserId,
      actorEmail: 'admin.demo@sastra.example.edu',
      ipAddress: '127.0.0.1',
      filename: 'rollback-test.xlsx',
      buffer: rollbackBuf,
      sheetName: 'Sheet1',
      headerRow: 1,
      importMode: 'ADD_NEW_ONLY',
      columnMapping: { '0': 'APPLICATION_NUMBER', '1': 'STUDENT_NAME' },
      context: {
        departmentId: cseDeptId,
        programId: btechCseProgId,
        academicYearId: ay2026Id,
        semesterId: oddSemId,
        sectionId: secICId,
      },
      simulateCrashAfterFirstRow: true,
    });

    expect(result.status).toBe('ROLLED_BACK');
    expect(result.importedCount).toBe(0);

    const checkRow1 = await dbCtx.db
      .select()
      .from(students)
      .where(eq(students.applicationNumber, 'BTMTI26ROLL01'));
    expect(checkRow1.length).toBe(0);
  });

  it('enforces import permissions, rejects macro/non-Excel files, and provides template & error CSV', async () => {
    // Faculty without canImportExcel is blocked
    const noImportFac = await loginAs('karthik.cse@sastra.example.edu', 'SastraFaculty#2026');
    const blockedRes = await noImportFac.agent.get('/api/imports/history');
    expect(blockedRes.status).toBe(403);
    expect(blockedRes.body.error.code).toBe('FORBIDDEN_IMPORT_PERMISSION');

    const admin = await loginAs('admin.demo@sastra.example.edu', 'SastraAdmin#2026');
    const xlsmRes = await admin.agent
      .post('/api/imports/parse')
      .set('X-CSRF-Token', admin.csrfToken)
      .attach('file', Buffer.from('fake'), 'macros.xlsm');
    expect(xlsmRes.status).toBe(400);

    const templateRes = await admin.agent.get('/api/imports/template');
    expect(templateRes.status).toBe(200);
    expect(templateRes.headers['content-disposition']).toContain('SASTRA-Student-Import-Template.xlsx');

    const histRes = await admin.agent.get('/api/imports/history');
    expect(histRes.status).toBe(200);
    expect(histRes.body.items.length).toBeGreaterThanOrEqual(2);
  });

  it('supports paginated student search, filters, faculty scoping, and multi-semester history without zeroing missing values', async () => {
    const admin = await loginAs('admin.demo@sastra.example.edu', 'SastraAdmin#2026');

    // Page 1 of 20 across 66 students (63 imported + 3 seeded)
    const page1 = await admin.agent.get('/api/students?page=1&pageSize=20');
    expect(page1.status).toBe(200);
    expect(page1.body.items.length).toBe(20);
    expect(page1.body.total).toBeGreaterThanOrEqual(66);
    expect(page1.body.totalPages).toBeGreaterThanOrEqual(4);

    // Filter by Section I-C
    const secFilter = await admin.agent.get(
      `/api/students?sectionId=${secICId}&semesterId=${oddSemId}`,
    );
    expect(secFilter.status).toBe(200);
    expect(secFilter.body.total).toBe(63);

    // Multi-semester history for seeded student BTMTI2400101
    const stuSearch = await admin.agent.get('/api/students?q=BTMTI2400101');
    expect(stuSearch.status).toBe(200);
    const stuId = stuSearch.body.items[0].id as string;

    const profileRes = await admin.agent.get(`/api/students/${stuId}`);
    expect(profileRes.status).toBe(200);
    expect(profileRes.body.enrollments.length).toBe(2);

    const currentEnr = profileRes.body.enrollments.find(
      (e: { semesterCode: string }) => e.semesterCode === '2026-27-ODD',
    );
    const prevEnr = profileRes.body.enrollments.find(
      (e: { semesterCode: string }) => e.semesterCode === '2025-26-EVEN',
    );
    expect(prevEnr.subjects[0].marks).toBe('88.50');
    expect(prevEnr.subjects[0].grade).toBe('A+');
    // Missing values are strictly null (UI renders "No data"), never 0
    expect(currentEnr.subjects[0].marks).toBeNull();
    expect(currentEnr.subjects[0].grade).toBeNull();
    expect(currentEnr.subjects[0].attendancePercentage).toBeNull();

    // Faculty scoping: ECE faculty (meera.ece) cannot see CSE student BTMTI2400101
    const eceFac = await loginAs('meera.ece@sastra.example.edu', 'SastraFaculty#2026');
    const eceSearch = await eceFac.agent.get('/api/students?q=BTMTI2400101');
    expect(eceSearch.status).toBe(200);
    expect(eceSearch.body.total).toBe(0);

    const eceBlockedProfile = await eceFac.agent.get(`/api/students/${stuId}`);
    expect(eceBlockedProfile.status).toBe(403);
    expect(eceBlockedProfile.body.error.code).toBe('FORBIDDEN_STUDENT_SCOPE');
  });
});
