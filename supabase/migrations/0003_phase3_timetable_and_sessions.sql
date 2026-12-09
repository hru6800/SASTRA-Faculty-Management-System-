-- Phase 3: Timetable Entries, Class Sessions, Holidays, & Attendance Sessions (empty until Phase 4)
-- Do NOT edit 0001 or 0002 migrations.

-- 1. Recurring Weekly Timetable Rules
CREATE TABLE IF NOT EXISTS timetable_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  academic_year_id UUID NOT NULL REFERENCES academic_years(id) ON DELETE RESTRICT,
  semester_id UUID NOT NULL REFERENCES semesters(id) ON DELETE RESTRICT,
  faculty_id UUID NOT NULL REFERENCES faculty_profiles(id) ON DELETE RESTRICT,
  subject_offering_id UUID REFERENCES subject_offerings(id) ON DELETE RESTRICT,
  section_id UUID REFERENCES sections(id) ON DELETE RESTRICT,
  entry_type VARCHAR(30) NOT NULL DEFAULT 'TEACHING' CHECK (
    entry_type IN ('TEACHING', 'MENTOR_MEETING', 'OTHER_NON_TEACHING')
  ),
  title VARCHAR(255),
  day_of_week INTEGER NOT NULL CHECK (day_of_week >= 1 AND day_of_week <= 7),
  period_label VARCHAR(30),
  start_time VARCHAR(5) NOT NULL,
  end_time VARCHAR(5) NOT NULL,
  room VARCHAR(50),
  is_lab BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  notes TEXT,
  override_reason TEXT,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (end_time > start_time)
);

CREATE INDEX IF NOT EXISTS idx_timetable_entries_faculty_day
  ON timetable_entries(faculty_id, semester_id, day_of_week, is_active);
CREATE INDEX IF NOT EXISTS idx_timetable_entries_section_day
  ON timetable_entries(section_id, semester_id, day_of_week, is_active);

-- 2. Institutional Holidays (skipped when generating dated class sessions)
CREATE TABLE IF NOT EXISTS academic_holidays (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  academic_year_id UUID REFERENCES academic_years(id) ON DELETE CASCADE,
  holiday_date DATE NOT NULL UNIQUE,
  name VARCHAR(150) NOT NULL,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Dated Class Sessions (actual calendar meetings generated or ad-hoc)
CREATE TABLE IF NOT EXISTS class_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  timetable_entry_id UUID REFERENCES timetable_entries(id) ON DELETE SET NULL,
  academic_year_id UUID NOT NULL REFERENCES academic_years(id) ON DELETE RESTRICT,
  semester_id UUID NOT NULL REFERENCES semesters(id) ON DELETE RESTRICT,
  faculty_id UUID NOT NULL REFERENCES faculty_profiles(id) ON DELETE RESTRICT,
  subject_offering_id UUID REFERENCES subject_offerings(id) ON DELETE RESTRICT,
  section_id UUID REFERENCES sections(id) ON DELETE RESTRICT,
  entry_type VARCHAR(30) NOT NULL DEFAULT 'TEACHING' CHECK (
    entry_type IN ('TEACHING', 'MENTOR_MEETING', 'OTHER_NON_TEACHING')
  ),
  title VARCHAR(255),
  session_date DATE NOT NULL,
  period_label VARCHAR(30),
  start_time VARCHAR(5) NOT NULL,
  end_time VARCHAR(5) NOT NULL,
  room VARCHAR(50),
  session_kind VARCHAR(20) NOT NULL DEFAULT 'REGULAR' CHECK (
    session_kind IN ('REGULAR', 'EXTRA', 'RESCHEDULED')
  ),
  status VARCHAR(20) NOT NULL DEFAULT 'SCHEDULED' CHECK (
    status IN ('SCHEDULED', 'CANCELLED', 'RESCHEDULED')
  ),
  rescheduled_to_session_id UUID REFERENCES class_sessions(id) ON DELETE SET NULL,
  rescheduled_from_date DATE,
  rescheduled_from_time VARCHAR(5),
  cancellation_reason TEXT,
  topic_notes TEXT,
  override_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (end_time > start_time)
);

CREATE INDEX IF NOT EXISTS idx_class_sessions_faculty_date
  ON class_sessions(faculty_id, session_date, status);
CREATE INDEX IF NOT EXISTS idx_class_sessions_semester_date
  ON class_sessions(semester_id, session_date);
CREATE INDEX IF NOT EXISTS idx_class_sessions_section_date
  ON class_sessions(section_id, session_date);

-- 4. Attendance Sessions (empty in Phase 3; populated in Phase 4)
CREATE TABLE IF NOT EXISTS attendance_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  class_session_id UUID NOT NULL UNIQUE REFERENCES class_sessions(id) ON DELETE CASCADE,
  submitted_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
