-- Ratings and matches move from each browser's localStorage into the
-- database, so what a coach records is visible to the administrator (and on
-- every other device). Run once in the Supabase SQL Editor. Safe to run more
-- than once.
--
-- Both tables already exist (schema_dashboard.sql); this adds the columns the
-- dashboard screens use.

-- ── Ratings ──────────────────────────────────────────────────────────────────
alter table ratings add column if not exists recorded_by text not null default '';
alter table ratings add column if not exists created_at  timestamptz not null default now();
create index if not exists idx_ratings_session_date on ratings (session_date);

-- ── Matches ──────────────────────────────────────────────────────────────────
alter table matches add column if not exists kickoff_time     text    not null default '';
alter table matches add column if not exists home_away        text    not null default 'home';
alter table matches add column if not exists score_us         int     not null default 0;
alter table matches add column if not exists score_them       int     not null default 0;
alter table matches add column if not exists opp_goal_minutes jsonb   not null default '[]';
alter table matches add column if not exists live_started_at  timestamptz;
alter table matches add column if not exists created_by       text    not null default '';
alter table matches add column if not exists created_at       timestamptz not null default now();
do $$ begin
  alter table matches add constraint matches_home_away_check check (home_away in ('home', 'away'));
exception when duplicate_object then null; end $$;
create index if not exists idx_matches_date on matches (date);
