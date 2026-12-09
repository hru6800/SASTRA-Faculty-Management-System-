import { sql } from 'drizzle-orm';
import {
  boolean,
  date,
  integer,
  jsonb,
  numeric,
  primaryKey,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  supabaseAuthId: uuid('supabase_auth_id').unique(),
  email: varchar('email', { length: 255 }).notNull().unique(),
  passwordHash: text('password_hash'),
  role: varchar('role', { length: 20 }).notNull().$type<'ADMIN' | 'FACULTY'>(),
  isActive: boolean('is_active').notNull().default(true),
  mustResetPassword: boolean('must_reset_password').notNull().default(false),
  lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const userSessions = pgTable('user_sessions', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  tokenHash: varchar('token_hash', { length: 128 }).notNull().unique(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  ipAddress: varchar('ip_address', { length: 64 }),
  userAgent: text('user_agent'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const departments = pgTable('departments', {
  id: uuid('id').defaultRandom().primaryKey(),
  code: varchar('code', { length: 20 }).notNull().unique(),
  name: varchar('name', { length: 255 }).notNull(),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const facultyProfiles = pgTable('faculty_profiles', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: 'cascade' }),
  facultyCode: varchar('faculty_code', { length: 50 }).notNull().unique(),
  fullName: varchar('full_name', { length: 255 }).notNull(),
  designation: varchar('designation', { length: 100 }),
  departmentId: uuid('department_id').references(() => departments.id, {
    onDelete: 'set null',
  }),
  phone: varchar('phone', { length: 30 }),
  canImportExcel: boolean('can_import_excel').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const programs = pgTable('programs', {
  id: uuid('id').defaultRandom().primaryKey(),
  departmentId: uuid('department_id')
    .notNull()
    .references(() => departments.id, { onDelete: 'restrict' }),
  code: varchar('code', { length: 30 }).notNull().unique(),
  name: varchar('name', { length: 255 }).notNull(),
  degreeType: varchar('degree_type', { length: 50 }).notNull().default('UG'),
  durationYears: integer('duration_years').notNull().default(4),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const academicYears = pgTable('academic_years', {
  id: uuid('id').defaultRandom().primaryKey(),
  label: varchar('label', { length: 30 }).notNull().unique(),
  startDate: date('start_date').notNull(),
  endDate: date('end_date').notNull(),
  isCurrent: boolean('is_current').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const semesters = pgTable('semesters', {
  id: uuid('id').defaultRandom().primaryKey(),
  academicYearId: uuid('academic_year_id')
    .notNull()
    .references(() => academicYears.id, { onDelete: 'restrict' }),
  code: varchar('code', { length: 40 }).notNull().unique(),
  name: varchar('name', { length: 120 }).notNull(),
  semesterNumber: integer('semester_number').notNull(),
  termType: varchar('term_type', { length: 20 }).notNull().$type<'ODD' | 'EVEN' | 'SUMMER'>(),
  startDate: date('start_date').notNull(),
  endDate: date('end_date').notNull(),
  isCurrent: boolean('is_current').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const sections = pgTable(
  'sections',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    programId: uuid('program_id')
      .notNull()
      .references(() => programs.id, { onDelete: 'restrict' }),
    semesterId: uuid('semester_id')
      .notNull()
      .references(() => semesters.id, { onDelete: 'restrict' }),
    batchLabel: varchar('batch_label', { length: 30 }).notNull(),
    name: varchar('name', { length: 30 }).notNull(),
    defaultRoom: varchar('default_room', { length: 50 }),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('sections_program_semester_batch_name_uniq').on(
      table.programId,
      table.semesterId,
      table.batchLabel,
      table.name,
    ),
  ],
);

export const students = pgTable('students', {
  id: uuid('id').defaultRandom().primaryKey(),
  applicationNumber: varchar('application_number', { length: 50 }).notNull().unique(),
  registerNumber: varchar('register_number', { length: 50 }).unique(),
  fullName: varchar('full_name', { length: 255 }).notNull(),
  departmentId: uuid('department_id')
    .notNull()
    .references(() => departments.id, { onDelete: 'restrict' }),
  programId: uuid('program_id')
    .notNull()
    .references(() => programs.id, { onDelete: 'restrict' }),
  batchLabel: varchar('batch_label', { length: 30 }).notNull(),
  collegeEmail: varchar('college_email', { length: 255 }),
  phone: varchar('phone', { length: 30 }),
  status: varchar('status', { length: 30 }).notNull().default('ACTIVE'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const studentEnrollments = pgTable(
  'student_enrollments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    studentId: uuid('student_id')
      .notNull()
      .references(() => students.id, { onDelete: 'restrict' }),
    academicYearId: uuid('academic_year_id')
      .notNull()
      .references(() => academicYears.id, { onDelete: 'restrict' }),
    semesterId: uuid('semester_id')
      .notNull()
      .references(() => semesters.id, { onDelete: 'restrict' }),
    programId: uuid('program_id')
      .notNull()
      .references(() => programs.id, { onDelete: 'restrict' }),
    sectionId: uuid('section_id')
      .notNull()
      .references(() => sections.id, { onDelete: 'restrict' }),
    batchLabel: varchar('batch_label', { length: 30 }).notNull(),
    status: varchar('status', { length: 30 }).notNull().default('ENROLLED'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('student_enrollments_student_sem_sec_uniq').on(
      table.studentId,
      table.semesterId,
      table.sectionId,
    ),
  ],
);

export const subjects = pgTable('subjects', {
  id: uuid('id').defaultRandom().primaryKey(),
  departmentId: uuid('department_id')
    .notNull()
    .references(() => departments.id, { onDelete: 'restrict' }),
  code: varchar('code', { length: 30 }).notNull().unique(),
  name: varchar('name', { length: 255 }).notNull(),
  credits: numeric('credits', { precision: 4, scale: 1 }),
  subjectType: varchar('subject_type', { length: 30 }).notNull().default('THEORY'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const subjectOfferings = pgTable(
  'subject_offerings',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    subjectId: uuid('subject_id')
      .notNull()
      .references(() => subjects.id, { onDelete: 'restrict' }),
    academicYearId: uuid('academic_year_id')
      .notNull()
      .references(() => academicYears.id, { onDelete: 'restrict' }),
    semesterId: uuid('semester_id')
      .notNull()
      .references(() => semesters.id, { onDelete: 'restrict' }),
    sectionId: uuid('section_id')
      .notNull()
      .references(() => sections.id, { onDelete: 'restrict' }),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('subject_offerings_sub_sem_sec_uniq').on(
      table.subjectId,
      table.semesterId,
      table.sectionId,
    ),
  ],
);

export const facultyAssignments = pgTable(
  'faculty_assignments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    facultyId: uuid('faculty_id')
      .notNull()
      .references(() => facultyProfiles.id, { onDelete: 'restrict' }),
    subjectOfferingId: uuid('subject_offering_id')
      .notNull()
      .references(() => subjectOfferings.id, { onDelete: 'restrict' }),
    roleType: varchar('role_type', { length: 30 }).notNull().default('PRIMARY'),
    isActive: boolean('is_active').notNull().default(true),
    assignedBy: uuid('assigned_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('faculty_assignments_faculty_offering_uniq').on(
      table.facultyId,
      table.subjectOfferingId,
    ),
  ],
);

export const institutionSettings = pgTable('institution_settings', {
  id: uuid('id').defaultRandom().primaryKey(),
  key: varchar('key', { length: 100 }).notNull().unique(),
  value: jsonb('value').notNull(),
  description: text('description'),
  updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const auditLogs = pgTable('audit_logs', {
  id: uuid('id').defaultRandom().primaryKey(),
  actorUserId: uuid('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
  actorEmail: varchar('actor_email', { length: 255 }),
  action: varchar('action', { length: 100 }).notNull(),
  entityType: varchar('entity_type', { length: 100 }).notNull(),
  entityId: varchar('entity_id', { length: 100 }),
  oldValues: jsonb('old_values'),
  newValues: jsonb('new_values'),
  reason: text('reason'),
  ipAddress: varchar('ip_address', { length: 64 }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const studentSubjectEnrollments = pgTable(
  'student_subject_enrollments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    studentId: uuid('student_id')
      .notNull()
      .references(() => students.id, { onDelete: 'restrict' }),
    studentEnrollmentId: uuid('student_enrollment_id')
      .notNull()
      .references(() => studentEnrollments.id, { onDelete: 'restrict' }),
    subjectOfferingId: uuid('subject_offering_id')
      .notNull()
      .references(() => subjectOfferings.id, { onDelete: 'restrict' }),
    marks: numeric('marks', { precision: 6, scale: 2 }),
    maxMarks: numeric('max_marks', { precision: 6, scale: 2 }),
    grade: varchar('grade', { length: 10 }),
    resultStatus: varchar('result_status', { length: 20 }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('student_subject_enrollments_student_offering_uniq').on(
      table.studentId,
      table.subjectOfferingId,
    ),
  ],
);

export const excelImportJobs = pgTable('excel_import_jobs', {
  id: uuid('id').defaultRandom().primaryKey(),
  uploadedBy: uuid('uploaded_by')
    .notNull()
    .references(() => users.id, { onDelete: 'restrict' }),
  filename: varchar('filename', { length: 255 }).notNull(),
  sheetName: varchar('sheet_name', { length: 120 }).notNull(),
  headerRow: integer('header_row').notNull(),
  importMode: varchar('import_mode', { length: 40 }).notNull(),
  departmentId: uuid('department_id').references(() => departments.id, {
    onDelete: 'set null',
  }),
  programId: uuid('program_id').references(() => programs.id, { onDelete: 'set null' }),
  academicYearId: uuid('academic_year_id').references(() => academicYears.id, {
    onDelete: 'set null',
  }),
  semesterId: uuid('semester_id').references(() => semesters.id, {
    onDelete: 'set null',
  }),
  sectionId: uuid('section_id').references(() => sections.id, { onDelete: 'set null' }),
  expectedTotalCount: integer('expected_total_count'),
  rowsRead: integer('rows_read').notNull().default(0),
  validRows: integer('valid_rows').notNull().default(0),
  importedCount: integer('imported_count').notNull().default(0),
  updatedCount: integer('updated_count').notNull().default(0),
  skippedCount: integer('skipped_count').notNull().default(0),
  duplicateCount: integer('duplicate_count').notNull().default(0),
  failedCount: integer('failed_count').notNull().default(0),
  status: varchar('status', { length: 30 }).notNull(),
  columnMapping: jsonb('column_mapping'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const excelImportErrors = pgTable('excel_import_errors', {
  id: uuid('id').defaultRandom().primaryKey(),
  jobId: uuid('job_id')
    .notNull()
    .references(() => excelImportJobs.id, { onDelete: 'cascade' }),
  rowNumber: integer('row_number').notNull(),
  applicationNumber: varchar('application_number', { length: 100 }),
  studentName: varchar('student_name', { length: 255 }),
  severity: varchar('severity', { length: 20 }).notNull().default('ERROR'),
  errorCode: varchar('error_code', { length: 60 }).notNull(),
  errorMessage: text('error_message').notNull(),
  rawRow: jsonb('raw_row'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const timetableEntries = pgTable('timetable_entries', {
  id: uuid('id').defaultRandom().primaryKey(),
  academicYearId: uuid('academic_year_id')
    .notNull()
    .references(() => academicYears.id, { onDelete: 'restrict' }),
  semesterId: uuid('semester_id')
    .notNull()
    .references(() => semesters.id, { onDelete: 'restrict' }),
  facultyId: uuid('faculty_id')
    .notNull()
    .references(() => facultyProfiles.id, { onDelete: 'restrict' }),
  subjectOfferingId: uuid('subject_offering_id').references(() => subjectOfferings.id, {
    onDelete: 'restrict',
  }),
  sectionId: uuid('section_id').references(() => sections.id, { onDelete: 'restrict' }),
  entryType: varchar('entry_type', { length: 30 }).notNull().default('TEACHING'),
  title: varchar('title', { length: 255 }),
  dayOfWeek: integer('day_of_week').notNull(),
  periodLabel: varchar('period_label', { length: 30 }),
  startTime: varchar('start_time', { length: 5 }).notNull(),
  endTime: varchar('end_time', { length: 5 }).notNull(),
  room: varchar('room', { length: 50 }),
  isLab: boolean('is_lab').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
  notes: text('notes'),
  overrideReason: text('override_reason'),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const academicHolidays = pgTable('academic_holidays', {
  id: uuid('id').defaultRandom().primaryKey(),
  academicYearId: uuid('academic_year_id').references(() => academicYears.id, {
    onDelete: 'cascade',
  }),
  holidayDate: date('holiday_date').notNull().unique(),
  name: varchar('name', { length: 150 }).notNull(),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const classSessions = pgTable('class_sessions', {
  id: uuid('id').defaultRandom().primaryKey(),
  timetableEntryId: uuid('timetable_entry_id').references(() => timetableEntries.id, {
    onDelete: 'set null',
  }),
  academicYearId: uuid('academic_year_id')
    .notNull()
    .references(() => academicYears.id, { onDelete: 'restrict' }),
  semesterId: uuid('semester_id')
    .notNull()
    .references(() => semesters.id, { onDelete: 'restrict' }),
  facultyId: uuid('faculty_id')
    .notNull()
    .references(() => facultyProfiles.id, { onDelete: 'restrict' }),
  subjectOfferingId: uuid('subject_offering_id').references(() => subjectOfferings.id, {
    onDelete: 'restrict',
  }),
  sectionId: uuid('section_id').references(() => sections.id, { onDelete: 'restrict' }),
  entryType: varchar('entry_type', { length: 30 }).notNull().default('TEACHING'),
  title: varchar('title', { length: 255 }),
  sessionDate: date('session_date').notNull(),
  periodLabel: varchar('period_label', { length: 30 }),
  startTime: varchar('start_time', { length: 5 }).notNull(),
  endTime: varchar('end_time', { length: 5 }).notNull(),
  room: varchar('room', { length: 50 }),
  sessionKind: varchar('session_kind', { length: 20 }).notNull().default('REGULAR'),
  status: varchar('status', { length: 20 }).notNull().default('SCHEDULED'),
  rescheduledToSessionId: uuid('rescheduled_to_session_id'),
  rescheduledFromDate: date('rescheduled_from_date'),
  rescheduledFromTime: varchar('rescheduled_from_time', { length: 5 }),
  cancellationReason: text('cancellation_reason'),
  topicNotes: text('topic_notes'),
  overrideReason: text('override_reason'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, table => [
  uniqueIndex('class_sessions_regular_entry_date_uniq').on(table.timetableEntryId, table.sessionDate)
    .where(sql`${table.sessionKind} = 'REGULAR'`),
]);

export const attendanceSessions = pgTable('attendance_sessions', {
  requestKey: uuid('request_key'),
  requestHash: text('request_hash'),
  id: uuid('id').defaultRandom().primaryKey(),
  classSessionId: uuid('class_session_id')
    .notNull()
    .unique()
    .references(() => classSessions.id, { onDelete: 'cascade' }),
  submittedBy: uuid('submitted_by')
    .notNull()
    .references(() => users.id, { onDelete: 'restrict' }),
  submittedAt: timestamp('submitted_at', { withTimezone: true }).notNull().defaultNow(),
  notes: text('notes'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const attendanceRecords = pgTable('attendance_records', {
  attendanceSessionId: uuid('attendance_session_id').notNull().references(() => attendanceSessions.id, { onDelete: 'cascade' }),
  studentId: uuid('student_id').notNull().references(() => students.id),
  status: text('status').notNull(),
}, table => [primaryKey({ columns: [table.attendanceSessionId, table.studentId] })]);
