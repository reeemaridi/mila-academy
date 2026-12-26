-- Training schedule (December 2026). Safe to run more than once.
-- One row per training session. A weekly repeat is saved as one row per week
-- sharing a series_id, so a single week can be moved or cancelled on its own.
-- Times are Lebanon local time (Asia/Beirut), as the coaches write them.
create table if not exists training_sessions (
  id          uuid primary key default gen_random_uuid(),
  series_id   uuid,
  team_id     uuid not null references teams(id) on delete cascade,
  coach_id    uuid references coaches(id) on delete set null,
  date        date not null,
  start_time  text not null check (start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  end_time    text not null check (end_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  location    text not null default '' check (length(location) <= 200),
  notes       text not null default '' check (length(notes) <= 1000),
  cancelled   boolean not null default false,
  created_by  text not null default '',
  created_at  timestamptz not null default now(),
  check (end_time > start_time)
);
create index if not exists training_sessions_date_idx on training_sessions (date);
create index if not exists training_sessions_team_idx on training_sessions (team_id, date);
create index if not exists training_sessions_series_idx on training_sessions (series_id);
-- Only the website's server reads and writes this table.
alter table training_sessions enable row level security;
