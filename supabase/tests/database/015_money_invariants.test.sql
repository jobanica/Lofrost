-- Phase 10: money and stock add up, whatever happens.
-- A busy stretch (partial / unpaid / over-payment, GCash checked and rejected, office cash,
-- a correction, a late cancellation with stock coming back, damaged stock, collections and a
-- cash hand-over), then every total is worked out again from the source rows and compared with
-- balances, statements, unpaid-by-age, sales, stock and cash. Last, every money/stock action
-- is sent again with the same key: nothing may change.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(30);

insert into auth.users (id, email) values
  ('a0000000-0000-4000-8000-00000000000a', 'admin@test'),
  ('b0000000-0000-4000-8000-000000000001', 's1@test'),
  ('b0000000-0000-4000-8000-000000000002', 's2@test'),
  ('c0000000-0000-4000-8000-000000000001', 'nena@test'),
  ('c0000000-0000-4000-8000-000000000002', 'jun@test');
insert into public.profiles (id, role, full_name, mobile) values
  ('a0000000-0000-4000-8000-00000000000a', 'admin', 'Admin', '+639170000001'),
  ('b0000000-0000-4000-8000-000000000001', 'staff', 'S1', '+639170000002'),
  ('b0000000-0000-4000-8000-000000000002', 'staff', 'S2', '+639170000003'),
  ('c0000000-0000-4000-8000-000000000001', 'partner', 'Nena', '+639171110001'),
  ('c0000000-0000-4000-8000-000000000002', 'partner', 'Jun', '+639171110002');
update public.partners set profile_id = 'c0000000-0000-4000-8000-000000000001',
  assigned_collector_id = 'b0000000-0000-4000-8000-000000000001' where id = '30000000-0000-4000-8000-000000000001';
update public.partners set profile_id = 'c0000000-0000-4000-8000-000000000002',
  assigned_collector_id = 'b0000000-0000-4000-8000-000000000002' where id = '30000000-0000-4000-8000-000000000002';

-- Every money / stock action goes through pg_temp.act(): it runs the call as that person with a
-- fresh idempotency key (written $KEY in the SQL) and keeps the key + answer to send again later.
create temp table calls (n serial, actor uuid, sql text, key uuid, result jsonb);
grant select, insert, update on pg_temp.calls to authenticated;
grant usage on sequence pg_temp.calls_n_seq to authenticated;

create function pg_temp.act(p_actor uuid, p_sql text) returns jsonb language plpgsql as $$
declare v_key uuid := gen_random_uuid(); v_sql text := replace(p_sql, '$KEY', quote_literal(v_key) || '::uuid'); v jsonb;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_actor, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  execute format('select to_jsonb((%s))', v_sql) into v;
  insert into pg_temp.calls (actor, sql, key, result) values (p_actor, v_sql, v_key, v);
  execute 'reset role';
  return v;
end $$;

-- Short names.
create function pg_temp.admin() returns uuid language sql as $$ select 'a0000000-0000-4000-8000-00000000000a'::uuid $$;
create function pg_temp.s1() returns uuid language sql as $$ select 'b0000000-0000-4000-8000-000000000001'::uuid $$;
create function pg_temp.s2() returns uuid language sql as $$ select 'b0000000-0000-4000-8000-000000000002'::uuid $$;
create function pg_temp.nena() returns uuid language sql as $$ select 'c0000000-0000-4000-8000-000000000001'::uuid $$;
create function pg_temp.jun() returns uuid language sql as $$ select 'c0000000-0000-4000-8000-000000000002'::uuid $$;

-- Order → confirm → pack → rider → out → delivered, paying p_payment. Returns the order id.
create function pg_temp.deliver(p_by uuid, p_partner text, p_items text, p_rider uuid, p_payment text)
returns uuid language plpgsql as $$
declare o uuid;
begin
  if p_by = pg_temp.admin() then
    o := (pg_temp.act(p_by, format('public.place_order(%L, null, %L, $KEY)', p_items, p_partner)) ->> 'order_id')::uuid;
  else
    o := (pg_temp.act(p_by, format('public.place_order(%L, null, null, $KEY)', p_items)) ->> 'order_id')::uuid;
  end if;
  perform pg_temp.act(pg_temp.admin(), format('public.confirm_order(%L, $KEY)', o));
  perform pg_temp.act(pg_temp.admin(), format('public.pack_order(%L, $KEY)', o));
  perform pg_temp.act(pg_temp.admin(), format('public.assign_rider(%L, %L, public.today_ph(), $KEY)', o, p_rider));
  perform pg_temp.act(pg_temp.admin(), format('public.dispatch_order(%L, $KEY)', o));
  if p_payment is not null then
    perform pg_temp.act(p_rider, format('public.complete_delivery(%L, ''Owner'', %L, 7.1, 125.6, 9, now(), %L, $KEY)',
      o, o || '/p.jpg', p_payment));
  end if;
  return o;
end $$;

-- ---------------------------------------------------------------------------------------------
-- The busy stretch
-- ---------------------------------------------------------------------------------------------
select pg_temp.act(pg_temp.admin(), $$public.record_stock_in('Supplier', 'DR-1', public.today_ph(), null,
  '[{"product_id":"20000000-0000-4000-8000-000000000001","qty":30,"unit_cost_centavos":29000,"batch_no":"B1","expiry_date":"2027-06-30"},
    {"product_id":"20000000-0000-4000-8000-000000000004","qty":10,"unit_cost_centavos":16500}]', $KEY)$$);

-- Nena: 2 Vanilla + 1 cone box (₱985), pays ₱500 cash; then 1 Vanilla unpaid.
select pg_temp.deliver(pg_temp.nena(), null,
  '[{"product_id":"20000000-0000-4000-8000-000000000001","qty":2},{"product_id":"20000000-0000-4000-8000-000000000004","qty":1}]',
  pg_temp.s1(), '{"method":"cash","amount_centavos":50000}');
select pg_temp.deliver(pg_temp.nena(), null, '[{"product_id":"20000000-0000-4000-8000-000000000001","qty":1}]',
  pg_temp.s1(), '{"method":"none"}');
-- Nena sends GCash ₱200 (checked) and ₱50 (rejected); the office takes ₱100 cash, dated 3 days ago.
select set_config('t.g1', pg_temp.act(pg_temp.nena(), $$public.record_payment(null, 'gcash', 20000, 'NENAREF0001',
  '30000000-0000-4000-8000-000000000001/a.jpg', null, null, $KEY)$$) ->> 'payment_id', true);
select set_config('t.g2', pg_temp.act(pg_temp.nena(), $$public.record_payment(null, 'gcash', 5000, 'NENAREF0002',
  '30000000-0000-4000-8000-000000000001/b.jpg', null, null, $KEY)$$) ->> 'payment_id', true);
select pg_temp.act(pg_temp.admin(), format('public.verify_gcash_payment(%L, $KEY)', current_setting('t.g1')));
select pg_temp.act(pg_temp.admin(), format('public.reject_gcash_payment(%L, ''Blurred screenshot'', $KEY)', current_setting('t.g2')));
select pg_temp.act(pg_temp.admin(), $$public.record_payment('30000000-0000-4000-8000-000000000001', 'cash', 10000, null, null,
  public.today_ph() - 3, 'At the office', $KEY)$$);

-- Jun (special Vanilla ₱370): 3 Vanilla paid by GCash at delivery (then checked); 1 Vanilla with
-- ₱1,000 cash (₱630 advance); that second charge was a mistake and is corrected away.
select pg_temp.deliver(pg_temp.jun(), null, '[{"product_id":"20000000-0000-4000-8000-000000000001","qty":3}]',
  pg_temp.s2(), '{"method":"gcash","amount_centavos":111000,"gcash_ref_no":"JUNREF0001","proof_photo_path":"30000000-0000-4000-8000-000000000002/c.jpg"}');
select pg_temp.act(pg_temp.admin(), format('public.verify_gcash_payment(%L, $KEY)',
  (select id from public.payments where gcash_ref_no = 'JUNREF0001')));
select set_config('t.j2', pg_temp.deliver(pg_temp.jun(), null, '[{"product_id":"20000000-0000-4000-8000-000000000001","qty":1}]',
  pg_temp.s2(), '{"method":"cash","amount_centavos":100000}')::text, true);
select pg_temp.act(pg_temp.admin(), format('public.reverse_ledger_entry(%s, ''Wrong store'', $KEY)',
  (select id from public.ledger_entries where order_id = current_setting('t.j2')::uuid and entry_type = 'order_charge')));

-- Mely (encoded by admin): 4 cone boxes sent out, then cancelled on the road (stock comes back);
-- another order changed from 2 to 1 Vanilla while pending, left confirmed. One Vanilla damaged.
select set_config('t.m1', pg_temp.deliver(pg_temp.admin(), '30000000-0000-4000-8000-000000000003',
  '[{"product_id":"20000000-0000-4000-8000-000000000004","qty":4}]', pg_temp.s1(), null)::text, true);
select pg_temp.act(pg_temp.admin(), format('public.cancel_order(%L, ''Store closed for fiesta'', $KEY)', current_setting('t.m1')));
select set_config('t.m2', pg_temp.act(pg_temp.admin(), $$public.place_order('[{"product_id":"20000000-0000-4000-8000-000000000001","qty":2}]',
  null, '30000000-0000-4000-8000-000000000003', $KEY)$$) ->> 'order_id', true);
select pg_temp.act(pg_temp.admin(), format('public.update_order_items(%L, %L, $KEY)', current_setting('t.m2'),
  (select jsonb_agg(jsonb_build_object('order_item_id', id, 'qty', 1)) from public.order_items where order_id = current_setting('t.m2')::uuid)));
select pg_temp.act(pg_temp.admin(), format('public.confirm_order(%L, $KEY)', current_setting('t.m2')));
select pg_temp.act(pg_temp.admin(), $$public.adjust_stock('20000000-0000-4000-8000-000000000001', -1, 'damaged', 'Torn pack', $KEY)$$);

-- Collections: S1 gets ₱150 cash from Nena (partial); S2 finds Jun with an advance (already paid).
reset role;
insert into public.collection_tasks (partner_id, collector_id, task_date, due_amount_centavos) values
  ('30000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000001', public.today_ph(), 82500),
  ('30000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000002', public.today_ph(), 1);
select pg_temp.act(pg_temp.s1(), format($$public.complete_collection_task(%L, 'paid', '{"method":"cash","amount_centavos":15000}',
  null, null, null, now(), $KEY)$$, (select id from public.collection_tasks where partner_id = '30000000-0000-4000-8000-000000000001')));
select pg_temp.act(pg_temp.s2(), format($$public.complete_collection_task(%L, 'paid', '{}', null, null, null, now(), $KEY)$$,
  (select id from public.collection_tasks where partner_id = '30000000-0000-4000-8000-000000000002')));

-- S1 hands over ₱645 of the ₱650 they hold (₱5 short). S2 still holds ₱1,000.
select pg_temp.act(pg_temp.admin(), $$public.record_remittance('b0000000-0000-4000-8000-000000000001', 65000, 64500, null, $KEY)$$);
reset role;

-- ---------------------------------------------------------------------------------------------
-- Everything adds up (worked out again from orders, lines and payments)
-- ---------------------------------------------------------------------------------------------
create temp view expected_balance as
select pa.id as partner_id,
  coalesce((select sum(o.total_centavos) from public.orders o where o.partner_id = pa.id and o.status = 'delivered'), 0)
  - coalesce((select sum(py.amount_centavos) from public.payments py where py.partner_id = pa.id and py.status = 'verified'), 0)
  - coalesce((select sum(t.amount_centavos) from public.ledger_entries t
               where t.partner_id = pa.id and exists (select 1 from public.ledger_entries r where r.reverses_entry_id = t.id)), 0)
  as balance
from public.partners pa;

set local role authenticated;
set local request.jwt.claims to '{"sub":"a0000000-0000-4000-8000-00000000000a","role":"authenticated"}';
create temp table bal as select partner_id, balance_centavos, pending_gcash_centavos from public.get_partner_balances();
reset role;

select is(
  (select string_agg(b.partner_id || ': ' || b.balance_centavos || ' vs ' || e.balance, '; ')
     from bal b join expected_balance e using (partner_id) where b.balance_centavos <> e.balance),
  null, 'every balance = delivered orders − corrected charges − checked payments');

select results_eq(
  $$select partner_id::text, balance_centavos from bal where balance_centavos <> 0 order by 1$$,
  $$values ('30000000-0000-4000-8000-000000000001', 41500::bigint),
           ('30000000-0000-4000-8000-000000000002', -100000::bigint)$$,
  'balances by hand: Nena ₱985 + ₱380 − ₱500 − ₱200 − ₱100 − ₱150 = ₱415; Jun ₱1,000 advance after the correction');

select is(
  (select count(*)::int from public.orders o
    where (o.status = 'delivered') <> exists (select 1 from public.ledger_entries l where l.order_id = o.id and l.entry_type = 'order_charge')),
  0, 'a charge exists exactly for the delivered orders');
select is(
  (select count(*)::int from public.orders o join public.ledger_entries l on l.order_id = o.id and l.entry_type = 'order_charge'
    where l.amount_centavos <> o.total_centavos),
  0, 'each charge equals its order total');
select is(
  (select count(*)::int from public.orders o
    where o.total_centavos <> (select coalesce(sum(i.line_total_centavos), 0) from public.order_items i where i.order_id = o.id)),
  0, 'each order total = sum of its lines');
select is(
  (select count(*)::int from public.order_items i where i.line_total_centavos <> i.qty * i.unit_price_centavos),
  0, 'each line = qty × unit price');
select is(
  (select string_agg(distinct i.unit_price_centavos::text, ',') from public.order_items i join public.orders o on o.id = i.order_id
    where o.partner_id = '30000000-0000-4000-8000-000000000002'),
  '37000', 'Jun always paid his special price');
select is(
  (select count(*)::int from public.payments py
    where (py.status = 'verified') <> exists (select 1 from public.ledger_entries l where l.payment_id = py.id and l.amount_centavos = -py.amount_centavos)),
  0, 'exactly the checked payments are credited, for their exact amount');
select is(
  (select count(*)::int from public.ledger_entries l join public.ledger_entries t on t.id = l.reverses_entry_id
    where l.amount_centavos <> -t.amount_centavos or l.partner_id <> t.partner_id),
  0, 'a correction is the exact opposite of what it corrects');
select is(
  (select count(*)::int from public.ledger_entries l where l.entry_type <> 'reversal' and l.entry_date > public.today_ph()),
  0, 'nothing is dated in the future');

-- Statements
set local role authenticated;
set local request.jwt.claims to '{"sub":"a0000000-0000-4000-8000-00000000000a","role":"authenticated"}';
create temp table st as
select b.partner_id, b.balance_centavos,
  public.get_statement(b.partner_id, public.today_ph() - 60, public.today_ph()) as full_period,
  public.get_statement(b.partner_id, public.today_ph(), public.today_ph()) as today_only
from bal b;
create temp table aging as select * from public.report_receivables_aging();
create temp table sales as select * from public.report_sales(public.today_ph() - 60, public.today_ph(), 'partner');
create temp table dash as select public.dashboard_today() as d;
reset role;

select is(
  (select count(*)::int from st where (full_period ->> 'closing_centavos')::bigint <> balance_centavos
      or (full_period ->> 'opening_centavos')::bigint <> 0),
  0, 'statement since the start: opening ₱0, closing = balance');
select is(
  (select count(*)::int from st
    where (today_only ->> 'opening_centavos')::bigint + (today_only ->> 'charges_centavos')::bigint
          - (today_only ->> 'credits_centavos')::bigint <> (today_only ->> 'closing_centavos')::bigint
       or (today_only ->> 'closing_centavos')::bigint <> balance_centavos),
  0, 'statement for today: opening + charges − credits = closing = balance (office cash 3 days ago is in the opening)');
select is(
  (select count(*)::int from st
    where jsonb_array_length(full_period -> 'entries') > 0
      and ((full_period -> 'entries') -> -1 ->> 'balance_centavos')::bigint <> balance_centavos),
  0, 'running balance on the last statement line = balance');
select is(
  (select (today_only ->> 'opening_centavos')::bigint from st where partner_id = '30000000-0000-4000-8000-000000000001'),
  -10000::bigint, 'Nena''s office payment 3 days ago is in today''s opening balance');

-- Unpaid by age
select is(
  (select count(*)::int from aging
    where current_centavos + days_1_7_centavos + days_8_14_centavos + days_15_30_centavos + days_over_30_centavos <> balance_centavos),
  0, 'unpaid by age: the parts add up to the balance');
select is(
  (select string_agg(a.partner_id::text, ',') from aging a), '30000000-0000-4000-8000-000000000001',
  'unpaid by age lists only stores that owe (not Jun with an advance)');

-- Sales
select is(
  (select sum(sales_centavos) from sales),
  (select sum(o.total_centavos) from public.orders o where o.status = 'delivered'
     and not exists (select 1 from public.ledger_entries l join public.ledger_entries r on r.reverses_entry_id = l.id
                     where l.order_id = o.id and l.entry_type = 'order_charge'))::numeric,
  'sales = delivered orders whose charge was not corrected');
select is(
  (select sum(cost_centavos) from sales),
  (select sum(c.unit_cost_centavos * i.qty) from public.order_item_costs c join public.order_items i on i.id = c.order_item_id
     join public.orders o on o.id = i.order_id where o.status = 'delivered'
     and not exists (select 1 from public.ledger_entries l join public.ledger_entries r on r.reverses_entry_id = l.id
                     where l.order_id = o.id and l.entry_type = 'order_charge'))::numeric,
  'cost of sales = costs saved when those orders went out');
select is((select count(*)::int from sales where gross_profit_centavos <> sales_centavos - cost_centavos), 0,
  'profit = sales − cost on every line');

-- Stock
select is(
  (select count(*)::int from (
     select m.balance_after, sum(m.qty_change) over (partition by m.product_id order by m.id) as running
     from public.inventory_movements m) x where x.balance_after <> x.running or x.balance_after < 0),
  0, 'every stock movement''s "balance after" = running sum, never below zero');
select results_eq(
  $$select product_id::text, sum(qty_change)::int from public.inventory_movements group by 1 order by 1$$,
  $$values ('20000000-0000-4000-8000-000000000001', 30 - 3 - 3 - 1 - 1),
           ('20000000-0000-4000-8000-000000000004', 10 - 1 - 4 + 4)$$,
  'stock by hand: Vanilla 30 − 7 delivered − 1 damaged = 22; cones 10 − 1 − 4 sent + 4 back = 9');
select is(
  (select count(*)::int from public.orders o join public.order_items i on i.order_id = o.id
    where o.status = 'delivered'
      and i.qty <> -(select coalesce(sum(m.qty_change), 0) from public.inventory_movements m
                      where m.order_id = o.id and m.product_id = i.product_id)),
  0, 'each delivered line left the warehouse exactly once');

-- Cash with staff
select results_eq(
  $$select staff_id::text, cash_on_hand_centavos from public.v_staff_cash_on_hand order by 1$$,
  $$values ('b0000000-0000-4000-8000-000000000002', 100000::bigint)$$,
  'cash on hand: S2 still holds ₱1,000; S1 handed everything over');
select is(
  (select count(*)::int from public.remittances r
    where r.expected_cash_centavos <> (select sum(amount_centavos) from public.payments py where py.remittance_id = r.id)
       or r.difference_centavos <> r.remitted_cash_centavos - r.expected_cash_centavos),
  0, 'hand-over: expected = the payments it covers; difference = counted − expected');
select is((select difference_centavos from public.remittances), -500::bigint, 'S1 was ₱5 short');
select is(
  ((select d from dash) ->> 'cash_with_staff_centavos')::bigint,
  (select sum(cash_on_hand_centavos) from public.v_staff_cash_on_hand)::bigint,
  'dashboard "cash expected" = cash on hand of all staff');
select is(
  ((select d from dash) ->> 'gcash_pending_centavos')::bigint,
  (select coalesce(sum(amount_centavos), 0) from public.payments where status = 'pending_verification')::bigint,
  'dashboard "GCash to check" = pending GCash');

-- ---------------------------------------------------------------------------------------------
-- Same action, same key, sent again (double tap / offline retry): nothing changes.
-- ---------------------------------------------------------------------------------------------
create temp view fingerprint as select jsonb_build_object(
  'orders', (select count(*) from public.orders), 'order_statuses', (select string_agg(status::text, ',' order by id) from public.orders),
  'items', (select sum(qty) from public.order_items),
  'ledger', (select count(*) from public.ledger_entries), 'ledger_sum', (select sum(amount_centavos) from public.ledger_entries),
  'payments', (select count(*) from public.payments), 'payment_statuses', (select string_agg(status::text, ',' order by id) from public.payments),
  'stock', (select count(*) from public.inventory_movements), 'stock_sum', (select sum(qty_change) from public.inventory_movements),
  'deliveries', (select count(*) from public.deliveries), 'stock_ins', (select count(*) from public.stock_ins),
  'tasks', (select string_agg(status::text, ',' order by id) from public.collection_tasks),
  'remittances', (select count(*) from public.remittances)) as f;
create temp table before_replay as select f from fingerprint;
create temp table replay (n int, same boolean);
grant insert on pg_temp.replay to authenticated;

do $$
declare c record; v jsonb;
begin
  for c in select * from pg_temp.calls order by n loop
    perform set_config('request.jwt.claims', json_build_object('sub', c.actor, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    execute format('select to_jsonb((%s))', c.sql) into v;
    insert into pg_temp.replay values (c.n, v = c.result);
    execute 'reset role';
  end loop;
end $$;

select is((select count(*)::int from calls), (select count(*)::int from replay), 'every recorded action was sent again');
select is(
  (select string_agg(c.sql, E'\n') from replay r join calls c using (n) where not r.same),
  null, 'sent again: each answer is the same as the first time');
select is((select f from fingerprint), (select f from before_replay),
  'sent again: no new orders, charges, payments, stock moves, deliveries or hand-overs');

select * from finish();
rollback;
