-- PIN lockout, idempotency helpers, admin account functions, audit actor.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(16);

-- PIN lockout: 5 wrong PINs lock the mobile for 15 minutes ---------------------------------------
select is(public.auth_login_locked_until('+639170000111'), null, 'unknown mobile is not locked');
select is(public.auth_record_login_result('+639170000111', false), null, 'wrong PIN #1: not locked');
select public.auth_record_login_result('+639170000111', false);
select public.auth_record_login_result('+639170000111', false);
select is(public.auth_record_login_result('+639170000111', false), null, 'wrong PIN #4: not locked');
select ok(public.auth_record_login_result('+639170000111', false) > now() + interval '14 minutes',
  'wrong PIN #5: locked for 15 minutes');
select ok(public.auth_login_locked_until('+639170000111') is not null, 'mobile reports as locked');

-- Lock expires -> counter starts over.
update public.auth_login_attempts set locked_until = now() - interval '1 second' where mobile = '+639170000111';
select is(public.auth_login_locked_until('+639170000111'), null, 'expired lock no longer blocks');
select is(public.auth_record_login_result('+639170000111', false), null, 'after expiry, next wrong PIN starts a new count');
select is((select failed_count from public.auth_login_attempts where mobile = '+639170000111'), 1, '... count is 1');

select public.auth_record_login_result('+639170000111', true);
select is((select count(*) from public.auth_login_attempts where mobile = '+639170000111'), 0::bigint,
  'successful login clears the counter');

-- Accounts ---------------------------------------------------------------------------------------
insert into auth.users (id, email) values
  ('a0000000-0000-4000-8000-00000000000a', 'admin@test'),
  ('e0000000-0000-4000-8000-00000000000e', 'new@test');
insert into public.profiles (id, role, full_name, mobile)
values ('a0000000-0000-4000-8000-00000000000a', 'admin', 'Admin', '+639170000001');

set local role authenticated;
set local request.jwt.claims to '{"sub":"a0000000-0000-4000-8000-00000000000a","role":"authenticated"}';

select is(
  (select role from public.admin_create_profile('e0000000-0000-4000-8000-00000000000e', 'staff', ' Pedro Rider ', '+639170000222')),
  'staff'::public.user_role,
  'admin can create a staff profile'
);
select throws_ok(
  $$select public.admin_update_profile('a0000000-0000-4000-8000-00000000000a', 'Admin', false)$$,
  '22023', null, 'admin cannot deactivate themselves'
);
select is(
  (select is_active from public.admin_update_profile('e0000000-0000-4000-8000-00000000000e', 'Pedro Rider', false)),
  false,
  'admin can deactivate another user'
);

-- Idempotency: same key returns the stored result, different action is refused.
select is(private.idem_claim('f0000000-0000-4000-8000-000000000001', 'test_action'), null, 'first claim proceeds');
select private.idem_save('f0000000-0000-4000-8000-000000000001', '{"order_id":"x"}');
select is(private.idem_claim('f0000000-0000-4000-8000-000000000001', 'test_action'), '{"order_id":"x"}'::jsonb,
  'retry with the same key returns the first result');
select throws_ok(
  $$select private.idem_claim('f0000000-0000-4000-8000-000000000001', 'other_action')$$,
  '22023', null, 'a key cannot be reused for a different action'
);

reset role;
select is(
  (select actor_id from public.audit_log where table_name = 'profiles' and record_id = 'e0000000-0000-4000-8000-00000000000e'
   order by id limit 1),
  'a0000000-0000-4000-8000-00000000000a'::uuid,
  'audit log records the admin who created the account'
);

select * from finish();
rollback;
