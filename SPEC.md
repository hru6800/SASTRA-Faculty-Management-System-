# Master Prompt for Antigravity

## SASTRA Deemed University --- Faculty Student & Academic Management System

> **Purpose:** Paste this entire prompt into Google Antigravity to build
> a polished, secure, faculty-only academic management web application.\
> **Important:** This is a build specification, not a request for a
> mockup. Implement the working application, database, authentication,
> imports, timetable, attendance workflow, and tests. Do not stop after
> generating a plan or static UI.

------------------------------------------------------------------------

## 1. Project Goal

Build a professional, responsive **SASTRA Deemed University Faculty
Student & Academic Management System**.

The application is exclusively for **authorized faculty members and
administrators**. Students are records in the system; **there must be no
student login, student dashboard, student portal, or student-facing
account creation**.

Faculty need to: 1. Sign in securely. 2. Upload an Excel workbook
containing student details. 3. Preview, validate, map, and import the
workbook data. 4. Store students in the correct department, batch,
course, section, semester, and subject. 5. View and manage student data
and academic records across current and previous semesters. 6. View
their teaching timetable, including multiple courses/subjects and
sections. 7. See which class is happening now and which class is next.
8. Take attendance for a scheduled class. 9. See a class highlighted
when it is currently in progress. 10. See a scheduled class clearly
marked **RED** when attendance has not yet been taken for that class
meeting. 11. Mark attendance, save it, edit it only with appropriate
permission, and see its status update. 12. View class history,
attendance summaries, student academic history, and authorized reports.

Use SASTRA Deemed University branding in a tasteful, professional way.
Do not invent or use an official university logo unless a real logo
asset is supplied by the user. Use a text wordmark placeholder that can
later be replaced with an approved logo.

------------------------------------------------------------------------

## 2. Mandatory Development Behavior

-   First inspect the current workspace, existing code, package manager,
    and available project structure.
-   If an existing app is present, preserve useful code and integrate
    features without destructively replacing unrelated work.
-   If the workspace is empty, scaffold the project with a suitable
    full-stack architecture.
-   Create and maintain `README.md`, `.env.example`, database
    schema/migrations, seed data, and tests.
-   Build actual working features, not merely screens with buttons that
    do nothing.
-   Do not claim a feature is complete unless it is implemented and
    verified.
-   Do not leave core flows as TODOs, fake API responses, or
    hardcoded-only data.
-   Use realistic **synthetic demo data** only. Do not use real student
    personal data in seed files.
-   Ask the user only when a genuinely blocking decision cannot be
    safely inferred. Otherwise choose sensible defaults and document
    them.
-   Run the app, linting, type checks, and tests where the environment
    allows. Fix errors before reporting completion.
-   If credentials, database services, or external integrations are
    unavailable, build the integration boundary, document exact setup
    steps, and clearly state what could not be verified.

------------------------------------------------------------------------

## 3. User Roles and Permissions

### Administrator

Can: - Create, deactivate, and manage faculty accounts. - Assign
departments, courses, subjects, sections, and teaching assignments. -
Configure semesters, academic years, class schedules, and institutional
settings. - Import, correct, and manage student records. - View all
permitted departments and academic records. - Manage import errors and
duplicate records. - Review audit logs. - Manage attendance corrections
according to policy. - Export authorized reports.

### Faculty

Can: - Sign in with their own account. - View their profile and assigned
teaching schedule. - View students belonging to their authorized
classes/subjects. - Import a student Excel sheet only if granted import
permission; otherwise request/receive administrator imports. - View
current and previous semester academic records within their
permissions. - Open a scheduled class and take attendance. - Save
attendance and view attendance history. - View relevant subject/class
reports. - Edit attendance only within the configured correction
policy. - Never access unrelated faculty or restricted student records.

### Security requirement

Enforce role and scope checks on the **backend for every protected API
request**. Hiding UI controls is not sufficient. Faculty access must be
scoped by teaching assignment, department, course, section, and semester
as appropriate. No public registration. No student account routes.

------------------------------------------------------------------------

## 4. Preferred Technology Stack

Use the following stack unless the existing workspace has a working
stack that should be preserved:

-   **Frontend:** React + TypeScript + Vite.
-   **UI:** Tailwind CSS and a consistent accessible component library
    such as shadcn/ui.
-   **Icons:** Lucide.
-   **Backend:** Node.js + TypeScript + Express (or a clearly separated
    equivalent API server).
-   **Database:** PostgreSQL.
-   **ORM/migrations:** Prisma or Drizzle; choose one and use it
    consistently.
-   **Authentication:** Secure server-managed session or carefully
    implemented JWT flow. Prefer secure, HttpOnly cookies for browser
    sessions.
-   **Excel parsing:** SheetJS (`xlsx`) or ExcelJS.
-   **Validation:** Zod or equivalent shared schema validation.
-   **Charts:** Recharts or another React chart library only where
    useful.
-   **Testing:** Vitest/Jest for unit tests and Playwright for critical
    browser flows if available.

Use a modular structure with separate frontend, backend, database,
validation, and test responsibilities. Avoid putting all application
logic into one giant component or file.

------------------------------------------------------------------------

## 5. Visual Design and UX

Create a clean desktop-first academic dashboard inspired by a modern
university ERP, while remaining responsive on tablets and mobile.

### Branding

-   University name: **SASTRA Deemed University**
-   Product title: **Faculty Academic Management**
-   Audience label: **Faculty & Administration**
-   Use a restrained navy/royal-blue and white palette, with accessible
    contrast.
-   Use a clean sans-serif font, consistent spacing, rounded cards,
    subtle borders, and restrained shadows.
-   Avoid excessive gradients, clutter, oversized decoration, and
    unnecessary animation.
-   Do not use fabricated official seals/logos.

### Shared layout

-   Left sidebar navigation.
-   Top bar with page title, current academic year/semester where
    relevant, notifications, and logged-in faculty profile.
-   Main content with clear page hierarchy.
-   Responsive sidebar behavior.
-   Loading skeletons, empty states, error states, and success feedback.
-   Confirmation dialog for destructive actions.
-   Toast/snackbar messages for saved/imported/error states.
-   Accessible labels, keyboard navigation, focus states, and semantic
    controls.

### Navigation

Include these areas: 1. Dashboard 2. Timetable 3. Attendance 4. Student
Search 5. Student Records 6. Excel Import 7. Courses & Subjects 8.
Reports 9. Faculty Profile 10. Admin Settings (admin-only) 11. Audit
Logs (admin-only) 12. Logout

Do not show student-facing navigation.

------------------------------------------------------------------------

## 6. Faculty Dashboard

Build a functional dashboard with:

### Summary cards

-   Classes scheduled today.
-   Classes completed today.
-   Classes with attendance pending.
-   Total students in assigned classes.
-   Next class.
-   Current academic semester/year.

### Today's timetable

Show class cards with: - Start and end time. - Course/program. - Subject
name and subject code. - Semester. - Section. - Room. - Faculty. - Class
status. - Attendance status. - Student count.

### Current class behavior

Determine current and next class using the university/local configured
timezone. Default timezone may be `Asia/Kolkata`, but make it
configurable.

A class is **Currently in Progress** only if current local time falls
within its scheduled start/end time and its date is today.

-   Highlight the current class using a visible blue/indigo accent,
    "NOW" badge, and clear border/background.
-   Do not mark a class as currently in progress if it is cancelled or
    outside its scheduled time.
-   Show the next upcoming class with a "Next" indicator.
-   Show a live countdown only if it can be calculated reliably; update
    without requiring a full page reload.
-   Handle timetable overlaps and invalid schedules visibly.

### Attendance pending red rule --- mandatory

For every scheduled class meeting: - If the class meeting is today and
has not had attendance submitted, display a clearly **RED**
status/badge/card accent: **"Attendance Pending"**. - If the class is
currently in progress and attendance is not submitted, it must be both
highlighted as the current class and clearly marked red for pending
attendance. The red pending indicator must remain visually
unmistakable. - If attendance has been submitted successfully, change
status to **"Attendance Taken"** using a green success treatment. - If
the class has not started yet, show "Upcoming"; do not label it pending
merely because attendance has not yet been taken, unless institution
settings explicitly define advance attendance as required. - If a class
has ended today and attendance is still missing, show red **"Attendance
Not Taken"**. - If the class is cancelled, show "Cancelled" and do not
request attendance. - Do not infer attendance completion from local
browser state. Use persisted backend attendance records. - Attendance
status must be per **class meeting/session**, not merely per subject,
because the same subject can occur multiple times in a week. - Do not
use color alone: include text labels and accessible icons.

### Quick actions

-   Take Attendance for current/pending class.
-   View timetable.
-   Search students.
-   Import Excel (if authorized).
-   View reports.

------------------------------------------------------------------------

## 7. Timetable and Class Scheduling

Build a timetable page with: - Day/week view. - Optional list view. -
Current-day focus. - Previous/next week navigation. - Filter by academic
year, semester, course/program, section, subject, and faculty (admin). -
Each class block shows time, subject, course, section, room, and
attendance status. - Current class clearly highlighted. - Pending
attendance red. - Completed attendance green. - Cancelled class
grey/neutral. - Upcoming class neutral with "Upcoming". - Responsive
layout that remains readable on smaller screens.

### Scheduling data

Each scheduled class meeting must include: - Unique ID. - Academic
year. - Semester. - Course/program. - Subject. - Section. - Faculty
assignment. - Date or recurrence rule. - Start time. - End time. -
Room/location. - Class status (scheduled/cancelled/rescheduled). -
Attendance session status derived from attendance submission. - Optional
class topic/notes.

Support recurring weekly timetable entries and individual dated class
meetings. Make exceptions for holidays, cancellations, rescheduling, and
extra classes. Attendance must attach to the actual dated class meeting.

Validate: - End time must be after start time. - No unintended faculty
timetable overlap. - No unintended room overlap. - No duplicate class
meeting. - Warn about conflicting student-section schedules. - Permit an
admin to override a conflict only with an explanation and audit entry.

------------------------------------------------------------------------

## 8. Attendance Workflow --- Core Feature

Implement a complete attendance-taking flow.

### Open attendance

Faculty can click: - "Take Attendance" on the current class card. -
"Take Attendance" on a pending class. - A class meeting from the
timetable.

Show a session summary before marking: - Date. - Start/end time. -
Course and subject. - Subject code. - Semester. - Section. - Room. -
Faculty. - Total enrolled students. - Existing attendance status.

### Attendance list

Display students imported/enrolled in that exact
course/section/semester: - Student ID. - Student name. - Section. -
Attendance control: Present / Absent. - Optional permitted status: Late
/ Excused. - Optional remarks, with appropriate access controls.

Requirements: - Default each student to **Unmarked**, not Present. -
Make it easy to mark present/absent using accessible controls. - Provide
"Mark all Present" only as an explicit faculty action, with confirmation
or clear undo; never silently set all present. - Show counts: Present,
Absent, Unmarked, Total. - Prevent submission while any required student
remains unmarked, unless an authorized user explicitly uses a documented
exception flow. - Provide search within the attendance list. - Support
pagination or virtualization for large classes. - Warn before navigating
away with unsaved changes. - Save attendance to the database. - Avoid
duplicate submissions for the same class meeting. - Support safe retry
after network failure. - Show saved timestamp and submitting faculty. -
After successful save, update dashboard/timetable status immediately. -
Make attendance read-only after submission unless an authorized
correction flow is used. - Record every correction in an audit log,
including old and new values, user, timestamp, and reason. - Avoid
exposing attendance for classes outside the logged-in faculty's
authorization.

### Attendance statuses

Use a consistent status model: - `NOT_STARTED` / `UPCOMING` -
`IN_PROGRESS` - `PENDING` - `SUBMITTED` - `CANCELLED` - `RESCHEDULED`

The user-facing status may be derived from schedule plus attendance
submission. Keep the class meeting status and attendance submission
status separate in the data model so one does not incorrectly overwrite
the other.

### Attendance reports

Allow authorized faculty/admin to view: - Class attendance sheet. -
Student attendance percentage per subject. - Date-wise attendance
history. - Present/absent/late/excused totals where supported. -
Downloadable PDF/Excel reports. - Filters by semester, subject, section,
student, and date range.

Use a clearly documented attendance percentage calculation and
configurable rules for excused/late statuses. Do not invent university
policy.

------------------------------------------------------------------------

## 9. Excel Student Upload --- Essential Feature

The faculty/admin must be able to upload an Excel workbook (`.xlsx` or
`.xls`, if supported) containing student details.

### Upload interface

Create a guided import wizard: 1. Choose file. 2. Upload and parse
workbook. 3. Select worksheet. 4. Preview rows. 5. Map columns. 6.
Validate records. 7. Review errors and duplicates. 8. Confirm import. 9.
Show final import summary.

### Supported columns

Recognize common headers and allow manual mapping: - Student ID /
Register Number / Registration No. - Student Name / Name. -
Department. - Program / Course. - Batch / Academic Year. - Semester. -
Section. - College email (optional). - Phone (optional; only if approved
and necessary). - Subject Code (if the file is subject-specific). -
Subject Name (if supplied). - Other explicitly configured fields.

Do not assume all Excel files use the same header names or column order.

### Import validation

-   Detect missing required columns.
-   Detect blank student IDs/names.
-   Normalize whitespace and safe text formats.
-   Preserve student IDs with leading zeros.
-   Validate semester, department, batch, section, and subject against
    configured data.
-   Detect duplicate rows inside the uploaded workbook.
-   Detect student IDs already in the database.
-   Avoid creating duplicate student profiles.
-   Distinguish "new student", "existing student update", "enrollment
    update", and "duplicate".
-   Never silently overwrite existing academic records or attendance.
-   Show a preview of changes before confirmation.
-   Let the user choose an explicit import mode:
    -   Add new students only.
    -   Update permitted profile fields for existing students.
    -   Add/update semester enrollment.
-   Do not let a student be moved to another department/batch or have
    sensitive fields changed without permission.
-   Validate marks if the workbook contains marks: numeric, within
    configured bounds, and matched to a valid subject/assessment.
-   Treat formulas carefully: use calculated values where available;
    report cells with missing/unusable values.
-   Report row number and exact reason for every invalid record.
-   Provide a downloadable error workbook or CSV.
-   Use a transaction so partial failure does not leave inconsistent
    data.
-   Provide import summary: rows read, valid, imported, updated,
    skipped, duplicate, and failed.
-   Store import history: uploader, file name, time, mode, counts, and
    status. Do not store the workbook indefinitely unless required by
    policy.
-   Enforce upload size and file type limits.
-   Parse files securely; never execute macros or embedded content.
-   Do not expose uploaded files publicly.

### Enrollment rules

A student profile should be stored once using a stable unique
student/register number. Semester-specific membership must be
represented as a separate enrollment record.

The same student may have multiple semester enrollments and multiple
subject enrollments. Do not create a new student profile for each
semester.

If the Excel sheet is a subject/section roster, link the imported
students to the matching semester, subject, and section. If required
context is missing, ask the user to select it before final import.

### Import template

Provide a downloadable sample/template workbook with the accepted
columns and one synthetic example row. Make template headers clear and
document required versus optional columns.

------------------------------------------------------------------------

## 10. Student Search and Profile

### Search

Search by: - Student/register ID. - Student name. - Department. -
Program/course. - Batch. - Semester. - Section. - Subject enrollment,
where authorized.

Use backend pagination, sorting, and filters. Do not load the entire
college database into the browser.

### Student profile

Show: - Basic profile. - Department/program/batch. - Current semester. -
Current enrollments. - Semester history. - Subject-wise academic
records. - Attendance summary. - Results and grades if available. -
Authorized notes/documents if implemented.

### Previous semester history

-   Keep one persistent student profile.
-   Show each semester as a separate record.
-   Provide a semester selector or history timeline.
-   Display subject, code, credits, marks, grade, result, and attendance
    only when those values exist.
-   Do not fabricate missing historical data.
-   Clearly distinguish "No data available" from zero marks or zero
    attendance.
-   Preserve completed semester records.
-   Only authorized roles can edit prior semester results.

------------------------------------------------------------------------

## 11. Courses, Subjects, Sections, and Faculty Assignments

Implement admin management for: - Departments. - Programs/courses. -
Batches. - Academic years. - Semesters. - Sections. - Subjects. -
Subject credits (optional/configurable). - Faculty. - Faculty-subject
assignments. - Faculty-section assignments. - Student enrollment. -
Room/location.

Allow one faculty member to teach multiple subjects/courses and multiple
sections. Allow a subject to be assigned to different faculty/sections
as appropriate.

Faculty dashboard and timetable must be derived from assignments, not
hardcoded names or subject lists.

------------------------------------------------------------------------

## 12. Reports and Analytics

Create useful faculty/admin reports: - Student roster by course,
semester, section, and batch. - Subject-wise marks. - Student academic
history. - Class attendance sheet. - Attendance percentage per
student. - Pending attendance sessions. - Faculty timetable. - Import
history and error summary. - Department summary for authorized
administrators.

Provide filters and exports. Ensure export permissions are checked
server-side. Use proper file names and report titles containing the
relevant academic year/semester. Do not export unrelated student
records.

------------------------------------------------------------------------

## 13. Data Model Requirements

Create normalized database tables and relationships. Adapt names as
needed, but include equivalent entities:

-   `users` --- authentication identity, role, active status.
-   `faculty_profiles` --- faculty ID, name, department, contact fields
    if needed.
-   `departments`.
-   `programs` / `courses`.
-   `academic_years`.
-   `semesters`.
-   `sections`.
-   `students` --- unique register/student ID and core profile.
-   `student_enrollments` --- student, academic year, semester, program,
    batch, section, status.
-   `subjects`.
-   `subject_offerings` --- subject + semester + section + academic
    year.
-   `faculty_assignments` --- faculty assigned to offering/section.
-   `timetable_entries` or recurring schedule rules.
-   `class_sessions` --- actual dated class meeting, with status and
    schedule.
-   `attendance_sessions` --- submission metadata linked to class
    session.
-   `attendance_records` --- one student status per attendance session.
-   `excel_import_jobs`.
-   `excel_import_errors` or import report records.
-   `audit_logs`.
-   `institution_settings`.

### Integrity rules

-   Use primary keys and foreign keys.
-   Use unique constraints for stable student IDs and duplicate
    attendance records.
-   Use appropriate indexes for student search, semester, section,
    subject, and date queries.
-   Store timestamps consistently; display them in configured local
    timezone.
-   Use database transactions for imports and attendance submissions.
-   Avoid deleting historical academic records casually; use soft
    deletion or status changes where appropriate.
-   Ensure attendance references the exact class meeting and enrolled
    students.
-   Ensure faculty assignments are checked before returning records.
-   Use migrations and seed scripts.

------------------------------------------------------------------------

## 14. Authentication and Application Security

Implement: - Secure login and logout. - Password hashing with a modern
algorithm such as Argon2id or bcrypt with appropriate parameters. -
HttpOnly, Secure (in production), SameSite cookies if using cookie
sessions. - CSRF protection for cookie-based state-changing requests. -
Login rate limiting. - Session expiration and invalidation on logout. -
Secure password reset or admin-assisted reset. - No default production
credentials. - Environment variables for secrets and database
credentials. - Input validation and output encoding. - SQL injection
prevention through ORM/parameterized queries. - Upload validation and
safe file parsing. - Server-side role/permission enforcement. - Audit
trail for student data changes, imports, attendance submissions, and
corrections. - Avoid logging passwords, tokens, or unnecessary student
personal data. - Use HTTPS in deployment. - Add security headers and
appropriate CORS configuration. - Never commit `.env` or secrets.

------------------------------------------------------------------------

## 15. Dashboard Status Logic

Implement status calculation centrally in backend/domain logic or a
shared, tested module. Do not duplicate conflicting status logic in
multiple UI components.

For each class meeting: 1. Determine local date/time in configured
timezone. 2. Check cancellation/reschedule state. 3. Check if current
time is before, within, or after the scheduled interval. 4. Check
whether attendance is submitted for that exact class session. 5. Derive
a consistent UI status. 6. Return status and timestamps to the frontend.

Example behavior: - Future class → `Upcoming` (neutral). - Current
class, attendance not submitted → `In Progress` + red
`Attendance Pending`. - Current class, attendance submitted →
`In Progress` + green `Attendance Taken`. - Ended class today,
attendance missing → red `Attendance Not Taken`. - Ended class,
attendance submitted → `Completed` + `Attendance Taken`. - Cancelled
class → `Cancelled`, no attendance requirement. - Rescheduled class →
show new date/time and avoid treating the old meeting as pending.

Use the actual configured timezone. Avoid relying on a user's device
timezone for institutional attendance status.

------------------------------------------------------------------------

## 16. UI Pages and Required Components

Build these pages with working navigation and connected data:

### A. Login

-   SASTRA Deemed University wordmark/text.
-   Faculty/Admin login only.
-   Email or faculty ID.
-   Password.
-   Show/hide password.
-   Remember-me only if implemented securely.
-   Forgot password / reset flow.
-   Clear validation and errors.

### B. Dashboard

-   Summary cards.
-   Today's timetable.
-   Current class highlighted.
-   Pending attendance red.
-   Next class.
-   Quick actions.
-   Recent activity based on actual audit/event data.

### C. Timetable

-   Day/week/list views.
-   Filter controls.
-   Current class.
-   Pending/completed attendance.
-   Class details drawer/modal.
-   Take attendance button.

### D. Attendance

-   Class meeting details.
-   Roster.
-   Present/absent/optional statuses.
-   Search.
-   Counts.
-   Save and submit.
-   Saved confirmation.
-   Correction history where permitted.

### E. Student Search

-   Search box.
-   Filter by semester, batch, department, course, section.
-   Paginated result table.
-   Student detail action.

### F. Student Profile

-   Profile header.
-   Semester selector/history.
-   Subject records.
-   Attendance summary.
-   Academic details.

### G. Excel Import

-   Upload.
-   Worksheet selection.
-   Column mapping.
-   Preview.
-   Validation errors.
-   Duplicate review.
-   Import mode.
-   Confirmation.
-   Result summary.
-   Download template/error file.

### H. Reports

-   Report type.
-   Filters.
-   Preview.
-   Export PDF/Excel.

### I. Admin

-   Faculty management.
-   Course/subject/section setup.
-   Semester setup.
-   Timetable setup.
-   Assignments.
-   Import history.
-   Audit log.

------------------------------------------------------------------------

## 17. Seed Data and Demo Mode

Create a development seed script using synthetic data: - One admin. -
Two or three faculty users. - A few departments/programs. - Multiple
semesters. - Several subjects and sections. - A small roster of fake
students. - Multiple class meetings across a week. - One class currently
in progress (only if the demo clock supports it; otherwise clearly label
it as demo data). - One pending attendance session. - One submitted
attendance session. - Previous semester academic records.

Do not use actual SASTRA student/faculty identities or real student
records. Use clearly synthetic names and IDs.

Document how to reset the demo database. Demo credentials may be
documented only for local development and must not be enabled in
production.

------------------------------------------------------------------------

## 18. Testing Requirements

Write tests for at least:

### Authentication/permissions

-   Faculty can log in.
-   Invalid credentials are rejected.
-   Inactive user cannot log in.
-   Faculty cannot access unassigned section/subject.
-   Admin-only route is rejected for faculty.
-   No student login route exists.

### Excel import

-   Valid workbook imports.
-   Header mapping works.
-   Missing required columns are rejected.
-   Duplicate student IDs are detected.
-   Leading-zero IDs are preserved.
-   Invalid semester/section is reported.
-   Existing records are not silently overwritten.
-   Import transaction rolls back on failure.
-   Import summary counts are correct.

### Attendance

-   Attendance starts unmarked.
-   Missing attendance is red/pending for the correct class meeting.
-   Future class is upcoming, not falsely pending.
-   Current class gets current-class highlight.
-   Submitted attendance changes status.
-   Duplicate submission is prevented.
-   Unmarked roster prevents submission unless an authorized exception
    is used.
-   Faculty cannot submit attendance for unassigned class.
-   Corrections require permission/reason and create audit log.
-   Cancelled class does not require attendance.

### Academic records

-   One student can have multiple semester enrollments.
-   Semester history does not overwrite.
-   Student search and filters work.
-   Missing values are not displayed as zero.

### UI

-   Responsive layout.
-   Loading/empty/error states.
-   Accessible labels and keyboard navigation.
-   Buttons and forms have real behavior.
-   No broken routes or console errors.

------------------------------------------------------------------------

## 19. Acceptance Criteria

The app is not complete until the following end-to-end workflow works:

1.  Admin logs in.
2.  Admin creates/activates a faculty account.
3.  Admin configures academic year, semester, course, subject, section,
    and faculty assignment.
4.  Faculty logs in.
5.  Faculty uploads an Excel workbook.
6.  Faculty selects the correct sheet and maps columns.
7.  Faculty previews valid/invalid rows and duplicate handling.
8.  Faculty confirms import.
9.  Student profiles and semester/section enrollments are saved
    correctly.
10. Faculty sees assigned courses and classes on dashboard/timetable.
11. Current class is highlighted when its schedule is active.
12. Class meeting with missing attendance is clearly red and labeled
    pending/not taken.
13. Faculty opens attendance and marks each student.
14. Faculty submits attendance.
15. Dashboard/timetable updates to attendance taken.
16. Faculty can search a student and open current semester records.
17. Faculty can view previous semester history without overwriting it.
18. Faculty can export only authorized records.
19. Unauthorized access is rejected by the backend.
20. Tests and setup instructions are documented.

------------------------------------------------------------------------

## 20. Deliverables

Create: - Working frontend. - Working backend/API. - PostgreSQL schema
and migrations. - Seed/demo data. - Excel import/template and validation
flow. - Timetable and class meeting system. - Attendance workflow. -
Student search and semester history. - Reports and exports. -
Authentication and role permissions. - Automated tests. -
`.env.example`. - `README.md` with setup, run, migrate, seed, test, and
deployment instructions. - A concise implementation summary listing
completed features, test results, known limitations, and exact commands
to run the app.

------------------------------------------------------------------------

## 21. Execution Instructions for Antigravity

Proceed in this order:

1.  Inspect workspace and report existing stack.
2.  Create a concise implementation plan and identify dependencies.
3.  Build database schema and migrations.
4.  Implement authentication and backend permission middleware.
5.  Implement Excel parsing, mapping, validation, preview, and
    transactional import.
6.  Implement semester/student enrollment and academic history.
7.  Implement faculty assignments and timetable/class sessions.
8.  Implement dashboard status logic and red attendance-pending
    indicators.
9.  Implement attendance marking, submission, correction, and audit
    trail.
10. Implement search, reports, and exports.
11. Build and polish the frontend pages.
12. Add seed data and tests.
13. Run checks and fix errors.
14. Update README and report what is genuinely working.

**Do not stop after step 2. Continue building the application.**

### Final instruction

Prioritize correctness, secure faculty-only access, reliable Excel
import, accurate timetable status, and attendance persistence over
decorative UI. Keep the design professional and aligned with SASTRA
Deemed University, but never invent official branding assets or
institutional policies. Where a policy-specific rule is unknown, make it
configurable and document the default.
