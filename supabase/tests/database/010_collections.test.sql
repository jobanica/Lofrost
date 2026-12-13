-- Phase 7: collection schedules, daily task generation (Q9, Q10), collector results, remittance (Q12).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(51);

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
update public.partners set status = 'active' where id = '30000000-0000-4000-8000-000000000004';
-- Maria collects from Nena (…1), Jun (…2) and Toril (…4). Mely (…3) has no collector yet.
update public.partners set assigned_collector_id = 'b0000000-0000-4000-8000-00000000000c'
 where id in ('30000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000004');

-- Schedules --------------------------------------------------------------------------------------
-- Seed: Nena weekly Saturday from 2026-12-05; Jun every 2 days from 12-01; Mely daily from 12-01;
-- Toril every 3 days from 12-01.
select is(
  (select string_agg(p.store_name || ':' || private.is_collection_due(p, d.day)::text, ',' order by p.id, d.day)
     from public.partners p
     cross join (values (date '2026-11-28'), (date '2026-12-12'), (date '2026-12-13')) d(day)
    where p.id = '30000000-0000-4000-8000-000000000001'),
  'Aling Nena Sari-Sari:false,Aling Nena Sari-Sari:true,Aling Nena Sari-Sari:false',
  'weekly: only the chosen weekday, not before the start date');
select is((select private.is_collection_due(p, '2026-12-03') and not private.is_collection_due(p, '2026-12-04')
             from public.partners p where id = '30000000-0000-4000-8000-000000000002'), true, 'every 2 days from the start date');
select is((select private.is_collection_due(p, '2026-12-04') and not private.is_collection_due(p, '2026-12-05')
             from public.partners p where id = '30000000-0000-4000-8000-000000000004'), true, 'custom interval (every 3 days)');
select is((select private.is_collection_due(p, '2026-12-01') and private.is_collection_due(p, '2026-12-02')
             and not private.is_collection_due(p, '2026-11-30')
             from public.partners p where id = '30000000-0000-4000-8000-000000000003'), true, 'daily from the start date');

-- Each store owes for one unpaid delivery of 1 Vanilla ------------------------------------------
set local role authenticated;
set local request.jwt.claims to '{"sub":"a0000000-0000-4000-8000-00000000000a","role":"authenticated"}';
do $$
declare p uuid; o uuid;
begin
  perform public.record_stock_in('Supplier', null, public.today_ph(), null,
    '[{"product_id":"20000000-0000-4000-8000-000000000001","qty":10,"unit_cost_centavos":29000,"batch_no":"B1","expiry_date":"2027-01-31"}]',
    gen_random_uuid());
  foreach p in array array['30000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000002',
                           '30000000-0000-4000-8000-000000000003', '30000000-0000-4000-8000-000000000004']::uuid[] loop
    o := (public.place_order('[{"product_id":"20000000-0000-4000-8000-000000000001","qty":1}]', null, p, gen_random_uuid()) ->> 'order_id')::uuid;
    perform public.confirm_order(o, gen_random_uuid());
    perform public.pack_order(o, gen_random_uuid());
    perform public.assign_rider(o, 'b0000000-0000-4000-8000-00000000000b', public.today_ph(), gen_random_uuid());
    perform public.dispatch_order(o, gen_random_uuid());
    perform public.complete_delivery(o, 'Owner', o || '/p.jpg', null, null, null, now(), '{"method":"none"}', gen_random_uuid());
  end loop;
end $$;
-- Jun already sent GCash for everything (waiting for check) → nothing to collect (Q9).
set local request.jwt.claims to '{"sub":"c0000000-0000-4000-8000-000000000002","role":"authenticated"}';
do $$ begin perform public.record_payment(null, 'gcash', 37000, 'JUN123456', '30000000-0000-4000-8000-000000000002/g.jpg', null, null, gen_random_uuid()); end $$;
reset role;
update public.partners set collection_frequency = 'daily', collection_interval_days = null
 where id in ('30000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000004');
update public.partners set status = 'paused' where id = '30000000-0000-4000-8000-000000000004';
set local role authenticated;

-- Generate (Saturday 2026-12-12) ------------------------------------------------------------------
set local request.jwt.claims to '{"sub":"b0000000-0000-4000-8000-00000000000c","role":"authenticated"}';
select throws_ok($$select public.generate_collection_tasks('2026-12-12')$$, '42501', null, 'staff cannot generate tasks');
set local request.jwt.claims to '{"sub":"a0000000-0000-4000-8000-00000000000a","role":"authenticated"}';
select is(public.generate_collection_tasks('2026-12-12'), 3, 'tasks for Nena (Saturday), Mely (daily), Toril (paused but owes)');
select is(public.generate_collection_tasks('2026-12-12'), 0, 'running again makes nothing new');
select is(
  (select string_agg(p.store_name || ':' || t.due_amount_centavos || ':' || coalesce(pr.full_name, 'none'), ',' order by p.id)
     from public.collection_tasks t join public.partners p on p.id = t.partner_id
     left join public.profiles pr on pr.id = t.collector_id where t.task_date = '2026-12-12'),
  'Aling Nena Sari-Sari:38000:Maria Collector,Mely''s Store:38000:none,Toril Corner Eats:38000:Maria Collector',
  'due amount + collector copied; Jun skipped because GCash waiting covers it');
reset role;
set local request.jwt.claims to '';
select is(public.generate_collection_tasks('2026-12-19'), 3, 'runs without a login (pg_cron)');
select is((select count(*) from cron.job where jobname = 'lofrost-collection-tasks' and schedule = '0 22 * * *'), 1::bigint,
  'scheduled at 22:00 UTC = 06:00 Manila');
delete from public.collection_tasks where task_date = '2026-12-19';

do $$ begin
  perform set_config('t.nena', (select id::text from public.collection_tasks where task_date = '2026-12-12' and partner_id = '30000000-0000-4000-8000-000000000001'), true);
  perform set_config('t.mely', (select id::text from public.collection_tasks where task_date = '2026-12-12' and partner_id = '30000000-0000-4000-8000-000000000003'), true);
  perform set_config('t.toril', (select id::text from public.collection_tasks where task_date = '2026-12-12' and partner_id = '30000000-0000-4000-8000-000000000004'), true);
end $$;
set local role authenticated;

-- Who sees what ----------------------------------------------------------------------------------
set local request.jwt.claims to '{"sub":"b0000000-0000-4000-8000-00000000000c","role":"authenticated"}';
select is((select count(*) from public.collection_tasks), 2::bigint, 'Maria sees her 2 tasks');
select throws_like(format($$update public.collection_tasks set status = 'collected' where id = %L$$, current_setting('t.nena')),
  '%permission denied%', 'staff cannot edit tasks directly');
set local request.jwt.claims to '{"sub":"b0000000-0000-4000-8000-00000000000b","role":"authenticated"}';
select is((select count(*) from public.collection_tasks), 0::bigint, 'Pedro sees none');
select throws_ok(format('select public.complete_collection_task(%L, %L, null, null, null, null, now(), gen_random_uuid())', current_setting('t.nena'), 'not_collected'),
  'P0002', 'Collection not found', 'another staff member cannot complete it');
set local request.jwt.claims to '{"sub":"c0000000-0000-4000-8000-000000000002","role":"authenticated"}';
select is((select count(*) from public.collection_tasks), 0::bigint, 'partners see no tasks');
select throws_ok(format('select public.complete_collection_task(%L, %L, null, null, null, null, now(), gen_random_uuid())', current_setting('t.nena'), 'not_collected'),
  '42501', null, 'partners cannot complete tasks');

-- Maria: partial cash at Nena --------------------------------------------------------------------
set local request.jwt.claims to '{"sub":"b0000000-0000-4000-8000-00000000000c","role":"authenticated"}';
select throws_ok(format($$select public.complete_collection_task(%L, 'paid', '{}', null, null, null, now(), gen_random_uuid())$$, current_setting('t.nena')),
  '22023', 'Choose cash or GCash', 'payment needed while the store still owes');
select throws_ok(format($$select public.complete_collection_task(%L, 'paid', '{"method":"cash","amount_centavos":0}', null, null, null, now(), gen_random_uuid())$$, current_setting('t.nena')),
  '22023', 'Enter the amount collected', 'amount must be more than zero');
select is(public.complete_collection_task(current_setting('t.nena')::uuid, 'paid', '{"method":"cash","amount_centavos":20000}',
  null, null, 'Rest next week', now(), 'f0000000-0000-4000-8000-000000000071') ->> 'status', 'partial', 'less than due → partial');
select is(public.complete_collection_task(current_setting('t.nena')::uuid, 'paid', '{"method":"cash","amount_centavos":20000}',
  null, null, null, now(), 'f0000000-0000-4000-8000-000000000071') ->> 'status', 'partial', 'same key → same answer');
select is(
  (select p.source || '/' || p.status || '/' || p.collected_by || '/' || (p.collection_task_id = current_setting('t.nena')::uuid)::text
          || '/' || b.balance_centavos
     from public.payments p, public.get_partner_balances('30000000-0000-4000-8000-000000000001') b where p.method = 'cash'),
  'collection/verified/b0000000-0000-4000-8000-00000000000c/true/18000', 'cash credited at once, held by Maria, linked to the task');
select is((select count(*) from public.payments where method = 'cash'), 1::bigint, 'one payment only');
select throws_ok(format($$select public.complete_collection_task(%L, 'paid', '{"method":"cash","amount_centavos":100}', null, null, null, now(), gen_random_uuid())$$, current_setting('t.nena')),
  '22023', 'This collection is already done', 'a task is done once');
select is((select completed_by::text || '/' || notes from public.collection_tasks where id = current_setting('t.nena')::uuid),
  'b0000000-0000-4000-8000-00000000000c/Rest next week', 'who + note saved');
select is((select cash_on_hand_centavos from public.v_staff_cash_on_hand), 20000::bigint, 'Maria sees her cash on hand');

-- Maria: Toril not collected, promised date (Q10) -------------------------------------------------
select throws_ok(format($$select public.complete_collection_task(%L, 'not_collected', null, null, null, null, now(), gen_random_uuid())$$, current_setting('t.toril')),
  '22023', 'Choose why it was not collected', 'reason required');
select throws_ok(format($$select public.complete_collection_task(%L, 'not_collected', null, 'promised_date', null, null, now(), gen_random_uuid())$$, current_setting('t.toril')),
  '22023', 'Choose the date the store promised to pay', 'promised date required');
select throws_ok(format($$select public.complete_collection_task(%L, 'not_collected', null, 'promised_date', public.today_ph(), null, now(), gen_random_uuid())$$, current_setting('t.toril')),
  '22023', 'The promised date must be after today and within 60 days', 'promised date must be later');
select is(public.complete_collection_task(current_setting('t.toril')::uuid, 'not_collected', null, 'promised_date',
  public.today_ph() + 3, null, now(), gen_random_uuid()) ->> 'status', 'not_collected', 'not collected, promised in 3 days');
reset role;
-- Toril's schedule no longer falls on that day: the promise alone makes the task.
update public.partners set collection_frequency = 'weekly',
       collection_weekday = (extract(isodow from public.today_ph() + 3)::int % 7) + 1, collection_anchor_date = '2026-01-01'
 where id = '30000000-0000-4000-8000-000000000004';
set local role authenticated;
set local request.jwt.claims to '{"sub":"a0000000-0000-4000-8000-00000000000a","role":"authenticated"}';
do $$ begin perform public.generate_collection_tasks(public.today_ph() + 3); end $$;
select is((select count(*) from public.collection_tasks where partner_id = '30000000-0000-4000-8000-000000000004'
             and task_date = public.today_ph() + 3), 1::bigint, 'promised date makes a task that day (Q10)');

-- Mely has no collector: admin assigns Maria, Maria collects by GCash -----------------------------
set local request.jwt.claims to '{"sub":"b0000000-0000-4000-8000-00000000000c","role":"authenticated"}';
select throws_ok(format($$select public.complete_collection_task(%L, 'not_collected', null, 'store_closed', null, null, now(), gen_random_uuid())$$, current_setting('t.mely')),
  'P0002', 'Collection not found', 'unassigned task is not Maria''s');
set local request.jwt.claims to '{"sub":"a0000000-0000-4000-8000-00000000000a","role":"authenticated"}';
update public.collection_tasks set collector_id = 'b0000000-0000-4000-8000-00000000000c' where id = current_setting('t.mely')::uuid;
set local request.jwt.claims to '{"sub":"b0000000-0000-4000-8000-00000000000c","role":"authenticated"}';
select throws_ok(format($$select public.complete_collection_task(%L, 'paid', '{"method":"gcash","amount_centavos":38000,"gcash_ref_no":"MEL123456"}', null, null, null, now(), gen_random_uuid())$$, current_setting('t.mely')),
  '22023', 'Add the GCash screenshot', 'GCash needs the screenshot');
select throws_ok(format($$select public.complete_collection_task(%L, 'paid', '{"method":"gcash","amount_centavos":38000,"gcash_ref_no":"JUN123456","proof_photo_path":"30000000-0000-4000-8000-000000000003/g.jpg"}', null, null, null, now(), gen_random_uuid())$$, current_setting('t.mely')),
  '22023', 'This GCash reference number was already used', 'GCash ref used before');
select is(public.complete_collection_task(current_setting('t.mely')::uuid, 'paid',
  '{"method":"gcash","amount_centavos":38000,"gcash_ref_no":"MEL-123 456","proof_photo_path":"30000000-0000-4000-8000-000000000003/g.jpg"}',
  null, null, null, now(), gen_random_uuid()) ->> 'payment_status', 'pending_verification', 'GCash at collection waits for checking');
select is((select status::text from public.collection_tasks where id = current_setting('t.mely')::uuid), 'collected', 'full amount → collected');
set local request.jwt.claims to '{"sub":"a0000000-0000-4000-8000-00000000000a","role":"authenticated"}';
select is((select coalesce(sum(amount_centavos), 0)::bigint from public.ledger_entries where partner_id = '30000000-0000-4000-8000-000000000003'),
  38000::bigint, 'GCash not on the ledger until checked');

-- Already paid another way: close without a payment ---------------------------------------------
reset role;
insert into public.collection_tasks (partner_id, collector_id, task_date, due_amount_centavos)
values ('30000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-00000000000c', '2026-12-12', 37000);
set local role authenticated;
set local request.jwt.claims to '{"sub":"b0000000-0000-4000-8000-00000000000c","role":"authenticated"}';
select is(public.complete_collection_task(
  (select id from public.collection_tasks where partner_id = '30000000-0000-4000-8000-000000000002' and task_date = '2026-12-12'),
  'paid', '{}', null, null, null, now(), gen_random_uuid()) ->> 'status', 'collected', 'nothing left to collect → closed without payment');
set local request.jwt.claims to '{"sub":"a0000000-0000-4000-8000-00000000000a","role":"authenticated"}';
select is((select count(*) from public.payments where partner_id = '30000000-0000-4000-8000-000000000002'), 1::bigint,
  'no extra payment made');
select is((select actor_id::text from public.audit_log where table_name = 'collection_tasks' and action = 'UPDATE'
             and record_id = current_setting('t.nena') order by id desc limit 1),
  'b0000000-0000-4000-8000-00000000000c', 'audit log records the collector');

-- Remittance (Q12) -------------------------------------------------------------------------------
set local request.jwt.claims to '{"sub":"b0000000-0000-4000-8000-00000000000c","role":"authenticated"}';
select throws_ok($$select public.record_remittance('b0000000-0000-4000-8000-00000000000c', 20000, 20000, null, gen_random_uuid())$$,
  '42501', null, 'staff cannot record a remittance');
set local request.jwt.claims to '{"sub":"a0000000-0000-4000-8000-00000000000a","role":"authenticated"}';
select throws_ok($$select public.record_remittance('b0000000-0000-4000-8000-00000000000c', 10000, 10000, null, gen_random_uuid())$$,
  '22023', 'New cash came in while this page was open. Look at the amount again and save.', 'stale expected amount refused');
select throws_ok($$select public.record_remittance('b0000000-0000-4000-8000-00000000000c', 20000, -1, null, gen_random_uuid())$$,
  '22023', 'Enter the cash you counted', 'counted amount checked');
select is((public.record_remittance('b0000000-0000-4000-8000-00000000000c', 20000, 19000, 'Short ₱10',
  'f0000000-0000-4000-8000-000000000072') ->> 'difference_centavos')::bigint, -1000::bigint, 'shortage of ₱10 recorded');
select is((public.record_remittance('b0000000-0000-4000-8000-00000000000c', 20000, 19000, 'Short ₱10',
  'f0000000-0000-4000-8000-000000000072') ->> 'difference_centavos')::bigint, -1000::bigint, 'same key → same remittance');
select is((select count(*) from public.remittances), 1::bigint, 'one remittance');
select is((select count(*) from public.payments where method = 'cash' and remittance_id is null), 0::bigint, 'cash marked as remitted');
select throws_ok($$select public.record_remittance('b0000000-0000-4000-8000-00000000000c', 0, 0, null, gen_random_uuid())$$,
  '22023', 'There is no cash to remit', 'nothing left to remit');
select is((select coalesce(sum(amount_centavos), 0)::bigint from public.ledger_entries where partner_id = '30000000-0000-4000-8000-000000000001'),
  18000::bigint, 'a shortage never changes the store''s balance');

set local request.jwt.claims to '{"sub":"b0000000-0000-4000-8000-00000000000c","role":"authenticated"}';
select is((select remitted_cash_centavos from public.remittances), 19000::bigint, 'Maria sees her remittance');
select is((select count(*) from public.v_staff_cash_on_hand), 0::bigint, 'and no cash on hand left');
set local request.jwt.claims to '{"sub":"b0000000-0000-4000-8000-00000000000b","role":"authenticated"}';
select is((select count(*) from public.remittances), 0::bigint, 'Pedro does not see Maria''s remittance');

select * from finish();
rollback;
