-- LOFROST — housekeeping jobs (pg_cron runs in UTC; PHT = UTC+8, no DST).
-- Business jobs (collection tasks at 06:00 PHT, balance reminders) are added in their own phases.

create or replace function private.purge_housekeeping()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.idempotency_keys where created_at < now() - interval '30 days';
  delete from public.auth_login_attempts
   where coalesce(locked_until, last_failed_at) < now() - interval '1 day';
$$;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    -- 19:00 UTC = 03:00 PHT
    perform cron.schedule('lofrost-purge-housekeeping', '0 19 * * *',
                          'select private.purge_housekeeping()');
  else
    raise notice 'pg_cron not available: housekeeping job not scheduled';
  end if;
end;
$$;
