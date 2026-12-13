-- Phase 10: time what each screen and job asks the database, as the person who asks it (RLS on),
-- on the simulated year (simulate_year.sql). Each query runs 3 times; the best time counts.
-- Data-changing jobs are undone after timing. Prints a table and fails over budget.
\set ON_ERROR_STOP on

create temp table perf (label text, who text, ms numeric, budget_ms int, rows bigint);
grant all on pg_temp.perf to authenticated;

create function pg_temp.t(p_label text, p_who uuid, p_sql text, p_budget int, p_undo boolean default false)
returns void language plpgsql as $$
declare v_start timestamptz; v_best numeric; v_ms numeric; v_rows bigint; i int;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_who, 'role', 'authenticated')::text, true);
  for i in 1..3 loop
    execute 'set local role authenticated';
    v_start := clock_timestamp();
    begin
      execute format('select count(*) from (%s) x where x::text is not null', p_sql) into v_rows;  -- x::text makes every column really computed
      if p_undo then raise exception using errcode = 'P0099', message = 'undo'; end if;
    exception when sqlstate 'P0099' then null;
    end;
    v_ms := extract(epoch from clock_timestamp() - v_start) * 1000;
    v_best := least(coalesce(v_best, v_ms), v_ms);
    execute 'reset role';
  end loop;
  insert into pg_temp.perf values (p_label, (select role::text from public.profiles where id = p_who), round(v_best, 1), p_budget, v_rows);
end $$;

select set_config('p.admin', 'a9000000-0000-4000-8000-000000000001', false);
select set_config('p.staff', (select assigned_collector_id::text from public.partners where id = '39000000-0000-4000-8000-000000000007'), false);
select set_config('p.partner_profile', 'c9000000-0000-4000-8000-000000000007', false);
select set_config('p.partner', '39000000-0000-4000-8000-000000000007', false);
select set_config('p.order', (select id::text from public.orders where partner_id = '39000000-0000-4000-8000-000000000007'
                                order by created_at desc limit 1), false);
select current_setting('p.admin') as "A", current_setting('p.staff') as "S", current_setting('p.partner_profile') as "P" \gset

-- Admin screens --------------------------------------------------------------------------------
select pg_temp.t('dashboard: today', :'A', $$select public.dashboard_today()$$, 300);
select pg_temp.t('partners list: all balances', :'A', $$select * from public.get_partner_balances()$$, 300);
select pg_temp.t('orders: newest 50', :'A', $$select o.*, pa.store_name from public.orders o join public.partners pa on pa.id = o.partner_id
  order by o.created_at desc limit 50$$, 150);
select pg_temp.t('orders: to confirm', :'A', $$select * from public.orders where status = 'pending' order by created_at desc limit 50$$, 150);
select pg_temp.t('order page', :'A', format($$select o.*, i.* from public.orders o join public.order_items i on i.order_id = o.id
  where o.id = %L$$, current_setting('p.order')), 100);
select pg_temp.t('payments: GCash to check', :'A', $$select * from public.payments where status = 'pending_verification'
  order by created_at limit 100$$, 150);
select pg_temp.t('payments: newest 100', :'A', $$select * from public.payments order by created_at desc limit 100$$, 150);
select pg_temp.t('collections: today', :'A', $$select t.*, pa.store_name from public.collection_tasks t
  join public.partners pa on pa.id = t.partner_id where t.task_date = public.today_ph()$$, 150);
select pg_temp.t('stock levels', :'A', $$select * from public.v_stock_levels$$, 200);
select pg_temp.t('stock moves: newest 200', :'A', $$select * from public.inventory_movements order by id desc limit 200$$, 150);
select pg_temp.t('stock moves: one product', :'A', $$select * from public.inventory_movements
  where product_id = '20000000-0000-4000-8000-000000000001' order by id desc limit 200$$, 150);
select pg_temp.t('cash with staff', :'A', $$select * from public.v_staff_cash_on_hand$$, 150);
select pg_temp.t('remittances: newest 30', :'A', $$select * from public.remittances order by created_at desc limit 30$$, 150);
select pg_temp.t('statement: a store, 1 year', :'A', format($$select public.get_statement(%L, public.today_ph() - 365, public.today_ph())$$,
  current_setting('p.partner')), 300);
select pg_temp.t('audit trail of one order', :'A', format($$select * from public.audit_log where table_name = 'orders' and record_id = %L
  order by occurred_at desc$$, current_setting('p.order')), 150);
select pg_temp.t('notifications: list + unread', :'A', $$select (select count(*) from public.notifications where read_at is null), n.*
  from public.notifications n order by created_at desc limit 50$$, 150);

-- Reports
select pg_temp.t('report: unpaid by age', :'A', $$select * from public.report_receivables_aging()$$, 1500);
select pg_temp.t('report: sales by store, 1 year', :'A', $$select * from public.report_sales(public.today_ph() - 365, public.today_ph(), 'partner')$$, 1500);
select pg_temp.t('report: sales by product, 1 year', :'A', $$select * from public.report_sales(public.today_ph() - 365, public.today_ph(), 'product')$$, 1500);
select pg_temp.t('report: sales by month, 1 year', :'A', $$select * from public.report_sales(public.today_ph() - 365, public.today_ph(), 'month')$$, 1500);
select pg_temp.t('report: sales by day, 1 month', :'A', $$select * from public.report_sales(public.today_ph() - 30, public.today_ph(), 'day')$$, 1000);
select pg_temp.t('report: premix per week', :'A', $$select * from public.report_consumption_trend(8)$$, 1500);
select pg_temp.t('report: stores not ordering', :'A', $$select * from public.report_inactive_partners(14)$$, 1000);
select pg_temp.t('report: collector results, 1 month', :'A', $$select * from public.report_collection_efficiency(public.today_ph() - 30, public.today_ph())$$, 1500);

-- Rider / collector screens --------------------------------------------------------------------
select pg_temp.t('staff: my deliveries', :'S', $$select o.*, pa.store_name, i.* from public.orders o
  join public.partners pa on pa.id = o.partner_id left join public.order_items i on i.order_id = o.id
  where o.status in ('confirmed', 'packed', 'out_for_delivery') or (o.status = 'delivered' and o.delivery_date = public.today_ph())$$, 200);
select pg_temp.t('staff: my collections today', :'S', $$select t.*, pa.store_name from public.collection_tasks t
  join public.partners pa on pa.id = t.partner_id where t.task_date = public.today_ph()$$, 200);
select pg_temp.t('staff: balances of my stores', :'S', $$select * from public.get_partner_balances()$$, 300);
select pg_temp.t('staff: cash on hand', :'S', $$select * from public.payments where method = 'cash' and remittance_id is null
  order by paid_at$$, 150);
select pg_temp.t('staff: past hand-overs', :'S', $$select * from public.remittances order by created_at desc limit 10$$, 150);

-- Store (partner) screens ----------------------------------------------------------------------
select pg_temp.t('store: home (balance)', :'P', format($$select * from public.get_partner_balances(%L)$$, current_setting('p.partner')), 150);
select pg_temp.t('store: catalog', :'P', $$select * from public.get_order_catalog()$$, 150);
select pg_temp.t('store: my orders', :'P', $$select * from public.orders order by created_at desc limit 10$$, 150);
select pg_temp.t('store: my payments', :'P', $$select * from public.payments order by created_at desc limit 100$$, 150);
select pg_temp.t('store: statement this month', :'P', format($$select public.get_statement(%L, date_trunc('month', public.today_ph())::date, public.today_ph())$$,
  current_setting('p.partner')), 200);
select pg_temp.t('store: notifications', :'P', $$select * from public.notifications order by created_at desc limit 50$$, 150);
select pg_temp.t('store: unread count', :'P', $$select count(*) from public.notifications where read_at is null$$, 100);

-- Actions and daily jobs (undone after timing) ---------------------------------------------------
select pg_temp.t('action: store places an order', :'P', $$select public.place_order(
  '[{"product_id":"20000000-0000-4000-8000-000000000001","qty":2}]', null, null, gen_random_uuid())$$, 300, true);
select pg_temp.t('job 6 AM: make collection tasks', :'A', $$select public.generate_collection_tasks(public.today_ph() + 1)$$, 5000, true);
select pg_temp.t('job 6 PM: balance reminders', :'A', $$select public.send_balance_reminders()$$, 5000, true);

reset role;
\pset footer off
select label, who, ms, budget_ms, rows, case when ms > budget_ms then 'OVER BUDGET' else '' end as result
  from perf order by ms desc;
select (count(*) filter (where ms > budget_ms) > 0) as over_budget from perf \gset
\if :over_budget
  \echo 'perf: some queries are over budget'
  select 1/0;
\else
  \echo 'perf: all queries within budget'
\endif
