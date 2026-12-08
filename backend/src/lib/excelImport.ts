import * as XLSX from 'xlsx';
import { and, eq, inArray } from 'drizzle-orm';
import type {
  DetectedColumnMapping,
  ImportMode,
  ImportPreviewRow,
  ImportRowIssue,
  ImportValidationResult,
  SheetParseResult,
  TargetStudentField,
} from '@sastra/shared';
import type { AppDatabase } from '../db/index.js';
import {
  academicYears,
  departments,
  excelImportErrors,
  excelImportJobs,
  programs,
  sections,
  semesters,
  studentEnrollments,
  studentSubjectEnrollments,
  students,
  subjectOfferings,
  subjects,
} from '../db/schema.js';
import { writeAuditLog } from './audit.js';

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

export interface ImportContextInput {
  departmentId?: string | null;
  programId?: string | null;
  academicYearId?: string | null;
  semesterId?: string | null;
  sectionId?: string | null;
  batchLabel?: string | null;
  subjectId?: string | null;
}

export function assertSafeExcelFile(
  filename: string,
  buffer: Buffer,
  mimetype?: string,
): void {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.xlsm') || lower.endsWith('.xlsb')) {
    throw new Error('Macro-enabled Excel files (.xlsm/.xlsb) are not permitted.');
  }
  if (!lower.endsWith('.xlsx') && !lower.endsWith('.xls')) {
    throw new Error('Only .xlsx and .xls Excel files are permitted.');
  }
  if (buffer.length === 0) {
    throw new Error('Uploaded file is empty.');
  }
  if (buffer.length > MAX_UPLOAD_BYTES) {
    throw new Error('Uploaded file exceeds the 5 MB size limit.');
  }

  // Magic-byte check: ZIP (.xlsx: PK\x03\x04) or OLE2 (.xls: D0 CF 11 E0)
  const isZip = buffer[0] === 0x50 && buffer[1] === 0x4b;
  const isOle =
    buffer[0] === 0xd0 &&
    buffer[1] === 0xcf &&
    buffer[2] === 0x11 &&
    buffer[3] === 0xe0;
  if (!isZip && !isOle) {
    throw new Error(
      `Invalid Excel file signature for "${filename}" (${mimetype || 'unknown'}).`,
    );
  }
}

export function readWorkbookSafely(buffer: Buffer): XLSX.WorkBook {
  const wb = XLSX.read(buffer, {
    type: 'buffer',
    cellDates: false,
    cellFormula: false,
    cellHTML: false,
    cellNF: true,
    bookVBA: false,
    WTF: false,
  });
  if ((wb as unknown as { vbaraw?: unknown }).vbaraw) {
    throw new Error('Workbooks containing VBA macros are blocked for security.');
  }
  if (!wb.SheetNames || wb.SheetNames.length === 0) {
    throw new Error('Workbook does not contain any worksheets.');
  }
  return wb;
}

function readCellText(cell: XLSX.CellObject | undefined): string {
  if (!cell || cell.t === 'z') return '';
  if (cell.t === 'e') return '';
  if (cell.t === 's' || cell.t === 'str') {
    return String(cell.v ?? '');
  }
  if (cell.t === 'n') {
    // Prefer formatted string `w` so leading-zero formats and dates like "10-Aug" stay intact
    if (typeof cell.w === 'string' && cell.w.length > 0) {
      return cell.w;
    }
    return String(cell.v ?? '');
  }
  if (cell.t === 'b') {
    return cell.v ? 'TRUE' : 'FALSE';
  }
  if (typeof cell.w === 'string') return cell.w;
  return cell.v != null ? String(cell.v) : '';
}

function extractSheetMatrix(sheet: XLSX.WorkSheet): string[][] {
  const ref = sheet['!ref'];
  if (!ref) return [];
  const range = XLSX.utils.decode_range(ref);
  const rows: string[][] = [];

  for (let r = range.s.r; r <= range.e.r; r++) {
    const rowCells: string[] = [];
    for (let c = range.s.c; c <= range.e.c; c++) {
      const addr = XLSX.utils.encode_cell({ r, c });
      const cell = sheet[addr] as XLSX.CellObject | undefined;
      rowCells.push(readCellText(cell));
    }
    rows.push(rowCells);
  }
  return rows;
}

export function isDateLikeHeader(rawHeader: string): boolean {
  const h = rawHeader.trim();
  if (!h) return false;
  // e.g. 10-Aug, 11-Aug, 12-Aug, 10-Aug-2026, 10/Aug/26
  if (
    /^\d{1,2}[-\/\s](jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)([-\/\s]\d{2,4})?$/i.test(
      h,
    )
  ) {
    return true;
  }
  // e.g. Aug-10, Aug 10, August 10
  if (
    /^(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec|january|february|march|april|june|july|august|september|october|november|december)[-\/\s]\d{1,2}([,\s]+\d{2,4})?$/i.test(
      h,
    )
  ) {
    return true;
  }
  // e.g. 10/08/2026, 2026-08-10, 10-08, 08/11
  if (/^\d{1,4}[-\/]\d{1,2}([-\/]\d{1,4})?$/.test(h)) {
    return true;
  }
  return false;
}

export function classifyColumnHeader(rawHeader: string): {
  suggestedTarget: TargetStudentField;
  autoIgnoredReason: string | null;
} {
  const normalized = rawHeader.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!normalized || /^__empty/i.test(normalized)) {
    return { suggestedTarget: 'IGNORE', autoIgnoredReason: 'Blank header column' };
  }

  if (
    normalized === 'no' ||
    normalized === 'no.' ||
    normalized === 's.no' ||
    normalized === 's.no.' ||
    normalized === 'sno' ||
    normalized === 'sl no' ||
    normalized === 'sl. no' ||
    normalized === 'sl. no.' ||
    normalized === 'sl.no' ||
    normalized === 'serial no' ||
    normalized === 'serial number' ||
    normalized === '#'
  ) {
    return { suggestedTarget: 'IGNORE', autoIgnoredReason: 'Serial number column (No.)' };
  }

  if (/^column\s*\d+$/i.test(normalized)) {
    return {
      suggestedTarget: 'IGNORE',
      autoIgnoredReason: 'Placeholder column (Column1/Column2)',
    };
  }

  if (isDateLikeHeader(rawHeader) || /attendance/i.test(normalized)) {
    return {
      suggestedTarget: 'IGNORE',
      autoIgnoredReason: 'Date / attendance column (attendance is never imported from Excel)',
    };
  }

  if (
    normalized === 'application no.' ||
    normalized === 'application no' ||
    normalized === 'application number' ||
    normalized === 'app no' ||
    normalized === 'app no.' ||
    normalized === 'app. no.' ||
    normalized === 'application id'
  ) {
    return { suggestedTarget: 'APPLICATION_NUMBER', autoIgnoredReason: null };
  }

  if (
    normalized === 'student name' ||
    normalized === 'name' ||
    normalized === 'full name' ||
    normalized === 'name of the student'
  ) {
    return { suggestedTarget: 'STUDENT_NAME', autoIgnoredReason: null };
  }

  if (
    normalized === 'register no.' ||
    normalized === 'register no' ||
    normalized === 'register number' ||
    normalized === 'reg no' ||
    normalized === 'reg no.' ||
    normalized === 'reg. no.' ||
    normalized === 'registration no' ||
    normalized === 'registration no.' ||
    normalized === 'registration number' ||
    normalized === 'student id'
  ) {
    return { suggestedTarget: 'REGISTER_NUMBER', autoIgnoredReason: null };
  }

  if (normalized === 'department' || normalized === 'dept' || normalized === 'dept code') {
    return { suggestedTarget: 'DEPARTMENT', autoIgnoredReason: null };
  }
  if (normalized === 'program' || normalized === 'programme' || normalized === 'course') {
    return { suggestedTarget: 'PROGRAM', autoIgnoredReason: null };
  }
  if (normalized === 'batch' || normalized === 'batch label') {
    return { suggestedTarget: 'BATCH', autoIgnoredReason: null };
  }
  if (normalized === 'semester' || normalized === 'sem') {
    return { suggestedTarget: 'SEMESTER', autoIgnoredReason: null };
  }
  if (normalized === 'section' || normalized === 'sec') {
    return { suggestedTarget: 'SECTION', autoIgnoredReason: null };
  }
  if (normalized === 'college email' || normalized === 'email' || normalized === 'e-mail') {
    return { suggestedTarget: 'COLLEGE_EMAIL', autoIgnoredReason: null };
  }
  if (normalized === 'phone' || normalized === 'mobile' || normalized === 'phone no') {
    return { suggestedTarget: 'PHONE', autoIgnoredReason: null };
  }
  if (normalized === 'subject code' || normalized === 'subject') {
    return { suggestedTarget: 'SUBJECT_CODE', autoIgnoredReason: null };
  }
  if (normalized === 'marks' || normalized === 'score') {
    return { suggestedTarget: 'MARKS', autoIgnoredReason: null };
  }
  if (normalized === 'grade') {
    return { suggestedTarget: 'GRADE', autoIgnoredReason: null };
  }

  return { suggestedTarget: 'IGNORE', autoIgnoredReason: null };
}

export function autoDetectHeaderRow(matrix: string[][]): number {
  const maxScan = Math.min(matrix.length, 25);
  let bestRow = 1;
  let bestScore = -1;

  for (let i = 0; i < maxScan; i++) {
    const row = matrix[i] ?? [];
    const joined = row.join(' ').trim();
    if (!joined) continue;
    if (/total\s*students?/i.test(joined)) continue;

    let score = 0;
    let hasRequiredCandidate = 0;

    for (const cell of row) {
      const { suggestedTarget } = classifyColumnHeader(cell);
      const lower = cell.trim().toLowerCase();
      if (suggestedTarget === 'APPLICATION_NUMBER' || suggestedTarget === 'STUDENT_NAME') {
        score += 4;
        hasRequiredCandidate++;
      } else if (suggestedTarget !== 'IGNORE') {
        score += 2;
      } else if (lower === 'no.' || lower === 'no' || lower === 's.no' || lower === 's.no.') {
        score += 1;
      }
    }

    if (hasRequiredCandidate >= 1 && score > bestScore) {
      bestScore = score;
      bestRow = i + 1;
    }
  }

  return bestRow;
}

export function extractTotalStudentsMetadata(
  matrix: string[][],
  headerRow: number,
): number | null {
  const limit = Math.min(matrix.length, Math.max(0, headerRow - 1));
  for (let i = 0; i < limit; i++) {
    const row = matrix[i] ?? [];
    const joined = row
      .map((c) => c.trim())
      .filter(Boolean)
      .join(' ');
    const match = joined.match(/total\s*students?\s*[:=\-]?\s*(\d+)/i);
    if (match?.[1]) {
      return Number(match[1]);
    }
  }
  return null;
}

export function parseWorksheetForWizard(
  buffer: Buffer,
  options?: { sheetName?: string; headerRow?: number },
): { sheetNames: string[]; parsed: SheetParseResult } {
  const wb = readWorkbookSafely(buffer);
  const sheetNames = wb.SheetNames;

  // Prefer explicit sheetName, else "Section C" if present, else first sheet
  const preferredSheet =
    options?.sheetName && sheetNames.includes(options.sheetName)
      ? options.sheetName
      : sheetNames.find((s) => s.trim().toLowerCase() === 'section c') ?? sheetNames[0]!;

  const sheet = wb.Sheets[preferredSheet];
  if (!sheet) {
    throw new Error(`Worksheet "${preferredSheet}" not found.`);
  }

  const matrix = extractSheetMatrix(sheet);
  const autoDetectedHeaderRow = autoDetectHeaderRow(matrix);
  const headerRow =
    options?.headerRow && options.headerRow >= 1
      ? Math.min(options.headerRow, Math.max(1, matrix.length))
      : autoDetectedHeaderRow;

  const detectedTotalStudents = extractTotalStudentsMetadata(matrix, headerRow);
  const headerCells = matrix[headerRow - 1] ?? [];

  // Trim trailing completely empty columns from headerCells
  let lastNonEmptyCol = headerCells.length - 1;
  while (lastNonEmptyCol >= 0 && !headerCells[lastNonEmptyCol]?.trim()) {
    lastNonEmptyCol--;
  }
  const effectiveCols = Math.max(0, lastNonEmptyCol + 1);
  const headers = headerCells.slice(0, effectiveCols);

  const columns: DetectedColumnMapping[] = headers.map((headerText, columnIndex) => {
    const classified = classifyColumnHeader(headerText);
    return {
      columnIndex,
      headerText: headerText.trim(),
      suggestedTarget: classified.suggestedTarget,
      autoIgnoredReason: classified.autoIgnoredReason,
    };
  });

  const skippedTitleRows = matrix.slice(0, headerRow - 1).map((cells, idx) => ({
    rowNumber: idx + 1,
    cells: cells.slice(0, Math.max(effectiveCols, cells.length)).map((c) => c.trim()),
  }));

  const previewRows: Array<{ rowNumber: number; cells: string[] }> = [];
  for (let i = headerRow; i < matrix.length && previewRows.length < 15; i++) {
    const row = (matrix[i] ?? []).slice(0, effectiveCols);
    if (row.every((c) => !c.trim())) continue;
    previewRows.push({
      rowNumber: i + 1,
      cells: row,
    });
  }

  return {
    sheetNames,
    parsed: {
      sheetName: preferredSheet,
      headerRow,
      autoDetectedHeaderRow,
      detectedTotalStudents,
      totalSheetRows: matrix.length,
      skippedTitleRows,
      headers,
      columns,
      previewRows,
    },
  };
}

interface ParsedMappedRow {
  rowNumber: number;
  rawApplicationNumber: string;
  applicationNumber: string;
  rawStudentName: string;
  studentName: string;
  rawRegisterNumber: string;
  registerNumber: string | null;
  departmentText: string;
  programText: string;
  batchText: string;
  semesterText: string;
  sectionText: string;
  collegeEmail: string | null;
  phone: string | null;
  subjectCode: string | null;
  marks: string | null;
  grade: string | null;
  rawObject: Record<string, string>;
}

interface ResolvedImportContext {
  departmentId: string;
  programId: string;
  academicYearId: string;
  semesterId: string;
  sectionId: string;
  batchLabel: string;
  subjectId: string | null;
}

export async function validateImportPlan(
  db: AppDatabase,
  buffer: Buffer,
  input: {
    sheetName: string;
    headerRow: number;
    importMode: ImportMode;
    columnMapping: Record<string, TargetStudentField>;
    context: ImportContextInput;
  },
): Promise<{
  validation: ImportValidationResult;
  resolvedContext: ResolvedImportContext | null;
  parsedRows: ParsedMappedRow[];
  detectedTotalStudents: number | null;
}> {
  const wb = readWorkbookSafely(buffer);
  const sheet = wb.Sheets[input.sheetName];
  if (!sheet) {
    throw new Error(`Worksheet "${input.sheetName}" not found.`);
  }

  const matrix = extractSheetMatrix(sheet);
  const headerCells = matrix[input.headerRow - 1] ?? [];
  const detectedTotalStudents = extractTotalStudentsMetadata(matrix, input.headerRow);

  const errors: ImportRowIssue[] = [];
  const warnings: ImportRowIssue[] = [];
  const preview: ImportPreviewRow[] = [];

  // Map columnIndex -> TargetStudentField
  const colToField = new Map<number, TargetStudentField>();
  const fieldToCol = new Map<TargetStudentField, number>();

  for (const [colKey, target] of Object.entries(input.columnMapping)) {
    const colIdx = Number(colKey);
    if (!Number.isInteger(colIdx) || colIdx < 0) continue;
    const headerName = headerCells[colIdx] ?? '';
    // Guard: never allow date or attendance columns to be mapped to data fields
    if (
      target !== 'IGNORE' &&
      (isDateLikeHeader(headerName) || /attendance/i.test(headerName))
    ) {
      errors.push({
        rowNumber: input.headerRow,
        applicationNumber: null,
        studentName: null,
        severity: 'ERROR',
        code: 'ATTENDANCE_COLUMN_BLOCKED',
        message: `Column "${headerName.trim()}" is a date/attendance column and cannot be imported. Attendance must never be imported from Excel.`,
      });
      continue;
    }
    colToField.set(colIdx, target);
    if (target !== 'IGNORE' && !fieldToCol.has(target)) {
      fieldToCol.set(target, colIdx);
    }
  }

  if (!fieldToCol.has('APPLICATION_NUMBER')) {
    errors.push({
      rowNumber: input.headerRow,
      applicationNumber: null,
      studentName: null,
      severity: 'ERROR',
      code: 'MISSING_REQUIRED_COLUMN',
      message: 'Required column "Application No." is not mapped.',
    });
  }
  if (!fieldToCol.has('STUDENT_NAME')) {
    errors.push({
      rowNumber: input.headerRow,
      applicationNumber: null,
      studentName: null,
      severity: 'ERROR',
      code: 'MISSING_REQUIRED_COLUMN',
      message: 'Required column "Student Name" is not mapped.',
    });
  }

  // Validate academic context (whole-file selection)
  let resolvedContext: ResolvedImportContext | null = null;
  if (
    input.context.departmentId &&
    input.context.programId &&
    input.context.academicYearId &&
    input.context.semesterId &&
    input.context.sectionId
  ) {
    const [dept] = await db
      .select()
      .from(departments)
      .where(eq(departments.id, input.context.departmentId))
      .limit(1);
    const [prog] = await db
      .select()
      .from(programs)
      .where(eq(programs.id, input.context.programId))
      .limit(1);
    const [ay] = await db
      .select()
      .from(academicYears)
      .where(eq(academicYears.id, input.context.academicYearId))
      .limit(1);
    const [sem] = await db
      .select()
      .from(semesters)
      .where(eq(semesters.id, input.context.semesterId))
      .limit(1);
    const [sec] = await db
      .select()
      .from(sections)
      .where(eq(sections.id, input.context.sectionId))
      .limit(1);

    if (!dept || !prog || !ay || !sem || !sec) {
      errors.push({
        rowNumber: input.headerRow,
        applicationNumber: null,
        studentName: null,
        severity: 'ERROR',
        code: 'INVALID_ACADEMIC_CONTEXT',
        message:
          'Selected Department, Program, Academic Year, Semester, or Section does not exist.',
      });
    } else if (prog.departmentId !== dept.id) {
      errors.push({
        rowNumber: input.headerRow,
        applicationNumber: null,
        studentName: null,
        severity: 'ERROR',
        code: 'INVALID_ACADEMIC_CONTEXT',
        message: 'Selected Program does not belong to the selected Department.',
      });
    } else if (sem.academicYearId !== ay.id) {
      errors.push({
        rowNumber: input.headerRow,
        applicationNumber: null,
        studentName: null,
        severity: 'ERROR',
        code: 'INVALID_ACADEMIC_CONTEXT',
        message: 'Selected Semester does not belong to the selected Academic Year.',
      });
    } else if (sec.programId !== prog.id || sec.semesterId !== sem.id) {
      errors.push({
        rowNumber: input.headerRow,
        applicationNumber: null,
        studentName: null,
        severity: 'ERROR',
        code: 'INVALID_ACADEMIC_CONTEXT',
        message: 'Selected Section does not match the selected Program and Semester.',
      });
    } else {
      resolvedContext = {
        departmentId: dept.id,
        programId: prog.id,
        academicYearId: ay.id,
        semesterId: sem.id,
        sectionId: sec.id,
        batchLabel: input.context.batchLabel?.trim() || sec.batchLabel,
        subjectId: input.context.subjectId ?? null,
      };
    }
  } else if (input.importMode !== 'UPDATE_PERMITTED_FIELDS') {
    errors.push({
      rowNumber: input.headerRow,
      applicationNumber: null,
      studentName: null,
      severity: 'ERROR',
      code: 'MISSING_ACADEMIC_CONTEXT',
      message:
        'Select Department, Program, Academic Year, Semester, and Section for this import.',
    });
  }

  // Extract non-empty rows below headerRow
  const parsedRows: ParsedMappedRow[] = [];
  for (let i = input.headerRow; i < matrix.length; i++) {
    const rowCells = matrix[i] ?? [];
    if (rowCells.every((c) => !c.trim())) continue;

    const getRaw = (field: TargetStudentField): string => {
      const idx = fieldToCol.get(field);
      return idx !== undefined ? (rowCells[idx] ?? '') : '';
    };

    const rawApp = getRaw('APPLICATION_NUMBER');
    const rawName = getRaw('STUDENT_NAME');
    const rawReg = getRaw('REGISTER_NUMBER');

    const rawObject: Record<string, string> = {};
    headerCells.forEach((h, idx) => {
      const key = h.trim() || `Col_${idx + 1}`;
      rawObject[key] = rowCells[idx] ?? '';
    });

    parsedRows.push({
      rowNumber: i + 1,
      rawApplicationNumber: rawApp,
      applicationNumber: rawApp.trim(),
      rawStudentName: rawName,
      studentName: rawName.trim().replace(/\s+/g, ' '),
      rawRegisterNumber: rawReg,
      registerNumber: rawReg.trim() ? rawReg.trim() : null,
      departmentText: getRaw('DEPARTMENT').trim(),
      programText: getRaw('PROGRAM').trim(),
      batchText: getRaw('BATCH').trim(),
      semesterText: getRaw('SEMESTER').trim(),
      sectionText: getRaw('SECTION').trim(),
      collegeEmail: getRaw('COLLEGE_EMAIL').trim() || null,
      phone: getRaw('PHONE').trim() || null,
      subjectCode: getRaw('SUBJECT_CODE').trim() || null,
      marks: getRaw('MARKS').trim() || null,
      grade: getRaw('GRADE').trim() || null,
      rawObject,
    });
  }

  // Check Total Students count mismatch against title/metadata line
  const countMismatch =
    detectedTotalStudents !== null && parsedRows.length !== detectedTotalStudents;
  if (countMismatch) {
    errors.push({
      rowNumber: input.headerRow,
      applicationNumber: null,
      studentName: null,
      severity: 'ERROR',
      code: 'COUNT_MISMATCH',
      message: `Total Students mismatch: sheet metadata specifies ${detectedTotalStudents} students, but ${parsedRows.length} student rows were found below row ${input.headerRow}.`,
    });
  }

  if (parsedRows.length === 0) {
    errors.push({
      rowNumber: input.headerRow,
      applicationNumber: null,
      studentName: null,
      severity: 'ERROR',
      code: 'NO_DATA_ROWS',
      message: 'No student data rows were found below the selected header row.',
    });
  }

  // Lookup existing DB records for duplicate/update detection
  const appNumbers = Array.from(
    new Set(parsedRows.map((r) => r.applicationNumber).filter(Boolean)),
  );
  const existingStudentsByApp = new Map<
    string,
    {
      id: string;
      applicationNumber: string;
      registerNumber: string | null;
      fullName: string;
    }
  >();

  if (appNumbers.length > 0) {
    const existingRows = await db
      .select({
        id: students.id,
        applicationNumber: students.applicationNumber,
        registerNumber: students.registerNumber,
        fullName: students.fullName,
      })
      .from(students)
      .where(inArray(students.applicationNumber, appNumbers));
    for (const st of existingRows) {
      existingStudentsByApp.set(st.applicationNumber, st);
    }
  }

  // Also check if any supplied Register No. already belongs to a different student
  const regNumbers = Array.from(
    new Set(parsedRows.map((r) => r.registerNumber).filter((x): x is string => Boolean(x))),
  );
  const existingStudentsByReg = new Map<string, string>();
  if (regNumbers.length > 0) {
    const regRows = await db
      .select({
        applicationNumber: students.applicationNumber,
        registerNumber: students.registerNumber,
      })
      .from(students)
      .where(inArray(students.registerNumber, regNumbers));
    for (const r of regRows) {
      if (r.registerNumber) {
        existingStudentsByReg.set(r.registerNumber, r.applicationNumber);
      }
    }
  }

  // Lookup optional per-row department / semester / section / subject if mapped
  const [allDepts, allSemesters, allSections, allSubjects] = await Promise.all([
    fieldToCol.has('DEPARTMENT') ? db.select().from(departments) : Promise.resolve([]),
    fieldToCol.has('SEMESTER') ? db.select().from(semesters) : Promise.resolve([]),
    fieldToCol.has('SECTION') ? db.select().from(sections) : Promise.resolve([]),
    fieldToCol.has('SUBJECT_CODE') ? db.select().from(subjects) : Promise.resolve([]),
  ]);

  const seenAppInFile = new Map<string, number>();
  const seenRegInFile = new Map<string, number>();

  let validRows = 0;
  let newStudents = 0;
  let existingUpdates = 0;
  let enrollmentUpdates = 0;
  let duplicatesInFile = 0;
  let duplicatesInDb = 0;
  let skipped = 0;
  let trailingSpaceWarnings = 0;

  for (const row of parsedRows) {
    const notes: string[] = [];
    let rowHasError = false;

    // Detect trailing/leading spaces
    if (
      row.rawApplicationNumber !== row.rawApplicationNumber.trim() &&
      row.applicationNumber
    ) {
      trailingSpaceWarnings++;
      warnings.push({
        rowNumber: row.rowNumber,
        applicationNumber: row.applicationNumber,
        studentName: row.studentName || null,
        severity: 'WARNING',
        code: 'TRAILING_SPACES',
        message: `Row ${row.rowNumber}: Leading/trailing spaces in Application No. ("${row.rawApplicationNumber}") will be trimmed.`,
      });
      notes.push('Trimmed spaces in Application No.');
    }
    if (row.rawStudentName !== row.rawStudentName.trim() && row.studentName) {
      trailingSpaceWarnings++;
      warnings.push({
        rowNumber: row.rowNumber,
        applicationNumber: row.applicationNumber || null,
        studentName: row.studentName,
        severity: 'WARNING',
        code: 'TRAILING_SPACES',
        message: `Row ${row.rowNumber}: Leading/trailing spaces in Student Name ("${row.rawStudentName}") will be trimmed.`,
      });
      notes.push('Trimmed spaces in Student Name');
    }
    if (row.rawRegisterNumber !== row.rawRegisterNumber.trim() && row.registerNumber) {
      trailingSpaceWarnings++;
      warnings.push({
        rowNumber: row.rowNumber,
        applicationNumber: row.applicationNumber || null,
        studentName: row.studentName || null,
        severity: 'WARNING',
        code: 'TRAILING_SPACES',
        message: `Row ${row.rowNumber}: Leading/trailing spaces in Register No. will be trimmed.`,
      });
    }

    if (!row.applicationNumber) {
      rowHasError = true;
      errors.push({
        rowNumber: row.rowNumber,
        applicationNumber: null,
        studentName: row.studentName || null,
        severity: 'ERROR',
        code: 'BLANK_APPLICATION_NUMBER',
        message: `Row ${row.rowNumber}: Application No. is blank.`,
      });
    }

    if (!row.studentName) {
      rowHasError = true;
      errors.push({
        rowNumber: row.rowNumber,
        applicationNumber: row.applicationNumber || null,
        studentName: null,
        severity: 'ERROR',
        code: 'BLANK_STUDENT_NAME',
        message: `Row ${row.rowNumber}: Student Name is blank.`,
      });
    }

    // In-file duplicate check
    if (row.applicationNumber) {
      const prevRow = seenAppInFile.get(row.applicationNumber);
      if (prevRow !== undefined) {
        rowHasError = true;
        duplicatesInFile++;
        errors.push({
          rowNumber: row.rowNumber,
          applicationNumber: row.applicationNumber,
          studentName: row.studentName || null,
          severity: 'ERROR',
          code: 'DUPLICATE_IN_FILE',
          message: `Row ${row.rowNumber}: Duplicate Application No. "${row.applicationNumber}" (first appeared at row ${prevRow}).`,
        });
      } else {
        seenAppInFile.set(row.applicationNumber, row.rowNumber);
      }
    }

    if (row.registerNumber) {
      const prevRegRow = seenRegInFile.get(row.registerNumber);
      if (prevRegRow !== undefined) {
        rowHasError = true;
        errors.push({
          rowNumber: row.rowNumber,
          applicationNumber: row.applicationNumber || null,
          studentName: row.studentName || null,
          severity: 'ERROR',
          code: 'DUPLICATE_REGISTER_IN_FILE',
          message: `Row ${row.rowNumber}: Duplicate Register No. "${row.registerNumber}" (first appeared at row ${prevRegRow}).`,
        });
      } else {
        seenRegInFile.set(row.registerNumber, row.rowNumber);
      }

      const ownerApp = existingStudentsByReg.get(row.registerNumber);
      if (ownerApp && ownerApp !== row.applicationNumber) {
        rowHasError = true;
        errors.push({
          rowNumber: row.rowNumber,
          applicationNumber: row.applicationNumber || null,
          studentName: row.studentName || null,
          severity: 'ERROR',
          code: 'REGISTER_NUMBER_CONFLICT',
          message: `Row ${row.rowNumber}: Register No. "${row.registerNumber}" is already assigned to another student (${ownerApp}).`,
        });
      }
    }

    // Validate optional mapped columns against configured DB data
    if (row.departmentText) {
      const found = allDepts.find(
        (d) =>
          d.code.toLowerCase() === row.departmentText.toLowerCase() ||
          d.name.toLowerCase() === row.departmentText.toLowerCase(),
      );
      if (!found) {
        rowHasError = true;
        errors.push({
          rowNumber: row.rowNumber,
          applicationNumber: row.applicationNumber || null,
          studentName: row.studentName || null,
          severity: 'ERROR',
          code: 'INVALID_DEPARTMENT',
          message: `Row ${row.rowNumber}: Unrecognized department "${row.departmentText}".`,
        });
      }
    }

    if (row.semesterText) {
      const found = allSemesters.find(
        (s) =>
          s.code.toLowerCase() === row.semesterText.toLowerCase() ||
          s.name.toLowerCase() === row.semesterText.toLowerCase(),
      );
      if (!found) {
        rowHasError = true;
        errors.push({
          rowNumber: row.rowNumber,
          applicationNumber: row.applicationNumber || null,
          studentName: row.studentName || null,
          severity: 'ERROR',
          code: 'INVALID_SEMESTER',
          message: `Row ${row.rowNumber}: Unrecognized semester "${row.semesterText}".`,
        });
      }
    }

    if (row.sectionText) {
      const found = allSections.find(
        (s) => s.name.toLowerCase() === row.sectionText.toLowerCase(),
      );
      if (!found) {
        rowHasError = true;
        errors.push({
          rowNumber: row.rowNumber,
          applicationNumber: row.applicationNumber || null,
          studentName: row.studentName || null,
          severity: 'ERROR',
          code: 'INVALID_SECTION',
          message: `Row ${row.rowNumber}: Unrecognized section "${row.sectionText}".`,
        });
      }
    }

    if (row.subjectCode) {
      const found = allSubjects.find(
        (s) => s.code.toLowerCase() === row.subjectCode!.toLowerCase(),
      );
      if (!found) {
        rowHasError = true;
        errors.push({
          rowNumber: row.rowNumber,
          applicationNumber: row.applicationNumber || null,
          studentName: row.studentName || null,
          severity: 'ERROR',
          code: 'INVALID_SUBJECT',
          message: `Row ${row.rowNumber}: Unrecognized subject code "${row.subjectCode}".`,
        });
      }
    }

    if (row.marks !== null) {
      const num = Number(row.marks);
      if (Number.isNaN(num) || num < 0 || num > 1000) {
        rowHasError = true;
        errors.push({
          rowNumber: row.rowNumber,
          applicationNumber: row.applicationNumber || null,
          studentName: row.studentName || null,
          severity: 'ERROR',
          code: 'INVALID_MARKS',
          message: `Row ${row.rowNumber}: Marks "${row.marks}" must be numeric and within valid bounds.`,
        });
      }
    }

    if (rowHasError) {
      preview.push({
        rowNumber: row.rowNumber,
        applicationNumber: row.applicationNumber,
        studentName: row.studentName,
        registerNumber: row.registerNumber,
        action: 'ERROR',
        notes,
      });
      continue;
    }

    validRows++;
    const existing = existingStudentsByApp.get(row.applicationNumber);

    if (input.importMode === 'ADD_NEW_ONLY') {
      if (existing) {
        duplicatesInDb++;
        skipped++;
        warnings.push({
          rowNumber: row.rowNumber,
          applicationNumber: row.applicationNumber,
          studentName: row.studentName,
          severity: 'WARNING',
          code: 'DUPLICATE_IN_DB',
          message: `Row ${row.rowNumber}: Application No. "${row.applicationNumber}" already exists in database — skipped (not overwritten).`,
        });
        preview.push({
          rowNumber: row.rowNumber,
          applicationNumber: row.applicationNumber,
          studentName: row.studentName,
          registerNumber: row.registerNumber,
          action: 'DUPLICATE',
          notes: [...notes, 'Already in DB — skipped'],
        });
      } else {
        newStudents++;
        preview.push({
          rowNumber: row.rowNumber,
          applicationNumber: row.applicationNumber,
          studentName: row.studentName,
          registerNumber: row.registerNumber,
          action: 'NEW_STUDENT',
          notes,
        });
      }
    } else if (input.importMode === 'UPDATE_PERMITTED_FIELDS') {
      if (existing) {
        existingUpdates++;
        preview.push({
          rowNumber: row.rowNumber,
          applicationNumber: row.applicationNumber,
          studentName: row.studentName,
          registerNumber: row.registerNumber,
          action: 'UPDATE_STUDENT',
          notes: [...notes, 'Updates permitted profile fields by Application No.'],
        });
      } else {
        skipped++;
        preview.push({
          rowNumber: row.rowNumber,
          applicationNumber: row.applicationNumber,
          studentName: row.studentName,
          registerNumber: row.registerNumber,
          action: 'SKIPPED',
          notes: [...notes, 'Not in DB — skipped in Update-Only mode'],
        });
      }
    } else {
      // ADD_OR_UPDATE_ENROLLMENT
      if (existing) {
        duplicatesInDb++;
        enrollmentUpdates++;
        if (row.registerNumber && !existing.registerNumber) {
          notes.push(`Adds Register No. ${row.registerNumber}`);
        } else {
          notes.push('Matched existing student by Application No.; updates semester enrollment');
        }
        preview.push({
          rowNumber: row.rowNumber,
          applicationNumber: row.applicationNumber,
          studentName: row.studentName,
          registerNumber: row.registerNumber ?? existing.registerNumber,
          action: 'ENROLLMENT_UPDATE',
          notes,
        });
      } else {
        newStudents++;
        preview.push({
          rowNumber: row.rowNumber,
          applicationNumber: row.applicationNumber,
          studentName: row.studentName,
          registerNumber: row.registerNumber,
          action: 'NEW_STUDENT',
          notes,
        });
      }
    }
  }

  const canConfirm = errors.length === 0 && parsedRows.length > 0 && !countMismatch;

  return {
    validation: {
      sheetName: input.sheetName,
      headerRow: input.headerRow,
      importMode: input.importMode,
      detectedTotalStudents,
      countMismatch,
      canConfirm,
      counts: {
        rowsRead: parsedRows.length,
        validRows,
        newStudents,
        existingUpdates,
        enrollmentUpdates,
        duplicatesInFile,
        duplicatesInDb,
        skipped,
        errors: errors.length,
        trailingSpaceWarnings,
      },
      errors,
      warnings,
      preview,
    },
    resolvedContext,
    parsedRows,
    detectedTotalStudents,
  };
}

export async function executeImportTransaction(
  db: AppDatabase,
  params: {
    actorUserId: string;
    actorEmail: string;
    ipAddress: string | null;
    filename: string;
    buffer: Buffer;
    sheetName: string;
    headerRow: number;
    importMode: ImportMode;
    columnMapping: Record<string, TargetStudentField>;
    context: ImportContextInput;
    simulateCrashAfterFirstRow?: boolean;
  },
): Promise<{
  jobId: string;
  status: 'COMPLETED' | 'FAILED' | 'ROLLED_BACK';
  validation: ImportValidationResult;
  importedCount: number;
  updatedCount: number;
  skippedCount: number;
}> {
  const plan = await validateImportPlan(db, params.buffer, {
    sheetName: params.sheetName,
    headerRow: params.headerRow,
    importMode: params.importMode,
    columnMapping: params.columnMapping,
    context: params.context,
  });

  // Record a FAILED job if pre-commit validation failed
  if (!plan.validation.canConfirm) {
    const [failedJob] = await db
      .insert(excelImportJobs)
      .values({
        uploadedBy: params.actorUserId,
        filename: params.filename,
        sheetName: params.sheetName,
        headerRow: params.headerRow,
        importMode: params.importMode,
        departmentId: params.context.departmentId ?? null,
        programId: params.context.programId ?? null,
        academicYearId: params.context.academicYearId ?? null,
        semesterId: params.context.semesterId ?? null,
        sectionId: params.context.sectionId ?? null,
        expectedTotalCount: plan.detectedTotalStudents,
        rowsRead: plan.validation.counts.rowsRead,
        validRows: plan.validation.counts.validRows,
        importedCount: 0,
        updatedCount: 0,
        skippedCount: plan.validation.counts.skipped,
        duplicateCount:
          plan.validation.counts.duplicatesInFile +
          plan.validation.counts.duplicatesInDb,
        failedCount: plan.validation.counts.errors,
        status: 'FAILED',
        columnMapping: params.columnMapping,
      })
      .returning();

    const issues = [...plan.validation.errors, ...plan.validation.warnings];
    if (failedJob && issues.length > 0) {
      await db.insert(excelImportErrors).values(
        issues.slice(0, 500).map((issue) => ({
          jobId: failedJob.id,
          rowNumber: issue.rowNumber,
          applicationNumber: issue.applicationNumber,
          studentName: issue.studentName,
          severity: issue.severity,
          errorCode: issue.code,
          errorMessage: issue.message,
        })),
      );
    }

    return {
      jobId: failedJob!.id,
      status: 'FAILED',
      validation: plan.validation,
      importedCount: 0,
      updatedCount: 0,
      skippedCount: plan.validation.counts.skipped,
    };
  }

  let importedCount = 0;
  let updatedCount = 0;
  let skippedCount = 0;

  try {
    await db.transaction(async (tx) => {
      // Optional target subject offering if context.subjectId was provided
      let targetOfferingId: string | null = null;
      if (plan.resolvedContext?.subjectId && plan.resolvedContext) {
        const [off] = await tx
          .select({ id: subjectOfferings.id })
          .from(subjectOfferings)
          .where(
            and(
              eq(subjectOfferings.subjectId, plan.resolvedContext.subjectId),
              eq(subjectOfferings.semesterId, plan.resolvedContext.semesterId),
              eq(subjectOfferings.sectionId, plan.resolvedContext.sectionId),
            ),
          )
          .limit(1);
        targetOfferingId = off?.id ?? null;
      }

      for (let idx = 0; idx < plan.parsedRows.length; idx++) {
        const row = plan.parsedRows[idx]!;

        if (params.simulateCrashAfterFirstRow && idx === 1) {
          throw new Error('Simulated mid-import failure to verify transaction rollback');
        }

        const [existing] = await tx
          .select()
          .from(students)
          .where(eq(students.applicationNumber, row.applicationNumber))
          .limit(1);

        if (params.importMode === 'ADD_NEW_ONLY') {
          if (existing) {
            skippedCount++;
            continue;
          }
          const ctx = plan.resolvedContext!;
          const [createdStudent] = await tx
            .insert(students)
            .values({
              applicationNumber: row.applicationNumber,
              registerNumber: row.registerNumber,
              fullName: row.studentName,
              departmentId: ctx.departmentId,
              programId: ctx.programId,
              batchLabel: row.batchText || ctx.batchLabel,
              collegeEmail: row.collegeEmail,
              phone: row.phone,
              status: 'ACTIVE',
            })
            .returning();

          const [createdEnrollment] = await tx
            .insert(studentEnrollments)
            .values({
              studentId: createdStudent!.id,
              academicYearId: ctx.academicYearId,
              semesterId: ctx.semesterId,
              programId: ctx.programId,
              sectionId: ctx.sectionId,
              batchLabel: row.batchText || ctx.batchLabel,
              status: 'ENROLLED',
            })
            .returning();

          if (targetOfferingId && createdEnrollment) {
            await tx
              .insert(studentSubjectEnrollments)
              .values({
                studentId: createdStudent!.id,
                studentEnrollmentId: createdEnrollment.id,
                subjectOfferingId: targetOfferingId,
                marks: row.marks ?? null,
                grade: row.grade ?? null,
              })
              .onConflictDoNothing();
          }
          importedCount++;
        } else if (params.importMode === 'UPDATE_PERMITTED_FIELDS') {
          if (!existing) {
            skippedCount++;
            continue;
          }
          await tx
            .update(students)
            .set({
              fullName: row.studentName || existing.fullName,
              registerNumber: row.registerNumber ?? existing.registerNumber,
              collegeEmail: row.collegeEmail ?? existing.collegeEmail,
              phone: row.phone ?? existing.phone,
              updatedAt: new Date(),
            })
            .where(eq(students.id, existing.id));
          updatedCount++;
        } else {
          // ADD_OR_UPDATE_ENROLLMENT
          const ctx = plan.resolvedContext!;
          let studentId = existing?.id;

          if (!existing) {
            const [createdStudent] = await tx
              .insert(students)
              .values({
                applicationNumber: row.applicationNumber,
                registerNumber: row.registerNumber,
                fullName: row.studentName,
                departmentId: ctx.departmentId,
                programId: ctx.programId,
                batchLabel: row.batchText || ctx.batchLabel,
                collegeEmail: row.collegeEmail,
                phone: row.phone,
                status: 'ACTIVE',
              })
              .returning();
            studentId = createdStudent!.id;
            importedCount++;
          } else {
            await tx
              .update(students)
              .set({
                registerNumber: row.registerNumber ?? existing.registerNumber,
                fullName: row.studentName || existing.fullName,
                collegeEmail: row.collegeEmail ?? existing.collegeEmail,
                phone: row.phone ?? existing.phone,
                updatedAt: new Date(),
              })
              .where(eq(students.id, existing.id));
            updatedCount++;
          }

          const [existingEnr] = await tx
            .select()
            .from(studentEnrollments)
            .where(
              and(
                eq(studentEnrollments.studentId, studentId!),
                eq(studentEnrollments.semesterId, ctx.semesterId),
                eq(studentEnrollments.sectionId, ctx.sectionId),
              ),
            )
            .limit(1);

          let enrollmentId = existingEnr?.id;
          if (!existingEnr) {
            const [newEnr] = await tx
              .insert(studentEnrollments)
              .values({
                studentId: studentId!,
                academicYearId: ctx.academicYearId,
                semesterId: ctx.semesterId,
                programId: ctx.programId,
                sectionId: ctx.sectionId,
                batchLabel: row.batchText || ctx.batchLabel,
                status: 'ENROLLED',
              })
              .returning();
            enrollmentId = newEnr!.id;
          }

          if (targetOfferingId && enrollmentId) {
            await tx
              .insert(studentSubjectEnrollments)
              .values({
                studentId: studentId!,
                studentEnrollmentId: enrollmentId,
                subjectOfferingId: targetOfferingId,
                marks: row.marks ?? null,
                grade: row.grade ?? null,
              })
              .onConflictDoNothing();
          }
        }
      }
    });
  } catch (err) {
    // Transaction rolled back cleanly; record ROLLED_BACK job outside rolled-back transaction
    const message = err instanceof Error ? err.message : 'Transaction rolled back';
    const [rolledJob] = await db
      .insert(excelImportJobs)
      .values({
        uploadedBy: params.actorUserId,
        filename: params.filename,
        sheetName: params.sheetName,
        headerRow: params.headerRow,
        importMode: params.importMode,
        departmentId: params.context.departmentId ?? null,
        programId: params.context.programId ?? null,
        academicYearId: params.context.academicYearId ?? null,
        semesterId: params.context.semesterId ?? null,
        sectionId: params.context.sectionId ?? null,
        expectedTotalCount: plan.detectedTotalStudents,
        rowsRead: plan.validation.counts.rowsRead,
        validRows: plan.validation.counts.validRows,
        importedCount: 0,
        updatedCount: 0,
        skippedCount: 0,
        duplicateCount: plan.validation.counts.duplicatesInDb,
        failedCount: plan.validation.counts.rowsRead,
        status: 'ROLLED_BACK',
        columnMapping: params.columnMapping,
      })
      .returning();

    if (rolledJob) {
      await db.insert(excelImportErrors).values({
        jobId: rolledJob.id,
        rowNumber: params.headerRow,
        severity: 'ERROR',
        errorCode: 'TRANSACTION_ROLLED_BACK',
        errorMessage: message,
      });
    }

    await writeAuditLog(db, {
      actorUserId: params.actorUserId,
      actorEmail: params.actorEmail,
      action: 'EXCEL_IMPORT_ROLLED_BACK',
      entityType: 'excel_import_job',
      entityId: rolledJob?.id ?? null,
      reason: message,
      ipAddress: params.ipAddress,
    });

    return {
      jobId: rolledJob!.id,
      status: 'ROLLED_BACK',
      validation: plan.validation,
      importedCount: 0,
      updatedCount: 0,
      skippedCount: 0,
    };
  }

  // Persist COMPLETED job + any warnings
  const [completedJob] = await db
    .insert(excelImportJobs)
    .values({
      uploadedBy: params.actorUserId,
      filename: params.filename,
      sheetName: params.sheetName,
      headerRow: params.headerRow,
      importMode: params.importMode,
      departmentId: params.context.departmentId ?? null,
      programId: params.context.programId ?? null,
      academicYearId: params.context.academicYearId ?? null,
      semesterId: params.context.semesterId ?? null,
      sectionId: params.context.sectionId ?? null,
      expectedTotalCount: plan.detectedTotalStudents,
      rowsRead: plan.validation.counts.rowsRead,
      validRows: plan.validation.counts.validRows,
      importedCount,
      updatedCount,
      skippedCount,
      duplicateCount: plan.validation.counts.duplicatesInDb,
      failedCount: 0,
      status: 'COMPLETED',
      columnMapping: params.columnMapping,
    })
    .returning();

  if (completedJob && plan.validation.warnings.length > 0) {
    await db.insert(excelImportErrors).values(
      plan.validation.warnings.slice(0, 500).map((w) => ({
        jobId: completedJob.id,
        rowNumber: w.rowNumber,
        applicationNumber: w.applicationNumber,
        studentName: w.studentName,
        severity: w.severity,
        errorCode: w.code,
        errorMessage: w.message,
      })),
    );
  }

  await writeAuditLog(db, {
    actorUserId: params.actorUserId,
    actorEmail: params.actorEmail,
    action: 'EXCEL_IMPORT_COMPLETED',
    entityType: 'excel_import_job',
    entityId: completedJob!.id,
    newValues: {
      filename: params.filename,
      sheetName: params.sheetName,
      importMode: params.importMode,
      importedCount,
      updatedCount,
      skippedCount,
    },
    ipAddress: params.ipAddress,
  });

  return {
    jobId: completedJob!.id,
    status: 'COMPLETED',
    validation: plan.validation,
    importedCount,
    updatedCount,
    skippedCount,
  };
}

export function buildBlankTemplateWorkbook(): Buffer {
  const wb = XLSX.utils.book_new();
  const sheetData = [
    ['SASTRA Deemed University — Student Roster Import Template'],
    ['Total Students: 1'],
    ['Note: Application No. and Student Name are required. Register No. is optional and can be updated later.'],
    [
      'No.',
      'Application No.',
      'Student Name',
      'Register No.',
      'College Email',
      'Phone',
    ],
    [
      1,
      'BTMTI2699001',
      'Ananya Demo (Synthetic)',
      '',
      'demo.student@sastra.example.edu',
      '',
    ],
  ];

  const ws = XLSX.utils.aoa_to_sheet(sheetData);
  XLSX.utils.book_append_sheet(wb, ws, 'Student Roster');

  const instructions = XLSX.utils.aoa_to_sheet([
    ['Column', 'Required?', 'Notes'],
    ['No.', 'Ignored', 'Serial number; automatically ignored during import'],
    ['Application No.', 'REQUIRED', 'Unique student identifier; preserved as exact text (e.g. BTMTI2619671 or 0012345)'],
    ['Student Name', 'REQUIRED', 'Full name of the student'],
    ['Register No.', 'Optional', 'Can be left blank now and added in a future import matched by Application No.'],
    ['College Email', 'Optional', 'Institutional student email'],
    ['Phone', 'Optional', 'Contact number if approved by policy'],
  ]);
  XLSX.utils.book_append_sheet(wb, instructions, 'Instructions');

  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

export function buildErrorCsv(issues: ImportRowIssue[]): string {
  const escape = (val: string | number | null | undefined) => {
    const str = val == null ? '' : String(val);
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const header = ['Row Number', 'Severity', 'Code', 'Application No.', 'Student Name', 'Message'];
  const lines = [
    header.join(','),
    ...issues.map((i) =>
      [
        escape(i.rowNumber),
        escape(i.severity),
        escape(i.code),
        escape(i.applicationNumber),
        escape(i.studentName),
        escape(i.message),
      ].join(','),
    ),
  ];
  return lines.join('\r\n');
}
