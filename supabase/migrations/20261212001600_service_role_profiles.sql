-- Go-live fix: the server key (service_role) must be able to look up and add profile rows.
--
-- New Supabase projects no longer give service_role read/write on tables the migrations create
-- (it only gets REFERENCES / TRIGGER / TRUNCATE; older projects and the old local test stub gave
-- it everything). The app itself never needs that: it only uses the server key for the PIN-lockout
-- and notification-dispatch functions, which are granted to service_role explicitly.
-- But `npm run user:create` (how the first admin is made) looks up the mobile number in
-- profiles and inserts the new profile with the server key, so it needs exactly these two.
grant select, insert on public.profiles to service_role;
