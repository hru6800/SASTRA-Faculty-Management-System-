import type { NextFunction, Request, Response } from 'express';
import { Router } from 'express';
import multer from 'multer';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { importOptionsSchema } from '@sastra/shared';
import type { AppEnv } from '../config/env.js';
import type { AppDatabase } from '../db/index.js';
import {
  academicYears,
  departments,
  excelImportErrors,
  excelImportJobs,
  facultyAssignments,
  facultyProfiles,
  programs,
  sections,
  semesters,
  subjectOfferings,
  subjects,
  users,
} from '../db/schema.js';
import {
  MAX_UPLOAD_BYTES,
  assertSafeExcelFile,
  buildBlankTemplateWorkbook,
  buildErrorCsv,
  executeImportTransaction,
  parseWorksheetForWizard,
  validateImportPlan,
} from '../lib/excelImport.js';
import { requireAuth } from '../middleware/auth.js';
import { HttpError } from '../middleware/error.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_UPLOAD_BYTES,
    files: 1,
  },
});

function handleSingleUpload(req: Request, res: Response, next: NextFunction): void {
  upload.single('file')(req, res, (err: unknown) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        next(
          new HttpError(
            400,
            'FILE_TOO_LARGE',
            'Uploaded file exceeds the 5 MB maximum limit.',
          ),
        );
        return;
      }
      next(new HttpError(400, 'UPLOAD_ERROR', err.message));
      return;
    }
    if (err) {
      next(err);
      return;
    }
    next();
  });
}

function requireImportPermission(req: Request, _res: Response, next: NextFunction): void {
  if (!req.authUser) {
    next(new HttpError(401, 'UNAUTHENTICATED', 'Authentication required.'));
    return;
  }
  if (req.authUser.role === 'ADMIN') {
    next();
    return;
  }
  if (req.authUser.role === 'FACULTY' && req.authUser.facultyProfile?.canImportExcel) {
    next();
    return;
  }
  next(
    new HttpError(
      403,
      'FORBIDDEN_IMPORT_PERMISSION',
      'You do not have permission to import student Excel sheets.',
    ),
  );
}

async function assertFacultySectionImportAccess(
  db: AppDatabase,
  req: Request,
  sectionId?: string | null,
): Promise<void> {
  if (!req.authUser || req.authUser.role === 'ADMIN') return;
  if (!sectionId) {
    throw new HttpError(
      403,
      'FORBIDDEN_SECTION_SCOPE',
      'Faculty must select an assigned section for student import.',
    );
  }
  const facultyProfileId = req.authUser.facultyProfile?.id;
  if (!facultyProfileId) {
    throw new HttpError(403, 'FORBIDDEN_SCOPE', 'Faculty profile not linked.');
  }
  const matches = await db
    .select({ id: facultyAssignments.id })
    .from(facultyAssignments)
    .innerJoin(
      subjectOfferings,
      eq(subjectOfferings.id, facultyAssignments.subjectOfferingId),
    )
    .where(
      and(
        eq(facultyAssignments.facultyId, facultyProfileId),
        eq(facultyAssignments.isActive, true),
        eq(subjectOfferings.sectionId, sectionId),
      ),
    )
    .limit(1);

  if (matches.length === 0) {
    throw new HttpError(
      403,
      'FORBIDDEN_SECTION_SCOPE',
      'You are not assigned to the selected section.',
    );
  }
}

export function createImportsRouter(db: AppDatabase, env: AppEnv): Router {
  const router = Router();
  router.use(requireAuth(db, env), requireImportPermission);

  router.get('/template', (_req, res) => {
    const buffer = buildBlankTemplateWorkbook();
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="SASTRA-Student-Import-Template.xlsx"',
    );
    res.send(buffer);
  });

  router.get('/context-options', async (req, res, next) => {
    try {
      const [allDepts, allProgs, allYears, allSems, allSubjects] = await Promise.all([
        db.select().from(departments).orderBy(departments.code),
        db.select().from(programs).orderBy(programs.code),
        db.select().from(academicYears).orderBy(desc(academicYears.startDate)),
        db.select().from(semesters).orderBy(desc(semesters.startDate)),
        db.select().from(subjects).orderBy(subjects.code),
      ]);

      let allowedSectionIds: string[] | null = null;
      if (req.authUser?.role === 'FACULTY' && req.authUser.facultyProfile?.id) {
        const assigned = await db
          .select({ sectionId: subjectOfferings.sectionId })
          .from(facultyAssignments)
          .innerJoin(
            subjectOfferings,
            eq(subjectOfferings.id, facultyAssignments.subjectOfferingId),
          )
          .where(
            and(
              eq(facultyAssignments.facultyId, req.authUser.facultyProfile.id),
              eq(facultyAssignments.isActive, true),
            ),
          );
        allowedSectionIds = Array.from(new Set(assigned.map((a) => a.sectionId)));
      }

      const sectionRows =
        allowedSectionIds === null
          ? await db.select().from(sections).orderBy(sections.name)
          : allowedSectionIds.length === 0
            ? []
            : await db
                .select()
                .from(sections)
                .where(inArray(sections.id, allowedSectionIds))
                .orderBy(sections.name);

      res.json({
        departments: allDepts,
        programs: allProgs,
        academicYears: allYears,
        semesters: allSems,
        sections: sectionRows,
        subjects: allSubjects,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/parse', handleSingleUpload, (req, res, next) => {
    try {
      const file = req.file;
      if (!file) {
        throw new HttpError(400, 'FILE_REQUIRED', 'Please choose an Excel file to upload.');
      }

      try {
        assertSafeExcelFile(file.originalname, file.buffer, file.mimetype);
      } catch (err) {
        throw new HttpError(
          400,
          'INVALID_EXCEL_FILE',
          err instanceof Error ? err.message : 'Invalid Excel file.',
        );
      }

      const sheetName =
        typeof req.body?.sheetName === 'string' && req.body.sheetName.trim()
          ? req.body.sheetName.trim()
          : undefined;
      const headerRow =
        req.body?.headerRow !== undefined && String(req.body.headerRow).trim() !== ''
          ? Number(req.body.headerRow)
          : undefined;

      const result = parseWorksheetForWizard(file.buffer, {
        sheetName,
        headerRow: Number.isInteger(headerRow) ? headerRow : undefined,
      });

      res.json({
        filename: file.originalname,
        sheetNames: result.sheetNames,
        parsed: result.parsed,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/validate', handleSingleUpload, async (req, res, next) => {
    try {
      const file = req.file;
      if (!file) {
        throw new HttpError(400, 'FILE_REQUIRED', 'Excel file is required.');
      }
      assertSafeExcelFile(file.originalname, file.buffer, file.mimetype);

      const rawOptions =
        typeof req.body?.options === 'string'
          ? JSON.parse(req.body.options)
          : req.body?.options;
      const options = importOptionsSchema.parse(rawOptions);

      await assertFacultySectionImportAccess(db, req, options.context.sectionId);

      const plan = await validateImportPlan(db, file.buffer, options);
      res.json({ validation: plan.validation });
    } catch (err) {
      if (err instanceof HttpError) {
        next(err);
        return;
      }
      if (err instanceof SyntaxError) {
        next(new HttpError(400, 'INVALID_OPTIONS', 'Malformed import options JSON.'));
        return;
      }
      next(err);
    }
  });

  router.post('/execute', handleSingleUpload, async (req, res, next) => {
    try {
      const file = req.file;
      if (!file) {
        throw new HttpError(400, 'FILE_REQUIRED', 'Excel file is required.');
      }
      assertSafeExcelFile(file.originalname, file.buffer, file.mimetype);

      const rawOptions =
        typeof req.body?.options === 'string'
          ? JSON.parse(req.body.options)
          : req.body?.options;
      const options = importOptionsSchema.parse(rawOptions);

      await assertFacultySectionImportAccess(db, req, options.context.sectionId);

      const result = await executeImportTransaction(db, {
        actorUserId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        ipAddress: req.ip ?? null,
        filename: file.originalname,
        buffer: file.buffer,
        ...options,
      });

      if (result.status !== 'COMPLETED') {
        res.status(422).json({
          ...result,
          error: {
            code: result.status === 'ROLLED_BACK' ? 'IMPORT_ROLLED_BACK' : 'IMPORT_VALIDATION_FAILED',
            message:
              result.status === 'ROLLED_BACK'
                ? 'Import failed mid-transaction and was completely rolled back.'
                : 'Import validation failed. Review row errors below.',
          },
        });
        return;
      }

      res.json(result);
    } catch (err) {
      if (err instanceof SyntaxError) {
        next(new HttpError(400, 'INVALID_OPTIONS', 'Malformed import options JSON.'));
        return;
      }
      next(err);
    }
  });

  router.post('/errors-csv', (req, res) => {
    const issues = Array.isArray(req.body?.issues) ? req.body.issues : [];
    const csv = buildErrorCsv(issues);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="import-errors.csv"');
    res.send(csv);
  });

  router.get('/history', async (req, res, next) => {
    try {
      const baseQuery = db
        .select({
          id: excelImportJobs.id,
          filename: excelImportJobs.filename,
          sheetName: excelImportJobs.sheetName,
          headerRow: excelImportJobs.headerRow,
          importMode: excelImportJobs.importMode,
          expectedTotalCount: excelImportJobs.expectedTotalCount,
          rowsRead: excelImportJobs.rowsRead,
          validRows: excelImportJobs.validRows,
          importedCount: excelImportJobs.importedCount,
          updatedCount: excelImportJobs.updatedCount,
          skippedCount: excelImportJobs.skippedCount,
          duplicateCount: excelImportJobs.duplicateCount,
          failedCount: excelImportJobs.failedCount,
          status: excelImportJobs.status,
          createdAt: excelImportJobs.createdAt,
          uploaderEmail: users.email,
          uploaderName: facultyProfiles.fullName,
          departmentCode: departments.code,
          programCode: programs.code,
          semesterCode: semesters.code,
          sectionName: sections.name,
        })
        .from(excelImportJobs)
        .innerJoin(users, eq(users.id, excelImportJobs.uploadedBy))
        .leftJoin(facultyProfiles, eq(facultyProfiles.userId, users.id))
        .leftJoin(departments, eq(departments.id, excelImportJobs.departmentId))
        .leftJoin(programs, eq(programs.id, excelImportJobs.programId))
        .leftJoin(semesters, eq(semesters.id, excelImportJobs.semesterId))
        .leftJoin(sections, eq(sections.id, excelImportJobs.sectionId));

      const items =
        req.authUser?.role === 'ADMIN'
          ? await baseQuery.orderBy(desc(excelImportJobs.createdAt)).limit(50)
          : await baseQuery
              .where(eq(excelImportJobs.uploadedBy, req.authUser!.id))
              .orderBy(desc(excelImportJobs.createdAt))
              .limit(50);

      res.json({ items });
    } catch (err) {
      next(err);
    }
  });

  router.get('/history/:jobId/errors.csv', async (req, res, next) => {
    try {
      const jobId = String(req.params.jobId);
      const [job] = await db
        .select()
        .from(excelImportJobs)
        .where(eq(excelImportJobs.id, jobId))
        .limit(1);
      if (!job) {
        throw new HttpError(404, 'NOT_FOUND', 'Import job not found.');
      }
      if (
        req.authUser?.role !== 'ADMIN' &&
        job.uploadedBy !== req.authUser?.id
      ) {
        throw new HttpError(403, 'FORBIDDEN', 'Cannot access another user’s import errors.');
      }

      const errorRows = await db
        .select()
        .from(excelImportErrors)
        .where(eq(excelImportErrors.jobId, jobId))
        .orderBy(excelImportErrors.rowNumber);

      const csv = buildErrorCsv(
        errorRows.map((e) => ({
          rowNumber: e.rowNumber,
          applicationNumber: e.applicationNumber,
          studentName: e.studentName,
          severity: e.severity === 'WARNING' ? 'WARNING' : 'ERROR',
          code: e.errorCode,
          message: e.errorMessage,
        })),
      );
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="import-${jobId.slice(0, 8)}-errors.csv"`,
      );
      res.send(csv);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
