-- Phase 10: who can see what, for every table and every kind of user, on one realistic day.
-- The expected numbers are worked out from the rules in docs/SCHEMA.md §11 (restated below as
-- plain SQL, run as the database owner), then compared with what each user really sees.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(42);

-- People: admin, two staff (S1 rides + collects for Nena, S2 collects for Jun), one staff whose
-- login was turned off, Nena and Jun (stores), and a login with no profile.
insert into auth.users (id, email) values
  ('a0000000-0000-4000-8000-00000000000a', 'admin@test'),
  ('b0000000-0000-4000-8000-000000000001', 's1@test'),
  ('b0000000-0000-4000-8000-000000000002', 's2@test'),
  ('b0000000-0000-4000-8000-000000000003', 's3@test'),
  ('c0000000-0000-4000-8000-000000000001', 'nena@test'),
  ('c0000000-0000-4000-8000-000000000002', 'jun@test'),
  ('d0000000-0000-4000-8000-000000000001', 'nobody@test');
insert into public.profiles (id, role, full_name, mobile, is_active) values
  ('a0000000-0000-4000-8000-00000000000a', 'admin', 'Admin', '+639170000001', true),
  ('b0000000-0000-4000-8000-000000000001', 'staff', 'S1', '+639170000002', true),
  ('b0000000-0000-4000-8000-000000000002', 'staff', 'S2', '+639170000003', true),
  ('b0000000-0000-4000-8000-000000000003', 'staff', 'S3 (turned off)', '+639170000004', true),
  ('c0000000-0000-4000-8000-000000000001', 'partner', 'Nena', '+639171110001', true),
  ('c0000000-0000-4000-8000-000000000002', 'partner', 'Jun', '+639171110002', true);
update public.partners set profile_id = 'c0000000-0000-4000-8000-000000000001',
  assigned_collector_id = 'b0000000-0000-4000-8000-000000000001' where id = '30000000-0000-4000-8000-000000000001';
update public.partners set profile_id = 'c0000000-0000-4000-8000-000000000002',
  assigned_collector_id = 'b0000000-0000-4000-8000-000000000002' where id = '30000000-0000-4000-8000-000000000002';

-- The day: stock in; Nena orders, S1 delivers (cash ₱380); Jun orders (still pending) and sends
-- GCash; collection tasks for Nena (S1), Jun (S2) and Mely (S3); S2 marks Jun "store closed";
-- admin takes S1's cash; a repair log, phones, an SMS.
set local role authenticated;
set local request.jwt.claims to '{"sub":"a0000000-0000-4000-8000-00000000000a","role":"authenticated"}';
do $$ begin perform public.record_stock_in('Supplier', null, public.today_ph(), null,
  '[{"product_id":"20000000-0000-4000-8000-000000000001","qty":10,"unit_cost_centavos":29000,"batch_no":"B1","expiry_date":"2027-06-30"}]',
  gen_random_uuid()); end $$;
set local request.jwt.claims to '{"sub":"c0000000-0000-4000-8000-000000000001","role":"authenticated"}';
do $$ begin perform set_config('t.o1', public.place_order('[{"product_id":"20000000-0000-4000-8000-000000000001","qty":1}]',
  null, null, gen_random_uuid()) ->> 'order_id', true); end $$;
set local request.jwt.claims to '{"sub":"a0000000-0000-4000-8000-00000000000a","role":"authenticated"}';
do $$ declare o uuid := current_setting('t.o1')::uuid; begin
  perform public.confirm_order(o, gen_random_uuid());
  perform public.pack_order(o, gen_random_uuid());
  perform public.assign_rider(o, 'b0000000-0000-4000-8000-000000000001', public.today_ph(), gen_random_uuid());
  perform public.dispatch_order(o, gen_random_uuid());
end $$;
set local request.jwt.claims to '{"sub":"b0000000-0000-4000-8000-000000000001","role":"authenticated"}';
do $$ begin perform public.complete_delivery(current_setting('t.o1')::uuid, 'Nena', current_setting('t.o1') || '/p.jpg',
  null, null, null, now(), '{"method":"cash","amount_centavos":38000}', gen_random_uuid()); end $$;
set local request.jwt.claims to '{"sub":"c0000000-0000-4000-8000-000000000002","role":"authenticated"}';
do $$ begin
  perform public.place_order('[{"product_id":"20000000-0000-4000-8000-000000000001","qty":2}]', null, null, gen_random_uuid());
  perform public.record_payment(null, 'gcash', 10000, 'JUNREF123456', '30000000-0000-4000-8000-000000000002/g.jpg',
    null, null, gen_random_uuid());
end $$;
reset role;
insert into public.collection_tasks (partner_id, collector_id, task_date, due_amount_centavos) values
  ('30000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000001', public.today_ph(), 1000),
  ('30000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000002', public.today_ph(), 1000),
  ('30000000-0000-4000-8000-000000000003', 'b0000000-0000-4000-8000-000000000003', public.today_ph(), 1000);
set local role authenticated;
set local request.jwt.claims to '{"sub":"b0000000-0000-4000-8000-000000000002","role":"authenticated"}';
do $$ begin perform public.complete_collection_task(
  (select id from public.collection_tasks where partner_id = '30000000-0000-4000-8000-000000000002'),
  'not_collected', null, 'store_closed', null, null, now(), gen_random_uuid()); end $$;
set local request.jwt.claims to '{"sub":"a0000000-0000-4000-8000-00000000000a","role":"authenticated"}';
do $$ begin perform public.record_remittance('b0000000-0000-4000-8000-000000000001', 38000, 38000, null, gen_random_uuid()); end $$;
reset role;
insert into public.machine_maintenance_logs (machine_id, issue) values ('40000000-0000-4000-8000-000000000001', 'Noisy');
insert into public.push_subscriptions (profile_id, endpoint, p256dh, auth) values
  ('c0000000-0000-4000-8000-000000000001', 'https://push.example/n', 'k', 'a'),
  ('c0000000-0000-4000-8000-000000000002', 'https://push.example/j', 'k', 'a'),
  ('a0000000-0000-4000-8000-00000000000a', 'https://push.example/a', 'k', 'a');
-- Notifications are made at commit; fire them now.
set constraints all immediate;
set constraints all deferred;
insert into public.sms_messages (to_mobile, body, provider) values ('+639171110001', 'Hi', 'console');
update public.profiles set is_active = false where id = 'b0000000-0000-4000-8000-000000000003';

-- ---------------------------------------------------------------------------------------------
-- Expected rows per (user, table), from the rules.
-- ---------------------------------------------------------------------------------------------
create temp table who (uid uuid, label text);
insert into who values
  ('a0000000-0000-4000-8000-00000000000a', 'admin'),
  ('b0000000-0000-4000-8000-000000000001', 'S1'),
  ('b0000000-0000-4000-8000-000000000002', 'S2'),
  ('b0000000-0000-4000-8000-000000000003', 'S3 off'),
  ('c0000000-0000-4000-8000-000000000001', 'Nena'),
  ('c0000000-0000-4000-8000-000000000002', 'Jun'),
  ('d0000000-0000-4000-8000-000000000001', 'no profile');

create temp table rule (tbl text, expected_sql text);
-- In expected_sql: :me = the user's id, :role = their role if active, :store = their store.
insert into rule values
  -- Own profile stays readable after the login is turned off (the app shows "account turned off").
  ('profiles',            $$select count(*) from public.profiles where :role = 'admin' or id = :me$$),
  ('partners',            $$select count(*) from public.partners pa where :role = 'admin' or pa.id = :store
                             or (:role = 'staff' and (pa.assigned_collector_id = :me
                                 or exists (select 1 from public.orders o where o.partner_id = pa.id and o.rider_id = :me
                                            and (o.status in ('confirmed','packed','out_for_delivery') or o.delivery_date = public.today_ph()))
                                 or exists (select 1 from public.collection_tasks t where t.partner_id = pa.id and t.collector_id = :me
                                            and (t.status = 'pending' or t.task_date = public.today_ph()))))$$),
  ('routes',              $$select count(*) from public.routes where :role in ('admin', 'staff')$$),
  ('products',            $$select count(*) from public.products where :role in ('admin', 'staff') or (is_active and :store is not null)$$),
  ('product_costs',       $$select count(*) from public.product_costs where :role = 'admin'$$),
  ('partner_prices',      $$select count(*) from public.partner_prices where :role = 'admin' or partner_id = :store$$),
  ('machines',            $$select count(*) from public.machines where :role = 'admin'$$),
  ('machine_assignments', $$select count(*) from public.machine_assignments where :role = 'admin'$$),
  ('machine_maintenance_logs', $$select count(*) from public.machine_maintenance_logs where :role = 'admin'$$),
  ('stock_ins',           $$select count(*) from public.stock_ins where :role = 'admin'$$),
  ('stock_in_items',      $$select count(*) from public.stock_in_items where :role = 'admin'$$),
  ('inventory_movements', $$select count(*) from public.inventory_movements where :role = 'admin'$$),
  ('orders',              $$select count(*) from public.orders where :role = 'admin' or partner_id = :store or (:role = 'staff' and rider_id = :me)$$),
  ('order_items',         $$select count(*) from public.order_items i join public.orders o on o.id = i.order_id
                             where :role = 'admin' or o.partner_id = :store or (:role = 'staff' and o.rider_id = :me)$$),
  ('order_item_costs',    $$select count(*) from public.order_item_costs where :role = 'admin'$$),
  ('deliveries',          $$select count(*) from public.deliveries d join public.orders o on o.id = d.order_id
                             where :role = 'admin' or o.partner_id = :store or (:role = 'staff' and o.rider_id = :me)$$),
  ('ledger_entries',      $$select count(*) from public.ledger_entries where :role = 'admin' or partner_id = :store$$),
  ('payments',            $$select count(*) from public.payments where :role = 'admin' or partner_id = :store
                             or (:role = 'staff' and (collected_by = :me or recorded_by = :me))$$),
  ('collection_tasks',    $$select count(*) from public.collection_tasks where :role = 'admin' or (:role = 'staff' and collector_id = :me)$$),
  ('remittances',         $$select count(*) from public.remittances where :role = 'admin' or (:role = 'staff' and staff_id = :me)$$),
  ('audit_log',           $$select count(*) from public.audit_log where :role = 'admin'$$),
  ('notifications',       $$select count(*) from public.notifications where recipient_id = :me$$),
  ('push_subscriptions',  $$select count(*) from public.push_subscriptions where profile_id = :me$$),
  ('sms_messages',        $$select count(*) from public.sms_messages where :role = 'admin'$$),
  ('app_settings',        $$select count(*) from public.app_settings where :role is not null$$),
  ('v_stock_levels',      $$select count(*) from public.products where :role = 'admin'$$);

create temp table matrix (label text, tbl text, expected int, actual int);
insert into matrix (label, tbl, expected)
select w.label, r.tbl, null from who w cross join rule r;

do $$
declare
  w record; r record; v_role text; v_store uuid; v_sql text; v_n int;
begin
  for w in select * from who loop
    select p.role::text into v_role from public.profiles p where p.id = w.uid and p.is_active;
    select pa.id into v_store from public.partners pa join public.profiles p on p.id = pa.profile_id
     where pa.profile_id = w.uid and p.is_active and p.role = 'partner';
    for r in select * from rule loop
      v_sql := replace(replace(replace(r.expected_sql, ':me', quote_nullable(w.uid) || '::uuid'),
                 ':role', quote_nullable(v_role) || '::text'), ':store', quote_nullable(v_store) || '::uuid');
      execute v_sql into v_n;
      update matrix set expected = v_n where label = w.label and tbl = r.tbl;
    end loop;
  end loop;
end $$;

grant select, update on pg_temp.matrix to authenticated;
grant select on pg_temp.who to authenticated;

-- What each user really sees (through RLS).
do $$
declare w record; t record; v_n int;
begin
  for w in select * from who loop
    perform set_config('request.jwt.claims', json_build_object('sub', w.uid, 'role', 'authenticated')::text, true);
    for t in select distinct tbl from matrix loop
      execute 'set local role authenticated';
      execute format('select count(*) from public.%I', t.tbl) into v_n;
      execute 'reset role';
      update matrix set actual = v_n where label = w.label and tbl = t.tbl;
    end loop;
  end loop;
end $$;

-- Sanity: the day has something in every table that matters, so zeros mean "hidden", not "empty".
select is(
  (select coalesce(string_agg(tbl, ', '), '') from matrix where label = 'admin' and expected = 0), '',
  'admin is expected to see rows in every table (test data covers them all)');

-- One check per table: every user sees exactly what the rules say.
select is(
  (select coalesce(string_agg(label || ' sees ' || actual || ' (should be ' || expected || ')', '; '), '')
     from matrix m where m.tbl = r.tbl and m.actual is distinct from m.expected),
  '', 'RLS matrix: ' || r.tbl)
from rule r order by r.tbl;

-- A few cells spelled out, so a wrong rule above cannot hide a leak.
select is((select actual from matrix where label = 'Nena' and tbl = 'orders'), 1, 'Nena sees only her 1 order (not Jun''s)');
select is((select actual from matrix where label = 'S2' and tbl = 'orders'), 0, 'S2 (not the rider) sees no orders');
select is((select actual from matrix where label = 'S3 off' and tbl = 'collection_tasks')
          + (select actual from matrix where label = 'S3 off' and tbl = 'partners')
          + (select actual from matrix where label = 'S3 off' and tbl = 'app_settings'), 0,
  'a turned-off login sees nothing, even its own tasks');
select is((select sum(actual)::int from matrix where label = 'no profile'
            and tbl not in ('notifications', 'push_subscriptions')), 0, 'a login with no profile sees nothing');
select is((select sum(actual)::int from matrix where label in ('S1', 'S2', 'Nena', 'Jun')
            and tbl in ('product_costs', 'order_item_costs', 'stock_in_items', 'inventory_movements', 'audit_log', 'sms_messages')), 0,
  'cost prices, stock, audit and SMS: admin only');
select is((select actual from matrix where label = 'S1' and tbl = 'payments'), 1, 'S1 sees the cash they took, not Jun''s GCash');
select is((select actual from matrix where label = 'S2' and tbl = 'partners'), 1, 'S2 sees only Jun''s store');

-- Writes that must not get through.
set local role authenticated;
set local request.jwt.claims to '{"sub":"c0000000-0000-4000-8000-000000000001","role":"authenticated"}';
update public.partners set store_name = 'Hacked' where id = '30000000-0000-4000-8000-000000000002';
update public.partners set store_name = 'Mine now' where id = '30000000-0000-4000-8000-000000000001';
update public.notifications set read_at = now() where recipient_id = 'a0000000-0000-4000-8000-00000000000a';
select throws_ok($$insert into public.push_subscriptions (profile_id, endpoint, p256dh, auth)
  values ('c0000000-0000-4000-8000-000000000002', 'https://push.example/x', 'k', 'a')$$,
  '42501', null, 'Nena cannot add a phone to Jun''s account');
select throws_ok($$update public.orders set total_centavos = 1$$, '42501', null, 'Nena cannot change an order directly');
select throws_ok(format('select public.get_statement(%L, public.today_ph() - 30, public.today_ph())',
  '30000000-0000-4000-8000-000000000002'), null, null, 'Nena cannot read Jun''s statement');
select throws_ok(format('select public.cancel_order(%L, null, gen_random_uuid())',
  (select id from public.orders where partner_id = '30000000-0000-4000-8000-000000000002' limit 1)),
  null, null, 'Nena cannot cancel Jun''s order');

set local request.jwt.claims to '{"sub":"b0000000-0000-4000-8000-000000000002","role":"authenticated"}';
update public.collection_tasks set collector_id = 'b0000000-0000-4000-8000-000000000002';
select throws_ok(format('select public.complete_collection_task(%L, ''not_collected'', null, ''no_cash'', null, null, now(), gen_random_uuid())',
  (select id from public.collection_tasks where partner_id = '30000000-0000-4000-8000-000000000001')),
  null, null, 'S2 cannot complete S1''s collection');
reset role;

select is((select count(*)::int from public.partners where store_name in ('Hacked', 'Mine now')), 0,
  'stores cannot rename any store (theirs or another)');
select is((select count(*)::int from public.notifications where recipient_id = 'a0000000-0000-4000-8000-00000000000a' and read_at is not null), 0,
  'Nena cannot mark the admin''s notifications read');
select is((select count(*)::int from public.collection_tasks where collector_id = 'b0000000-0000-4000-8000-000000000002'), 1,
  'staff cannot reassign collection tasks');

select * from finish();
rollback;
