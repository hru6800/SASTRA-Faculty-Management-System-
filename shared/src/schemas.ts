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

