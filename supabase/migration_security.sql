-- Security hardening (December 2026). Safe to run more than once.

-- 1. Shared attempt counters for sign-in, password reset and the enquiry form.
--    Before, each server instance kept its own counters in memory, so limits
--    reset on every cold start. Only the server (service role) touches this.
create table if not exists rate_limits (
  key      text primary key,
  count    integer not null,
  reset_at timestamptz not null
);
alter table rate_limits enable row level security;

create or replace function hit_rate_limit(p_key text, p_window_seconds integer)
returns integer language plpgsql security definer set search_path = public as $$
declare c integer;
begin
  insert into rate_limits as r (key, count, reset_at)
  values (p_key, 1, now() + make_interval(secs => p_window_seconds))
  on conflict (key) do update set
    count    = case when r.reset_at < now() then 1 else r.count + 1 end,
    reset_at = case when r.reset_at < now() then now() + make_interval(secs => p_window_seconds) else r.reset_at end
  returning r.count into c;
  -- Housekeeping: drop long-expired counters now and then.
  if random() < 0.01 then delete from rate_limits where reset_at < now() - interval '1 day'; end if;
  return c;
end $$;
revoke all on function hit_rate_limit(text, integer) from public, anon, authenticated;

-- 2. Enquiries now go through the website's server (/api/inquiry), which
--    checks lengths, filters bots and limits how often one visitor can send.
--    The public key may no longer insert rows directly.
drop policy if exists "Public can submit enrollment_inquiries" on enrollment_inquiries;
do $$ declare p record; begin
  for p in select policyname from pg_policies where tablename = 'enrollment_inquiries' and cmd = 'INSERT' loop
    execute format('drop policy %I on enrollment_inquiries', p.policyname);
  end loop;
end $$;
