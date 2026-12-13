-- Phase 10 performance data: a year of LOFROST, made through the real database functions (so the
-- ledger, stock log, audit log, notifications and idempotency keys fill up as in real use).
-- Each simulated day is its own transaction; at its end every row it made is moved back to that
-- day. THROWAWAY DATABASES ONLY (scripts/perf-db-local.sh). Sizes: :stores stores, :staff staff,
-- :days days (psql variables).

-- People and stores ------------------------------------------------------------------------------
insert into auth.users (id, email)
select ('a9000000-0000-4000-8000-' || lpad('1', 12, '0'))::uuid, 'perf-admin@test'
union all select ('b9000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid, 'perf-staff' || i || '@test' from generate_series(1, :staff) i
union all select ('c9000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid, 'perf-store' || i || '@test' from generate_series(1, :stores) i;

insert into public.profiles (id, role, full_name, mobile)
select ('a9000000-0000-4000-8000-' || lpad('1', 12, '0'))::uuid, 'admin'::public.user_role, 'Perf Admin', '+639190000000'
union all select ('b9000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid, 'staff', 'Staff ' || i, '+63919' || lpad((1000 + i)::text, 7, '0')
  from generate_series(1, :staff) i
union all select ('c9000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid, 'partner', 'Owner ' || i, '+63918' || lpad(i::text, 7, '0')
  from generate_series(1, :stores) i;

insert into public.partners (id, store_name, owner_name, mobile, address, barangay, status, payment_preference,
  collection_frequency, collection_weekday, collection_anchor_date, route_id, profile_id, assigned_collector_id, created_at)
select ('39000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid, 'Store ' || i, 'Owner ' || i,
  '+63918' || lpad(i::text, 7, '0'), 'Purok ' || (i % 9 + 1), 'Barangay ' || (i % 40 + 1),
  case when i % 50 = 0 then 'paused'::public.partner_status else 'active' end,
  case when i % 3 = 0 then 'gcash'::public.payment_preference else 'cash_on_delivery' end,
  case when i % 5 = 0 then 'every_2_days'::public.collection_frequency else 'weekly' end,
  case when i % 5 = 0 then null else (i % 6 + 1) end,
  public.today_ph() - :days - 7,
  (select id from public.routes order by name offset (i % 3) limit 1),
  ('c9000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid,
  ('b9000000-0000-4000-8000-' || lpad((i % :staff + 1)::text, 12, '0'))::uuid,
  now() - make_interval(days => :days + 7)
from generate_series(1, :stores) i;

-- One simulated day -------------------------------------------------------------------------------
create or replace procedure public.perf_day(p_days_ago integer)
language plpgsql
as $$
declare
  v_admin uuid := 'a9000000-0000-4000-8000-000000000001';
  v_date date := public.today_ph() - p_days_ago;
  s record; o uuid; v_pay jsonb; v_total bigint; h integer; t record; r record; v_res jsonb;
  v_col record;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);

  -- Weekly stock-in, enough for the week.
  if p_days_ago % 7 = 0 or not exists (select 1 from public.stock_ins) then
    perform public.record_stock_in('Supplier', 'DR-' || v_date, public.today_ph(), null,
      (select jsonb_agg(jsonb_build_object('product_id', id, 'qty', 1500, 'unit_cost_centavos', selling_price_centavos * 3 / 4,
                                           'batch_no', case when tracks_batches then 'B' || v_date end,
                                           'expiry_date', case when tracks_batches then public.today_ph() + 180 end))
         from public.products where is_active), gen_random_uuid());
  end if;

  -- About a quarter of the active stores order today (every ~4 days each).
  for s in select pa.id, pa.profile_id, pa.assigned_collector_id, row_number() over () as n
             from public.partners pa where pa.status = 'active' and pa.id::text like '39%'
              and abs(hashtext(pa.id::text || v_date)) % 4 = 0 loop
    h := abs(hashtext(s.id::text || v_date || 'x'));
    perform set_config('request.jwt.claims', json_build_object('sub', s.profile_id, 'role', 'authenticated')::text, true);
    o := (public.place_order(
      (select jsonb_agg(jsonb_build_object('product_id', id, 'qty', 1 + (h + k) % 3))
         from (select id, row_number() over (order by id) as k from public.products
                where is_active order by abs(hashtext(id::text || h)) limit 1 + h % 3) p),
      null, null, gen_random_uuid()) ->> 'order_id')::uuid;
    perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
    if h % 33 = 0 then
      perform public.cancel_order(o, 'Changed their mind', gen_random_uuid());
      continue;
    end if;
    perform public.confirm_order(o, gen_random_uuid());
    perform public.pack_order(o, gen_random_uuid());
    perform public.assign_rider(o, s.assigned_collector_id, public.today_ph(), gen_random_uuid());
    perform public.dispatch_order(o, gen_random_uuid());
    select total_centavos into v_total from public.orders where id = o;
    v_pay := case
      when h % 20 < 10 then jsonb_build_object('method', 'cash', 'amount_centavos', v_total)
      when h % 20 < 13 then jsonb_build_object('method', 'cash', 'amount_centavos', v_total / 2)
      when h % 20 < 16 then jsonb_build_object('method', 'gcash', 'amount_centavos', v_total,
                                               'gcash_ref_no', 'P' || left(replace(o::text, '-', ''), 20), 'proof_photo_path', s.id || '/g.jpg')
      else '{"method":"none"}'::jsonb end;
    perform set_config('request.jwt.claims', json_build_object('sub', s.assigned_collector_id, 'role', 'authenticated')::text, true);
    perform public.complete_delivery(o, 'Owner', o || '/p.jpg', 7.07, 125.6, 12, now(), v_pay, gen_random_uuid());
  end loop;

  -- Office checks today's GCash (most of it).
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  for r in select id from public.payments where status = 'pending_verification' and abs(hashtext(id::text)) % 10 <> 0 loop
    perform public.verify_gcash_payment(r.id, gen_random_uuid());
  end loop;

  -- Collections for the day: most pay part or all in cash, some are closed.
  perform public.generate_collection_tasks(v_date);
  for t in select ct.id, ct.collector_id, ct.due_amount_centavos from public.collection_tasks ct
            where ct.task_date = v_date and ct.status = 'pending' loop
    perform set_config('request.jwt.claims', json_build_object('sub', t.collector_id, 'role', 'authenticated')::text, true);
    h := abs(hashtext(t.id::text));
    if h % 10 < 7 then
      perform public.complete_collection_task(t.id, 'paid',
        jsonb_build_object('method', 'cash', 'amount_centavos', greatest(100, t.due_amount_centavos * (5 + h % 6) / 10)),
        null, null, null, now(), gen_random_uuid());
    elsif h % 10 < 9 then
      perform public.complete_collection_task(t.id, 'not_collected', null, 'store_closed', null, null, now(), gen_random_uuid());
    end if;
  end loop;

  -- End of day: staff hand over their cash (now and then a little short).
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  for r in select staff_id, cash_on_hand_centavos from public.v_staff_cash_on_hand loop
    perform public.record_remittance(r.staff_id, r.cash_on_hand_centavos,
      r.cash_on_hand_centavos - case when abs(hashtext(r.staff_id::text || v_date)) % 15 = 0 then 2000 else 0 end,
      null, gen_random_uuid());
  end loop;

  -- Partners read most of their notifications.
  update public.notifications set read_at = now()
   where created_at < now() and read_at is null and abs(hashtext(id::text)) % 5 <> 0;

  -- Fire the at-commit notification triggers now, then move everything made today back to v_date.
  set constraints all immediate;
  if p_days_ago > 0 then
    set local session_replication_role = replica;
    for v_col in
      select c.table_name, string_agg(format('%I = %I - %s', c.column_name, c.column_name,
               case when c.data_type = 'date' then p_days_ago::text else format('interval %L', p_days_ago || ' days') end), ', ') as sets,
             case when c.table_name = 'audit_log' then 'occurred_at' else 'created_at' end as stamp
        from information_schema.columns c
       where c.table_schema = 'public'
         and c.table_name in ('orders', 'order_items', 'order_item_costs', 'deliveries', 'payments', 'ledger_entries',
                              'inventory_movements', 'stock_ins', 'stock_in_items', 'collection_tasks', 'remittances',
                              'notifications', 'audit_log', 'idempotency_keys')
         and c.data_type in ('timestamp with time zone', 'date')
         and c.column_name not in ('task_date', 'promised_date', 'expiry_date')
         and exists (select 1 from information_schema.columns k where k.table_schema = 'public' and k.table_name = c.table_name
                       and k.column_name = case when c.table_name = 'audit_log' then 'occurred_at' else 'created_at' end)
       group by c.table_name
    loop
      execute format('update public.%I set %s where %I = now()', v_col.table_name, v_col.sets, v_col.stamp);
    end loop;
  end if;
end;
$$;
