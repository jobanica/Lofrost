-- Phase 10: schema-wide safety rules (they also catch future tables/functions that forget one)
-- and the audit trail of a real delivery.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(36);

-- ---------------------------------------------------------------------------------------------
-- Schema-wide rules
-- ---------------------------------------------------------------------------------------------
select is(
  (select coalesce(string_agg(c.relname, ', '), '') from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and not c.relrowsecurity),
  '', 'RLS is on for every table');

select is(
  (select coalesce(string_agg(p.oid::regprocedure::text, ', '), '') from pg_proc p
    where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)
      and has_function_privilege('anon', p.oid, 'EXECUTE')),
  '', 'logged-out visitors (anon) can run no LOFROST function');

select is(
  (select coalesce(string_agg(p.oid::regprocedure::text, ', '), '') from pg_proc p
    where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace) and p.prosecdef
      and not coalesce('search_path=""' = any (p.proconfig), false)),
  '', 'every SECURITY DEFINER function has search_path = ''''');

select is(
  (select coalesce(string_agg(p.oid::regprocedure::text, ', '), '') from pg_proc p
    where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace) and p.prokind = 'f'
      and p.proconfig is null),
  '', 'every function pins its search_path');

select is(
  (select coalesce(string_agg(c.relname, ', ' order by c.relname), '') from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
      and not exists (select 1 from pg_trigger t where t.tgrelid = c.oid and t.tgname = 'audit_row_change')),
  'audit_log, auth_login_attempts, idempotency_keys, notifications, push_subscriptions, routes, sms_messages',
  'every money / stock / master-data table has the audit trigger (only these do not)');

select is(
  (select count(*)::int from pg_trigger t
    where t.tgrelid in ('public.ledger_entries'::regclass, 'public.inventory_movements'::regclass, 'public.audit_log'::regclass)
      and t.tgname in ('forbid_update_delete', 'forbid_truncate')),
  6, 'ledger, stock log and audit log refuse UPDATE, DELETE and TRUNCATE');

select is(
  (select coalesce(string_agg(table_name || '.' || column_name, ', '), '') from information_schema.columns
    where table_schema = 'public' and column_name like '%centavos%' and data_type <> 'bigint'),
  '', 'every *_centavos column is bigint');

select is(
  (select coalesce(string_agg(table_name || '.' || column_name, ', '), '') from information_schema.columns
    where table_schema = 'public' and data_type in ('real', 'double precision', 'money')),
  '', 'no float or money-type columns');

select is(
  (select count(*)::int from information_schema.role_table_grants
    where grantee in ('anon', 'PUBLIC') and table_schema in ('public', 'private')),
  0, 'anon has no table privileges');

select is(
  (select coalesce(string_agg(t || ':' || priv, ', '), '') from
     unnest(array['ledger_entries', 'payments', 'inventory_movements', 'orders', 'order_items', 'deliveries',
                  'remittances', 'stock_ins', 'stock_in_items', 'order_item_costs', 'product_costs', 'products',
                  'audit_log', 'idempotency_keys', 'machine_assignments']) t,
     unnest(array['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) priv
   where has_table_privilege('authenticated', 'public.' || t, priv)),
  '', 'logged-in users cannot write money / stock / audit tables directly (functions only)');

select is(
  (select coalesce(string_agg(column_name, ', ' order by column_name), '') from information_schema.column_privileges
    where grantee = 'authenticated' and table_schema = 'public' and table_name = 'collection_tasks' and privilege_type = 'UPDATE'),
  'collector_id', 'collection tasks: only the collector can be changed directly (admin assign)');

select ok(
  not has_column_privilege('authenticated', 'public.partners', 'id', 'UPDATE')
  and not has_column_privilege('authenticated', 'public.partners', 'created_at', 'UPDATE')
  and not has_column_privilege('authenticated', 'public.partners', 'credit_limit_centavos', 'UPDATE')
  and has_column_privilege('authenticated', 'public.partners', 'store_name', 'UPDATE'),
  'partners: id, created_at and the (unused) credit limit cannot be changed from the app');

select ok(
  not has_column_privilege('authenticated', 'public.machine_maintenance_logs', 'created_by', 'UPDATE')
  and not has_column_privilege('authenticated', 'public.routes', 'id', 'UPDATE')
  and not has_column_privilege('authenticated', 'public.partner_prices', 'created_at', 'UPDATE'),
  'repair logs, routes, special prices: record id / created by / created at are fixed');

select is(
  (select coalesce(string_agg(c.relname, ', '), '') from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'v'
      and not coalesce('security_invoker=true' = any (c.reloptions), false)),
  '', 'every view runs with the caller''s rights (RLS applies)');

select ok(not has_schema_privilege('anon', 'private', 'USAGE'), 'anon cannot see the private schema');

-- Rule 8 (idempotent submits): every function that changes data takes p_idempotency_key, except
-- these, which are safe to repeat by design (saved by id, "already assigned" refusals, once-a-day
-- jobs, login bookkeeping, phone/SMS bookkeeping). A new one must be added here on purpose.
select is(
  (select coalesce(string_agg(p.proname, ', ' order by p.proname), '') from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.provolatile = 'v'
      and p.prorettype <> 'trigger'::regtype
      and not ('p_idempotency_key' = any (coalesce(p.proargnames, '{}')))),
  'admin_create_profile, admin_save_product, admin_set_product_active, admin_update_profile, assign_machine, '
  || 'auth_clear_lockout, auth_record_login_result, claim_outgoing_notifications, end_machine_assignment, '
  || 'generate_collection_tasks, log_sms, remove_push_subscription, save_push_subscription, '
  || 'send_balance_reminders, set_machine_status',
  'every money / stock action takes an idempotency key (the rest are reviewed exceptions)');

-- ---------------------------------------------------------------------------------------------
-- Audit trail of a real delivery (who, what, when, before/after)
-- ---------------------------------------------------------------------------------------------
insert into auth.users (id, email) values
  ('a0000000-0000-4000-8000-00000000000a', 'admin@test'),
  ('b0000000-0000-4000-8000-00000000000b', 'rider@test');
insert into public.profiles (id, role, full_name, mobile) values
  ('a0000000-0000-4000-8000-00000000000a', 'admin', 'Admin', '+639170000001'),
  ('b0000000-0000-4000-8000-00000000000b', 'staff', 'Pedro Rider', '+639170000002');

set local role authenticated;
set local request.jwt.claims to '{"sub":"a0000000-0000-4000-8000-00000000000a","role":"authenticated"}';
do $$
declare v_order uuid;
begin
  perform public.record_stock_in('Supplier', null, public.today_ph(), null,
    '[{"product_id":"20000000-0000-4000-8000-000000000001","qty":5,"unit_cost_centavos":29000,"batch_no":"B1","expiry_date":"2027-06-30"}]',
    gen_random_uuid());
  v_order := (public.place_order('[{"product_id":"20000000-0000-4000-8000-000000000001","qty":1}]', null,
    '30000000-0000-4000-8000-000000000001', gen_random_uuid()) ->> 'order_id')::uuid;
  perform public.confirm_order(v_order, gen_random_uuid());
  perform public.pack_order(v_order, gen_random_uuid());
  perform public.assign_rider(v_order, 'b0000000-0000-4000-8000-00000000000b', public.today_ph(), gen_random_uuid());
  perform public.dispatch_order(v_order, gen_random_uuid());
  perform set_config('t.order', v_order::text, true);
end $$;

set local request.jwt.claims to '{"sub":"b0000000-0000-4000-8000-00000000000b","role":"authenticated"}';
do $$ begin
  perform public.complete_delivery(current_setting('t.order')::uuid, 'Nena', current_setting('t.order') || '/p.jpg',
    null, null, null, now(), '{"method":"cash","amount_centavos":38000}', gen_random_uuid());
end $$;
reset role;

select is(
  (select count(*)::int from public.audit_log
    where table_name = 'inventory_movements' and action = 'INSERT' and actor_id = 'a0000000-0000-4000-8000-00000000000a'
      and actor_role = 'admin' and (new_data ->> 'order_id') = current_setting('t.order')),
  1, 'stock out at dispatch: audited with the admin as actor');

select is(
  (select actor_role || ' ' || (old_data ->> 'status') || '→' || (new_data ->> 'status') from public.audit_log
    where table_name = 'orders' and record_id = current_setting('t.order') and new_data ->> 'status' = 'delivered'),
  'staff out_for_delivery→delivered', 'order delivered: audited with the rider, before and after');

select is(
  (select string_agg(new_data ->> 'entry_type', ',' order by id) from public.audit_log
    where table_name = 'ledger_entries' and actor_id = 'b0000000-0000-4000-8000-00000000000b'),
  'order_charge,payment', 'ledger charge and cash payment: audited with the rider as actor');

select is(
  (select count(*)::int from public.audit_log
    where table_name in ('payments', 'deliveries') and action = 'INSERT' and actor_id = 'b0000000-0000-4000-8000-00000000000b'),
  2, 'payment and delivery proof: audited with the rider as actor');

select ok(
  (select bool_and(occurred_at is not null and record_id is not null) from public.audit_log),
  'every audit row has a time and a record id');

select is(
  (select count(*)::int from public.audit_log where table_name = 'idempotency_keys'),
  0, 'idempotency bookkeeping is not audited (no noise)');

-- The trail cannot be changed, even by the database owner.
select throws_ok($$update public.audit_log set actor_role = 'x'$$, 'P0001', null, 'audit_log: UPDATE refused');
select throws_ok($$delete from public.audit_log$$, 'P0001', null, 'audit_log: DELETE refused');
select throws_ok($$truncate public.audit_log$$, 'P0001', null, 'audit_log: TRUNCATE refused');
select throws_ok($$update public.ledger_entries set amount_centavos = 1$$, 'P0001', null, 'ledger: UPDATE refused');
select throws_ok($$delete from public.inventory_movements$$, 'P0001', null, 'stock log: DELETE refused');

-- Admin screens that write tables directly.
set local role authenticated;
set local request.jwt.claims to '{"sub":"a0000000-0000-4000-8000-00000000000a","role":"authenticated"}';
insert into public.machine_maintenance_logs (machine_id, issue, created_by)
  values ('40000000-0000-4000-8000-000000000001', 'Noisy motor', 'b0000000-0000-4000-8000-00000000000b');
select is(
  (select created_by::text from public.machine_maintenance_logs where issue = 'Noisy motor'),
  'a0000000-0000-4000-8000-00000000000a', 'repair log "created by" is whoever is logged in');
select throws_ok($$update public.partners set id = gen_random_uuid() where id = '30000000-0000-4000-8000-000000000001'$$,
  '42501', null, 'admin cannot change a store''s record id');
select lives_ok($$update public.partners set notes = 'Gate on the left' where id = '30000000-0000-4000-8000-000000000001'$$,
  'admin can still edit store details');
select is(
  (select actor_role || ' ' || coalesce(old_data ->> 'notes', '') || '→' || (new_data ->> 'notes') from public.audit_log
    where table_name = 'partners' and new_data ->> 'notes' = 'Gate on the left'),
  'admin →Gate on the left', 'store edit audited with before/after');

-- Staff and partners cannot read the audit log.
set local request.jwt.claims to '{"sub":"b0000000-0000-4000-8000-00000000000b","role":"authenticated"}';
select is((select count(*)::int from public.audit_log), 0, 'staff cannot read the audit log');
set local request.jwt.claims to '{"sub":"a0000000-0000-4000-8000-00000000000a","role":"authenticated"}';
select ok((select count(*) from public.audit_log) > 0, 'admin can read the audit log');
reset role;

-- The server key can do only what `npm run user:create` and the dispatcher need: read and add
-- profiles. No other table is readable with it (new Supabase projects grant nothing by default).
select ok(has_table_privilege('service_role', 'public.profiles', 'select')
          and has_table_privilege('service_role', 'public.profiles', 'insert'),
  'server key can look up and add profiles (first admin is created this way)');
select ok(not has_table_privilege('service_role', 'public.profiles', 'update')
          and not has_table_privilege('service_role', 'public.profiles', 'delete'),
  'server key cannot change or delete profiles directly');
select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'v') and c.relname <> 'profiles'
      and has_table_privilege('service_role', c.oid, 'select')),
  0, 'server key reads no other table directly');

select * from finish();
rollback;
