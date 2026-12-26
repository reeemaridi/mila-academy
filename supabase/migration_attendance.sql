-- Attendance moves from each browser's localStorage into the database, so a
-- session a coach records is visible to the administrator (and on every other
-- device). Run once in the Supabase SQL Editor. Safe to run more than once.
--
-- attendance_records already exists (schema_dashboard.sql); this adds who
-- recorded each row and when, and makes one student have at most one status
-- per day.
alter table attendance_records add column if not exists recorded_by text not null default '';
alter table attendance_records add column if not exists recorded_at timestamptz not null default now();

-- If the same student was somehow recorded twice on one day, keep the latest.
delete from attendance_records a
using attendance_records b
where a.student_id = b.student_id
  and a.session_date = b.session_date
  and a.recorded_at < b.recorded_at;

create unique index if not exists attendance_student_day_key on attendance_records (student_id, session_date);
create index if not exists idx_attendance_session_date on attendance_records (session_date);
create index if not exists idx_attendance_team_id on attendance_records (team_id);
