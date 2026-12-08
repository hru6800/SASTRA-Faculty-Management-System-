export type UserRole = 'ADMIN' | 'FACULTY';

export type TermType = 'ODD' | 'EVEN' | 'SUMMER';
export type SubjectType = 'THEORY' | 'LAB' | 'ELECTIVE' | 'PROJECT';
export type AssignmentRoleType = 'PRIMARY' | 'CO_FACULTY' | 'LAB_INSTRUCTOR';

export type ImportMode =
  | 'ADD_NEW_ONLY'
  | 'UPDATE_PERMITTED_FIELDS'
  | 'ADD_OR_UPDATE_ENROLLMENT';

export type TargetStudentField =
  | 'IGNORE'
  | 'APPLICATION_NUMBER'
  | 'STUDENT_NAME'
  | 'REGISTER_NUMBER'
  | 'DEPARTMENT'
  | 'PROGRAM'
  | 'BATCH'
  | 'SEMESTER'
  | 'SECTION'
  | 'COLLEGE_EMAIL'
  | 'PHONE'
  | 'SUBJECT_CODE'
  | 'MARKS'
  | 'GRADE';

export interface FacultyProfileSummary {
  id: string;
  facultyCode: string;
  fullName: string;
  designation: string | null;
  departmentId: string | null;
  departmentCode: string | null;
  departmentName: string | null;
  phone: string | null;
  canImportExcel: boolean;
}

export interface AuthUser {
  id: string;
  email: string;
  role: UserRole;
  isActive: boolean;
  mustResetPassword: boolean;
  lastLoginAt: string | null;
  facultyProfile: FacultyProfileSummary | null;
}

export interface ApiErrorPayload {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export interface DetectedColumnMapping {
  columnIndex: number;
  headerText: string;
  suggestedTarget: TargetStudentField;
  autoIgnoredReason: string | null;
}

export interface SheetParseResult {
  sheetName: string;
  headerRow: number;
  autoDetectedHeaderRow: number;
  detectedTotalStudents: number | null;
  totalSheetRows: number;
  skippedTitleRows: Array<{ rowNumber: number; cells: string[] }>;
  headers: string[];
  columns: DetectedColumnMapping[];
  previewRows: Array<{ rowNumber: number; cells: string[] }>;
}

export interface ImportRowIssue {
  rowNumber: number;
  applicationNumber: string | null;
  studentName: string | null;
  severity: 'ERROR' | 'WARNING';
  code: string;
  message: string;
}

export interface ImportPreviewRow {
  rowNumber: number;
  applicationNumber: string;
  studentName: string;
  registerNumber: string | null;
  action: 'NEW_STUDENT' | 'UPDATE_STUDENT' | 'ENROLLMENT_UPDATE' | 'DUPLICATE' | 'SKIPPED' | 'ERROR';
  notes: string[];
}

export interface ImportValidationResult {
  sheetName: string;
  headerRow: number;
  importMode: ImportMode;
  detectedTotalStudents: number | null;
  countMismatch: boolean;
  canConfirm: boolean;
  counts: {
    rowsRead: number;
    validRows: number;
    newStudents: number;
    existingUpdates: number;
    enrollmentUpdates: number;
    duplicatesInFile: number;
    duplicatesInDb: number;
    skipped: number;
    errors: number;
    trailingSpaceWarnings: number;
  };
  errors: ImportRowIssue[];
  warnings: ImportRowIssue[];
  preview: ImportPreviewRow[];
}
