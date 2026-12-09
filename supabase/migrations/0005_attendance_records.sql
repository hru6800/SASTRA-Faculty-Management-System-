ALTER TABLE attendance_sessions ADD COLUMN request_key uuid, ADD COLUMN request_hash text;
CREATE TABLE attendance_records (
 attendance_session_id uuid NOT NULL REFERENCES attendance_sessions(id) ON DELETE CASCADE,
 student_id uuid NOT NULL REFERENCES students(id) ON DELETE RESTRICT,
 status text NOT NULL CHECK (status IN ('UNMARKED','PRESENT','ABSENT','LATE','EXCUSED')),
 PRIMARY KEY (attendance_session_id,student_id)
);
