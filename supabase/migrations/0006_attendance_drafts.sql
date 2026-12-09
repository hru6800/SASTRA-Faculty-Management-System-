CREATE TABLE attendance_drafts (
  class_session_id uuid PRIMARY KEY REFERENCES class_sessions(id) ON DELETE CASCADE,
  marks jsonb NOT NULL,
  revision integer NOT NULL CHECK (revision > 0)
);
