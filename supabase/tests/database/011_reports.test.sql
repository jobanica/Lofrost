-- Phase 8: dashboard + reports (aging, sales & profit, consumption, inactive stores, collectors).
-- Dates are relative to today_ph(), so the expected numbers do not depend on the day it runs.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(39);

insert into auth.users (id, email) values
  ('a0000000-0000-4000-8000-00000000000a', 'admin@test'),
  ('b0000000-0000-4000-8000-00000000000b', 'pedro@test'),
  ('b0000000-0000-4000-8000-00000000000c', 'maria@test'),
  ('c0000000-0000-4000-8000-000000000002', 'jun@test');
insert into public.profiles (id, role, full_name, mobile) values
  ('a0000000-0000-4000-8000-00000000000a', 'admin', 'Admin', '+639170000001'),
  ('b0000000-0000-4000-8000-00000000000b', 'staff', 'Pedro Rider', '+639170000002'),
  ('b0000000-0000-4000-8000-00000000000c', 'staff', 'Maria Collector', '+639170000003'),
  ('c0000000-0000-4000-8000-000000000002', 'partner', 'Jun', '+639171110002');
update public.partners set profile_id = 'c0000000-0000-4000-8000-000000000002' where id = '30000000-0000-4000-8000-000000000002';
update public.partners set assigned_collector_id = 'b0000000-0000-4000-8000-00000000000c'
 where id in ('30000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000002');
-- A store added 30 days ago that never ordered (only a cancelled order).
insert into public.partners (id, store_name, owner_name, barangay, collection_frequency, collection_anchor_date, created_at)
values ('30000000-0000-4000-8000-000000000009', 'Bago Gallera Store', 'Lito', 'Bago Gallera', 'daily',
        public.today_ph() - 30, now() - interval '30 days');

-- Deliveries (Vanilla 1 pack = ₱380, cost ₱290; Jun special ₱370; cone box ₱225, cost ₱165):
--   Nena  D1 1 Vanilla 40 days ago, D2 2 Vanilla 10 days ago, D3 1 cone box today; paid ₱300 at the office.
--   Jun   D4 1 Vanilla 20 days ago, D5 1 Vanilla 1 day ago — D5's charge corrected away.
--   Mely  D6 2 Vanilla 5 days ago, paid in full in cash at delivery (by Pedro).
set local role authenticated;
set local request.jwt.claims to '{"sub":"a0000000-0000-4000-8000-00000000000a","role":"authenticated"}';
do $$
declare
  d record;
  o uuid;
begin
  perform public.record_stock_in('Supplier', null, public.today_ph(), null,
    '[{"product_id":"20000000-0000-4000-8000-000000000001","qty":50,"unit_cost_centavos":29000,"batch_no":"B1","expiry_date":"2027-06-30"},
      {"product_id":"20000000-0000-4000-8000-000000000004","qty":10,"unit_cost_centavos":16500}]',
    gen_random_uuid());
  for d in select * from (values
      ('d1', '30000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 1, '{"method":"none"}'),
      ('d2', '30000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 2, '{"method":"none"}'),
      ('d3', '30000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000004', 1, '{"method":"none"}'),
      ('d4', '30000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000001', 1, '{"method":"none"}'),
      ('d5', '30000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000001', 1, '{"method":"none"}'),
      ('d6', '30000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000001', 2, '{"method":"cash","amount_centavos":76000}')
    ) v(k, partner, product, qty, pay)
  loop
    o := (public.place_order(jsonb_build_array(jsonb_build_object('product_id', d.product, 'qty', d.qty)),
                             null, d.partner::uuid, gen_random_uuid()) ->> 'order_id')::uuid;
    perform public.confirm_order(o, gen_random_uuid());
    perform public.pack_order(o, gen_random_uuid());
    perform public.assign_rider(o, 'b0000000-0000-4000-8000-00000000000b', public.today_ph(), gen_random_uuid());
    perform public.dispatch_order(o, gen_random_uuid());
    perform public.complete_delivery(o, 'Owner', o || '/p.jpg', null, null, null, now(), d.pay::jsonb, gen_random_uuid());
    perform set_config('t.' || d.k, o::text, true);
  end loop;
  perform public.record_payment('30000000-0000-4000-8000-000000000001', 'cash', 30000, null, null, public.today_ph(), null, gen_random_uuid());
  perform public.reverse_ledger_entry(
    (select id from public.ledger_entries where order_id = current_setting('t.d5')::uuid and entry_type = 'order_charge'),
    'Wrong store', gen_random_uuid());
  -- The new store's only order is cancelled: it still counts as never ordering.
  o := (public.place_order('[{"product_id":"20000000-0000-4000-8000-000000000001","qty":1}]', null,
                           '30000000-0000-4000-8000-000000000009', gen_random_uuid()) ->> 'order_id')::uuid;
  perform public.cancel_order(o, 'Test', gen_random_uuid());
end $$;

-- Move the deliveries back in time (test only: bypasses the append-only triggers).
reset role;
set local session_replication_role = replica;
update public.orders o
   set created_at = o.created_at - make_interval(days => v.days),
       delivered_at = o.delivered_at - make_interval(days => v.days)
  from (values ('d1', 40), ('d2', 10), ('d4', 20), ('d5', 1), ('d6', 5)) v(k, days)
 where o.id = current_setting('t.' || v.k)::uuid;
update public.ledger_entries l
   set entry_date = l.entry_date - v.days
  from (values ('d1', 40), ('d2', 10), ('d4', 20), ('d5', 1), ('d6', 5)) v(k, days)
 where l.order_id = current_setting('t.' || v.k)::uuid and l.entry_type = 'order_charge';
set local session_replication_role = origin;

-- Who may run reports ----------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims to '{"sub":"b0000000-0000-4000-8000-00000000000c","role":"authenticated"}';
select throws_ok('select public.dashboard_today()', '42501', null, 'staff cannot see the dashboard');
select throws_ok('select * from public.report_sales(public.today_ph() - 7, public.today_ph(), ''product'')', '42501', null, 'staff cannot see sales or profit');
select throws_ok('select * from public.report_receivables_aging()', '42501', null, 'staff cannot see aging');
set local request.jwt.claims to '{"sub":"c0000000-0000-4000-8000-000000000002","role":"authenticated"}';
select throws_ok('select * from public.report_sales(public.today_ph() - 7, public.today_ph(), ''partner'')', '42501', null, 'partner cannot see sales');
select throws_ok('select * from public.report_collection_efficiency(public.today_ph(), public.today_ph())', '42501', null, 'partner cannot see collector results');
select throws_ok('select * from public.report_inactive_partners()', '42501', null, 'partner cannot see inactive stores');
select throws_ok('select * from public.report_consumption_trend()', '42501', null, 'partner cannot see consumption');

set local request.jwt.claims to '{"sub":"a0000000-0000-4000-8000-00000000000a","role":"authenticated"}';

-- Receivables aging ------------------------------------------------------------------------------
-- Nena: ₱300 pays D1 (₱380) first → ₱80 left of D1 (over 30 days), D2 ₱760 (8–14), D3 ₱225 (current).
select is(
  (select row(balance_centavos, current_centavos, days_1_7_centavos, days_8_14_centavos, days_15_30_centavos,
              days_over_30_centavos, oldest_unpaid_date)::text
     from public.report_receivables_aging() where partner_id = '30000000-0000-4000-8000-000000000001'),
  row(106500::bigint, 22500::bigint, 0::bigint, 76000::bigint, 0::bigint, 8000::bigint, public.today_ph() - 40)::text,
  'aging: oldest delivery paid first, the rest split by days since delivery');
-- Jun: the corrected D5 and its correction cancel out, so the ₱370 still owed is D4 (20 days old).
select is(
  (select row(balance_centavos, days_1_7_centavos, days_15_30_centavos, collector_name)::text
     from public.report_receivables_aging() where partner_id = '30000000-0000-4000-8000-000000000002'),
  row(37000::bigint, 0::bigint, 37000::bigint, 'Maria Collector')::text,
  'aging: a corrected charge is left out (not used to pay an older delivery)');
select is((select count(*)::int from public.report_receivables_aging() where partner_id = '30000000-0000-4000-8000-000000000003'),
  0, 'aging: stores that owe nothing are not listed');
select is(
  (select bool_and(current_centavos + days_1_7_centavos + days_8_14_centavos + days_15_30_centavos + days_over_30_centavos
                   = balance_centavos) from public.report_receivables_aging()),
  true, 'aging: the age buckets add up to the balance');
select is(
  (select sum(balance_centavos)::bigint from public.report_receivables_aging()),
  (select sum(balance_centavos)::bigint from public.get_partner_balances() where balance_centavos > 0),
  'aging: total equals the ledger balances of stores that owe');

-- Sales and gross profit -------------------------------------------------------------------------
select is(
  (select string_agg(label || ':' || qty || ':' || sales_centavos || ':' || cost_centavos || ':' || gross_profit_centavos, ', ' order by label)
     from public.report_sales(public.today_ph() - 60, public.today_ph(), 'product')),
  'Sugar Cone (box of 50):1:22500:16500:6000, Vanilla Premix 1kg:6:227000:174000:53000',
  'sales by product: quantity, sales, cost and profit (corrected order left out)');
select is(
  (select string_agg(label || ':' || order_count || ':' || sales_centavos || ':' || gross_profit_centavos || ':' || coalesce(qty::text, '-'), ', ' order by sales_centavos desc)
     from public.report_sales(public.today_ph() - 60, public.today_ph(), 'partner')),
  'Aling Nena Sari-Sari:3:136500:33000:-, Mely''s Store:1:76000:18000:-, Kuya Jun Snack Hub:1:37000:8000:-',
  'sales by store: orders, sales, profit (no quantity across products)');
select is(
  (select (sum(sales_centavos), sum(gross_profit_centavos))::text from public.report_sales(public.today_ph() - 60, public.today_ph(), 'week')),
  (249500, 59000)::text, 'sales by week add up to the same total');
select is(
  (select (sum(sales_centavos), sum(cost_centavos))::text from public.report_sales(public.today_ph() - 60, public.today_ph(), 'month')),
  (249500, 190500)::text, 'sales by month add up to the same total');
select is(
  (select string_agg(group_key || ':' || sales_centavos, ',' order by group_key)
     from public.report_sales(public.today_ph() - 10, public.today_ph(), 'day')),
  (public.today_ph() - 10)::text || ':76000,' || (public.today_ph() - 5)::text || ':76000,' || public.today_ph()::text || ':22500',
  'sales by day: only days in the range, dated the delivery day');
select is(
  (select array_agg(group_key order by group_key) = array_agg(group_key) from public.report_sales(public.today_ph() - 60, public.today_ph(), 'week')),
  true, 'periods are listed oldest first');
select is(
  (select bool_and(group_key::date = group_key::date - (extract(isodow from group_key::date)::int - 1))
     from public.report_sales(public.today_ph() - 60, public.today_ph(), 'week')),
  true, 'weeks start on Monday');
select throws_ok($$select * from public.report_sales(public.today_ph(), public.today_ph() - 1, 'day')$$,
  '22023', 'Choose a start date on or before the end date', 'sales: start after end refused');
select throws_ok($$select * from public.report_sales(public.today_ph() - 1, public.today_ph(), 'year')$$,
  '22023', 'Choose how to group the report', 'sales: unknown grouping refused');

-- Consumption trend (premix packs per week) ------------------------------------------------------
select is(
  (select row(array_length(weekly_packs, 1), previous_packs, recent_packs, this_week_packs, change_pct)::text
     from public.report_consumption_trend(8) where partner_id = '30000000-0000-4000-8000-000000000001'),
  row(8, 1, 2, 0, 100)::text,
  'consumption: 8 full weeks, earlier 4 vs later 4, cones not counted');
select is(
  (select recent_packs + this_week_packs from public.report_consumption_trend(8) where partner_id = '30000000-0000-4000-8000-000000000002'),
  2, 'consumption counts packs delivered, even if the charge was corrected');
select is(
  (select week_starts[8] = public.today_ph() - (extract(isodow from public.today_ph())::int - 1) - 7
     from public.report_consumption_trend(8) limit 1),
  true, 'consumption: the last full week is the one before this week');
select is((select count(*)::int from public.report_consumption_trend(8) where partner_id = '30000000-0000-4000-8000-000000000004'),
  0, 'consumption: only active stores');
select is(
  (select change_pct from public.report_consumption_trend(8) where partner_id = '30000000-0000-4000-8000-000000000009'),
  null::int, 'consumption: no change % when there was nothing before');
select throws_ok('select * from public.report_consumption_trend(3)', '22023', null, 'consumption: odd number of weeks refused');

-- Inactive stores --------------------------------------------------------------------------------
select is(
  (select string_agg(store_name || ':' || days_without_order || ':' || coalesce(last_order_date::text, 'never'), ', ')
     from public.report_inactive_partners()),
  'Bago Gallera Store:30:never',
  'inactive (14 days from settings): a store that never ordered counts from the day it was added');
select is(
  (select string_agg(store_name || ':' || days_without_order, ', ' order by days_without_order desc)
     from public.report_inactive_partners(5)),
  'Bago Gallera Store:30, Mely''s Store:5',
  'inactive with 5 days: last order 5 days ago counts; paused stores are not listed');
update public.app_settings set inactive_partner_days = 31;
select is((select count(*)::int from public.report_inactive_partners()), 0, 'the number of days comes from settings');
update public.app_settings set inactive_partner_days = 14;
select throws_ok('select * from public.report_inactive_partners(0)', '22023', 'Choose from 1 to 365 days', 'inactive: 0 days refused');

-- Collection efficiency --------------------------------------------------------------------------
-- Today: Maria — Nena (partial ₱500), Jun (store closed), Mely (already paid, no payment).
--        Pedro — Toril, not visited yet. Mely has nothing to collect, so it is "paid elsewhere".
reset role;
insert into public.collection_tasks (partner_id, collector_id, task_date, due_amount_centavos) values
  ('30000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-00000000000c', public.today_ph(), 106500),
  ('30000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-00000000000c', public.today_ph(), 37000),
  ('30000000-0000-4000-8000-000000000003', 'b0000000-0000-4000-8000-00000000000c', public.today_ph(), 10000),
  ('30000000-0000-4000-8000-000000000004', 'b0000000-0000-4000-8000-00000000000b', public.today_ph(), 5000),
  ('30000000-0000-4000-8000-000000000009', null, public.today_ph() - 1, 1000);
set local role authenticated;
set local request.jwt.claims to '{"sub":"b0000000-0000-4000-8000-00000000000c","role":"authenticated"}';
do $$
begin
  perform public.complete_collection_task(
    (select id from public.collection_tasks where partner_id = '30000000-0000-4000-8000-000000000001' and task_date = public.today_ph()),
    'paid', '{"method":"cash","amount_centavos":50000}', null, null, null, now(), gen_random_uuid());
  perform public.complete_collection_task(
    (select id from public.collection_tasks where partner_id = '30000000-0000-4000-8000-000000000002' and task_date = public.today_ph()),
    'not_collected', null, 'store_closed', null, null, now(), gen_random_uuid());
  perform public.complete_collection_task(
    (select id from public.collection_tasks where partner_id = '30000000-0000-4000-8000-000000000003' and task_date = public.today_ph()),
    'paid', '{}', null, null, null, now(), gen_random_uuid());
end $$;
set local request.jwt.claims to '{"sub":"a0000000-0000-4000-8000-00000000000a","role":"authenticated"}';
select is(
  (select row(tasks, visited, collected, partial, not_collected, not_visited, paid_elsewhere, store_closed, no_cash,
              promised_date, due_centavos, collected_centavos)::text
     from public.report_collection_efficiency(public.today_ph(), public.today_ph())
    where collector_id = 'b0000000-0000-4000-8000-00000000000c'),
  row(3, 3, 0, 1, 1, 0, 1, 1, 0, 0, 143500::bigint, 50000::bigint)::text,
  'collector results: visits, outcomes, reasons; "already paid" not counted as due');
select is(
  (select row(collector_name, tasks, not_visited, due_centavos, collected_centavos)::text
     from public.report_collection_efficiency(public.today_ph(), public.today_ph())
    where collector_id = 'b0000000-0000-4000-8000-00000000000b'),
  row('Pedro Rider', 1, 1, 5000::bigint, 0::bigint)::text, 'collector results: a task not visited yet');
select is(
  (select string_agg(coalesce(collector_name, 'none') || ':' || tasks, ',')
     from public.report_collection_efficiency(public.today_ph() - 1, public.today_ph())),
  'Maria Collector:3,Pedro Rider:1,none:1', 'collector results: date range, tasks with no collector last');
select throws_ok($$select * from public.report_collection_efficiency(public.today_ph(), public.today_ph() - 1)$$,
  '22023', null, 'collector results: start after end refused');

-- Dashboard --------------------------------------------------------------------------------------
-- Pedro holds Mely's ₱760 from delivery; Maria holds Nena's ₱500 from collection. Office cash has no collector.
select is(
  (select row(d ->> 'orders_to_confirm', d ->> 'deliveries_done_today', d ->> 'collections_due', d ->> 'collections_left',
              d ->> 'collections_left_centavos', d ->> 'collected_today_centavos', d ->> 'cash_with_staff_centavos',
              d ->> 'staff_with_cash', d ->> 'gcash_pending', d ->> 'inactive_partners')::text
     from public.dashboard_today() d),
  row('0', '1', '4', '1', '5000', '50000', '126000', '2', '0', '1')::text,
  'dashboard: today''s orders, deliveries, collections, cash with staff, GCash, inactive stores');

-- An order waiting, one due for delivery today, one late, and a GCash to check.
set local request.jwt.claims to '{"sub":"c0000000-0000-4000-8000-000000000002","role":"authenticated"}';
do $$ begin
  perform public.place_order('[{"product_id":"20000000-0000-4000-8000-000000000001","qty":1}]', null, null, gen_random_uuid());
  perform public.record_payment(null, 'gcash', 10000, 'JUNREF12345', '30000000-0000-4000-8000-000000000002/g.jpg', null, null, gen_random_uuid());
end $$;
set local request.jwt.claims to '{"sub":"a0000000-0000-4000-8000-00000000000a","role":"authenticated"}';
do $$
declare o uuid;
begin
  foreach o in array array[
    (public.place_order('[{"product_id":"20000000-0000-4000-8000-000000000001","qty":1}]', null, '30000000-0000-4000-8000-000000000001', gen_random_uuid()) ->> 'order_id')::uuid,
    (public.place_order('[{"product_id":"20000000-0000-4000-8000-000000000001","qty":1}]', null, '30000000-0000-4000-8000-000000000003', gen_random_uuid()) ->> 'order_id')::uuid]
  loop
    perform public.confirm_order(o, gen_random_uuid());
    perform public.assign_rider(o, 'b0000000-0000-4000-8000-00000000000b', public.today_ph(), gen_random_uuid());
    perform set_config('t.late', o::text, true);
  end loop;
end $$;
reset role;
update public.orders set delivery_date = public.today_ph() - 1 where id = current_setting('t.late')::uuid;
set local role authenticated;
set local request.jwt.claims to '{"sub":"a0000000-0000-4000-8000-00000000000a","role":"authenticated"}';
select is(
  (select row(d ->> 'orders_to_confirm', d ->> 'orders_placed_today', d ->> 'deliveries_due', d ->> 'deliveries_late',
              d ->> 'gcash_pending', d ->> 'gcash_pending_centavos')::text
     from public.dashboard_today() d),
  row('1', '4', '2', '1', '1', '10000')::text,
  'dashboard: orders to confirm, placed today, deliveries due and late, GCash to check');

-- Reports read data only ---------------------------------------------------------------------
select is(
  (select count(*)::int from public.audit_log where occurred_at >= now() and table_name = 'app_settings'),
  2, 'settings changes are audited');
select is(
  (select provolatile from pg_proc where oid = 'public.report_sales(date, date, text)'::regprocedure),
  's', 'reports are read-only (stable) functions');

select * from finish();
rollback;
