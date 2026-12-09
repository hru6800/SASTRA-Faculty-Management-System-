import { z } from 'zod';

const uuidSchema = z.string().uuid('Must be a valid UUID');
const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format');

export const loginSchema = z.object({
  identifier: z
    .string()
    .trim()
    .min(2, 'Enter your institutional email or faculty ID')
    .max(255),
  password: z.string().min(1, 'Password is required').max(200),
});

export const forgotPasswordRequestSchema = z.object({
  identifier: z.string().trim().min(2, 'Enter your email or faculty ID').max(255),
});

export const createFacultyAccountSchema = z.object({
  email: z.string().trim().email('Valid email required').max(255),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128),
  role: z.enum(['ADMIN', 'FACULTY']).default('FACULTY'),
  facultyCode: z.string().trim().min(2, 'Faculty ID is required').max(50),
  fullName: z.string().trim().min(2, 'Full name is required').max(255),
  designation: z.string().trim().max(100).optional().nullable(),
  departmentId: uuidSchema.optional().nullable(),
  phone: z.string().trim().max(30).optional().nullable(),
  canImportExcel: z.boolean().default(false),
  isActive: z.boolean().default(true),
});

export const updateFacultyAccountSchema = z.object({
  role: z.enum(['ADMIN', 'FACULTY']).optional(),
  fullName: z.string().trim().min(2).max(255).optional(),
  designation: z.string().trim().max(100).optional().nullable(),
  departmentId: uuidSchema.optional().nullable(),
  phone: z.string().trim().max(30).optional().nullable(),
  canImportExcel: z.boolean().optional(),
  isActive: z.boolean().optional(),
});

export const resetFacultyPasswordSchema = z.object({
  newPassword: z.string().min(8, 'Password must be at least 8 characters').max(128),
  mustResetPassword: z.boolean().default(true),
});

export const departmentSchema = z.object({
  code: z.string().trim().min(2, 'Department code required').max(20).toUpperCase(),
  name: z.string().trim().min(2, 'Department name required').max(255),
  isActive: z.boolean().default(true),
});

export const programSchema = z.object({
  departmentId: uuidSchema,
  code: z.string().trim().min(2, 'Program code required').max(30).toUpperCase(),
  name: z.string().trim().min(2, 'Program name required').max(255),
  degreeType: z.string().trim().min(2).max(50).default('UG'),
  durationYears: z.coerce.number().int().min(1).max(10).default(4),
  isActive: z.boolean().default(true),
});

export const academicYearSchema = z
  .object({
    label: z.string().trim().min(4, 'Label like 2026-2027 required').max(30),
    startDate: isoDateSchema,
    endDate: isoDateSchema,
    isCurrent: z.boolean().default(false),
  })
  .refine((v) => v.endDate > v.startDate, {
    message: 'End date must be after start date',
    path: ['endDate'],
  });

export const semesterSchema = z
  .object({
    academicYearId: uuidSchema,
    code: z.string().trim().min(2).max(40).toUpperCase(),
    name: z.string().trim().min(2).max(120),
    semesterNumber: z.coerce.number().int().min(1).max(12),
    termType: z.enum(['ODD', 'EVEN', 'SUMMER']),
    startDate: isoDateSchema,
    endDate: isoDateSchema,
    isCurrent: z.boolean().default(false),
    isActive: z.boolean().default(true),
  })
  .refine((v) => v.endDate > v.startDate, {
    message: 'End date must be after start date',
    path: ['endDate'],
  });

export const sectionSchema = z.object({
  programId: uuidSchema,
  semesterId: uuidSchema,
  batchLabel: z.string().trim().min(2, 'Batch label required').max(30),
  name: z.string().trim().min(1, 'Section name required').max(30).toUpperCase(),
  defaultRoom: z.string().trim().max(50).optional().nullable(),
  isActive: z.boolean().default(true),
});

export const subjectSchema = z.object({
  departmentId: uuidSchema,
  code: z.string().trim().min(2, 'Subject code required').max(30).toUpperCase(),
  name: z.string().trim().min(2, 'Subject name required').max(255),
  credits: z.coerce.number().min(0).max(20).optional().nullable(),
  subjectType: z.enum(['THEORY', 'LAB', 'ELECTIVE', 'PROJECT']).default('THEORY'),
  isActive: z.boolean().default(true),
});

export const subjectOfferingSchema = z.object({
  subjectId: uuidSchema,
  academicYearId: uuidSchema,
  semesterId: uuidSchema,
  sectionId: uuidSchema,
  isActive: z.boolean().default(true),
});

export const facultyAssignmentSchema = z.object({
  facultyId: uuidSchema,
  subjectOfferingId: uuidSchema,
  roleType: z.enum(['PRIMARY', 'CO_FACULTY', 'LAB_INSTRUCTOR']).default('PRIMARY'),
  isActive: z.boolean().default(true),
});

export const importContextSchema = z.object({
  departmentId: uuidSchema.optional().nullable(),
  programId: uuidSchema.optional().nullable(),
  academicYearId: uuidSchema.optional().nullable(),
  semesterId: uuidSchema.optional().nullable(),
  sectionId: uuidSchema.optional().nullable(),
  batchLabel: z.string().trim().max(30).optional().nullable(),
  subjectId: uuidSchema.optional().nullable(),
});

export const targetStudentFieldSchema = z.enum([
  'IGNORE',
  'APPLICATION_NUMBER',
  'STUDENT_NAME',
  'REGISTER_NUMBER',
  'DEPARTMENT',
  'PROGRAM',
  'BATCH',
  'SEMESTER',
  'SECTION',
  'COLLEGE_EMAIL',
  'PHONE',
  'SUBJECT_CODE',
  'MARKS',
  'GRADE',
]);

export const importModeSchema = z.enum([
  'ADD_NEW_ONLY',
  'UPDATE_PERMITTED_FIELDS',
  'ADD_OR_UPDATE_ENROLLMENT',
]);

export const importOptionsSchema = z.object({
  sheetName: z.string().trim().min(1),
  headerRow: z.coerce.number().int().min(1).max(100),
  importMode: importModeSchema,
  columnMapping: z.record(z.string(), targetStudentFieldSchema),
  context: importContextSchema,
});

const hhmmSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Time must be in HH:MM 24-hour format');

export const bellPeriodsSchema = z.array(z.object({
  code: z.string().trim().min(1), label: z.string().trim().min(1),
  startTime: hhmmSchema, endTime: hhmmSchema, isBreak: z.boolean(),
}).refine(p => p.endTime > p.startTime, 'End time must be after start time')).min(1)
  .refine(periods => new Set(periods.map(p => p.code)).size === periods.length, 'Period codes must be unique');

export const createTimetableEntrySchema = z
  .object({
    academicYearId: uuidSchema,
    semesterId: uuidSchema,
    facultyId: uuidSchema,
    subjectOfferingId: uuidSchema.optional().nullable(),
    sectionId: uuidSchema.optional().nullable(),
    entryType: z
      .enum(['TEACHING', 'MENTOR_MEETING', 'OTHER_NON_TEACHING'])
      .default('TEACHING'),
    title: z.string().trim().max(255).optional().nullable(),
    dayOfWeek: z.coerce.number().int().min(1).max(7),
    periodLabel: z.string().trim().max(30).optional().nullable(),
    startTime: hhmmSchema,
    endTime: hhmmSchema,
    room: z.string().trim().max(50).optional().nullable(),
    isLab: z.boolean().default(false),
    notes: z.string().trim().max(500).optional().nullable(),
    overrideReason: z.string().trim().min(5).max(500).optional().nullable(),
  })
  .refine((v) => v.endTime > v.startTime, {
    message: 'End time must be after start time',
    path: ['endTime'],
  });

export const generateSessionsSchema = z
  .object({
    semesterId: uuidSchema,
    facultyId: uuidSchema.optional().nullable(),
    startDate: z.string().date(),
    endDate: z.string().date(),
    overrideReason: z.string().trim().min(5).max(500).optional().nullable(),
  })
  .refine((v) => v.endDate >= v.startDate, {
    message: 'End date must be on or after start date',
    path: ['endDate'],
  });

export const createExtraSessionSchema = z
  .object({
    academicYearId: uuidSchema,
    semesterId: uuidSchema,
    facultyId: uuidSchema,
    subjectOfferingId: uuidSchema.optional().nullable(),
    sectionId: uuidSchema.optional().nullable(),
    entryType: z
      .enum(['TEACHING', 'MENTOR_MEETING', 'OTHER_NON_TEACHING'])
      .default('TEACHING'),
    title: z.string().trim().max(255).optional().nullable(),
    sessionDate: z.string().date(),
    periodLabel: z.string().trim().max(30).optional().nullable(),
    startTime: hhmmSchema,
    endTime: hhmmSchema,
    room: z.string().trim().max(50).optional().nullable(),
    topicNotes: z.string().trim().max(500).optional().nullable(),
    overrideReason: z.string().trim().min(5).max(500).optional().nullable(),
  })
  .refine((v) => v.endTime > v.startTime, {
    message: 'End time must be after start time',
    path: ['endTime'],
  });

export const cancelSessionSchema = z.object({
  reason: z.string().trim().min(3, 'Cancellation reason is required').max(500),
});

export const rescheduleSessionSchema = z
  .object({
    newDate: z.string().date(),
    newStartTime: hhmmSchema,
    newEndTime: hhmmSchema,
    newRoom: z.string().trim().max(50).optional().nullable(),
    newPeriodLabel: z.string().trim().max(30).optional().nullable(),
    reason: z.string().trim().min(3, 'Reschedule reason is required').max(500),
    overrideReason: z.string().trim().min(5).max(500).optional().nullable(),
  })
  .refine((v) => v.newEndTime > v.newStartTime, {
    message: 'End time must be after start time',
    path: ['newEndTime'],
  });

export const createHolidaySchema = z.object({
  academicYearId: uuidSchema.optional().nullable(),
  holidayDate: z.string().date(),
  name: z.string().trim().min(2).max(150),
});

export const demoClockSchema = z.object({
  enabled: z.boolean(),
  isoTime: z.string().datetime({ offset: true }).nullable().optional(),
  localDate: z.string().date().optional(),
  localTime: hhmmSchema.optional(),
});
