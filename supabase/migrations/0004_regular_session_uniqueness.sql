-- Moved meetings keep their source rule. Only the regular occurrence owns its date.
CREATE UNIQUE INDEX IF NOT EXISTS class_sessions_regular_entry_date_uniq
  ON class_sessions(timetable_entry_id, session_date)
  WHERE session_kind = 'REGULAR';
