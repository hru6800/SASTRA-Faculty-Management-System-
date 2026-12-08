-- Phase 2: Application Number as Primary Student Identifier, Academic Records, & Excel Import Tables
-- Do NOT edit 0001_phase1_foundation.sql. This migration evolves the schema cleanly.

-- 1. Evolve students table: application_number is required & unique; register_number is optional & nullable
ALTER TABLE students
  ADD COLUMN IF NOT EXISTS application_number VARCHAR(50);

UPDATE students
  SET application_number = register_number
  WHERE application_number IS NULL;

ALTER TABLE students
  ALTER COLUMN application_number SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'students_application_number_unique'
  ) THEN
    ALTER TABLE students
      ADD CONSTRAINT students_application_number_unique UNIQUE (application_number);
  END IF;
END $$;

ALTER TABLE students
  ALTER COLUMN register_number DROP NOT NULL;

CREATE INDEX IF NOT EXISTS idx_students_application_number ON students(application_number);
CREATE INDEX IF NOT EXISTS idx_students_register_number ON students(register_number);

-- 2. Student Subject Enrollments / Academic Records (supports multi-semester subject history without overwriting)
CREATE TABLE IF NOT EXISTS student_subject_enrollments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE RESTRICT,
  student_enrollment_id UUID NOT NULL REFERENCES student_enrollments(id) ON DELETE RESTRICT,
  subject_offering_id UUID NOT NULL REFERENCES subject_offerings(id) ON DELETE RESTRICT,
  marks NUMERIC(6,2),
  max_marks NUMERIC(6,2),
  grade VARCHAR(10),
  result_status VARCHAR(20) CHECK (result_status IN ('PASS', 'FAIL', 'ABSENT', 'PENDING')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (student_id, subject_offering_id)
);

CREATE INDEX IF NOT EXISTS idx_sse_student ON student_subject_enrollments(student_id);
CREATE INDEX IF NOT EXISTS idx_sse_enrollment ON student_subject_enrollments(student_enrollment_id);
CREATE INDEX IF NOT EXISTS idx_sse_offering ON student_subject_enrollments(subject_offering_id);

-- 3. Excel Import Jobs
CREATE TABLE IF NOT EXISTS excel_import_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  uploaded_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  filename VARCHAR(255) NOT NULL,
  sheet_name VARCHAR(120) NOT NULL,
  header_row INTEGER NOT NULL CHECK (header_row >= 1),
  import_mode VARCHAR(40) NOT NULL CHECK (
    import_mode IN ('ADD_NEW_ONLY', 'UPDATE_PERMITTED_FIELDS', 'ADD_OR_UPDATE_ENROLLMENT')
  ),
  department_id UUID REFERENCES departments(id) ON DELETE SET NULL,
  program_id UUID REFERENCES programs(id) ON DELETE SET NULL,
  academic_year_id UUID REFERENCES academic_years(id) ON DELETE SET NULL,
  semester_id UUID REFERENCES semesters(id) ON DELETE SET NULL,
  section_id UUID REFERENCES sections(id) ON DELETE SET NULL,
  expected_total_count INTEGER,
  rows_read INTEGER NOT NULL DEFAULT 0,
  valid_rows INTEGER NOT NULL DEFAULT 0,
  imported_count INTEGER NOT NULL DEFAULT 0,
  updated_count INTEGER NOT NULL DEFAULT 0,
  skipped_count INTEGER NOT NULL DEFAULT 0,
  duplicate_count INTEGER NOT NULL DEFAULT 0,
  failed_count INTEGER NOT NULL DEFAULT 0,
  status VARCHAR(30) NOT NULL CHECK (status IN ('COMPLETED', 'FAILED', 'ROLLED_BACK')),
  column_mapping JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_import_jobs_uploader ON excel_import_jobs(uploaded_by);
CREATE INDEX IF NOT EXISTS idx_import_jobs_created ON excel_import_jobs(created_at DESC);

-- 4. Excel Import Errors / Warnings (Row-number level)
CREATE TABLE IF NOT EXISTS excel_import_errors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id UUID NOT NULL REFERENCES excel_import_jobs(id) ON DELETE CASCADE,
  row_number INTEGER NOT NULL,
  application_number VARCHAR(100),
  student_name VARCHAR(255),
  severity VARCHAR(20) NOT NULL DEFAULT 'ERROR' CHECK (severity IN ('ERROR', 'WARNING')),
  error_code VARCHAR(60) NOT NULL,
  error_message TEXT NOT NULL,
  raw_row JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_import_errors_job ON excel_import_errors(job_id);
