-- Phase 6: partner GCash upload, admin verify / reject, office cash + GCash, reversals, statement.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(50);

insert into auth.users (id, email) values
  ('a0000000-0000-4000-8000-00000000000a', 'admin@test'),
  ('b0000000-0000-4000-8000-00000000000b', 'rider@test'),
  ('c0000000-0000-4000-8000-000000000001', 'nena@test'),
  ('c0000000-0000-4000-8000-000000000002', 'jun@test');
insert into public.profiles (id, role, full_name, mobile) values
  ('a0000000-0000-4000-8000-00000000000a', 'admin', 'Admin', '+639170000001'),
  ('b0000000-0000-4000-8000-00000000000b', 'staff', 'Pedro Rider', '+639170000002'),
  ('c0000000-0000-4000-8000-000000000001', 'partner', 'Nena', '+639171110001'),
  ('c0000000-0000-4000-8000-000000000002', 'partner', 'Jun', '+639171110002');
update public.partners set profile_id = 'c0000000-0000-4000-8000-000000000001' where id = '30000000-0000-4000-8000-000000000001';
update public.partners set profile_id = 'c0000000-0000-4000-8000-000000000002' where id = '30000000-0000-4000-8000-000000000002';

set local role authenticated;

-- Jun's order of 2 Vanilla (special ₱370) = ₱740, delivered unpaid today -------------------------
set local request.jwt.claims to '{"sub":"a0000000-0000-4000-8000-00000000000a","role":"authenticated"}';
do $$
declare v_order uuid;
begin
  perform public.record_stock_in('Supplier', null, public.today_ph(), null,
    '[{"product_id":"20000000-0000-4000-8000-000000000001","qty":10,"unit_cost_centavos":29000,"batch_no":"B1","expiry_date":"2027-01-31"}]',
    gen_random_uuid());
  v_order := (public.place_order('[{"product_id":"20000000-0000-4000-8000-000000000001","qty":2}]', null,
    '30000000-0000-4000-8000-000000000002', gen_random_uuid()) ->> 'order_id')::uuid;
  perform public.confirm_order(v_order, gen_random_uuid());
  perform public.pack_order(v_order, gen_random_uuid());
  perform public.assign_rider(v_order, 'b0000000-0000-4000-8000-00000000000b', public.today_ph(), gen_random_uuid());
  perform public.dispatch_order(v_order, gen_random_uuid());
  perform public.complete_delivery(v_order, 'Jun', v_order || '/p.jpg', null, null, null, now(), '{"method":"none"}', gen_random_uuid());
end $$;
select is((select balance_centavos from public.get_partner_balances('30000000-0000-4000-8000-000000000002')),
  74000::bigint, 'setup: Jun owes ₱740 after an unpaid delivery');

-- Partner sends GCash --------------------------------------------------------------------------
set local request.jwt.claims to '{"sub":"c0000000-0000-4000-8000-000000000002","role":"authenticated"}';
select throws_ok($$select public.record_payment(null, 'cash', 50000, null, null, null, null, gen_random_uuid())$$,
  '22023', 'Only GCash payments can be sent from the app', 'partner cannot record cash');
select throws_ok($$select public.record_payment('30000000-0000-4000-8000-000000000001', 'gcash', 50000, 'GC1234567',
  '30000000-0000-4000-8000-000000000001/x.jpg', null, null, gen_random_uuid())$$,
  'P0002', 'Store not found', 'partner cannot pay for another store');
select throws_ok($$select public.record_payment(null, 'gcash', 50000, 'GC1234567', null, null, null, gen_random_uuid())$$,
  '22023', 'Add the GCash screenshot', 'partner must add the screenshot');
select throws_ok($$select public.record_payment(null, 'gcash', 50000, 'GC1234567',
  '30000000-0000-4000-8000-000000000001/x.jpg', null, null, gen_random_uuid())$$,
  '22023', 'The GCash screenshot is not for this store', 'screenshot must be in the store''s folder');
select throws_ok($$select public.record_payment(null, 'gcash', 50000, '12 3', '30000000-0000-4000-8000-000000000002/x.jpg', null, null, gen_random_uuid())$$,
  '22023', 'Enter the GCash reference number', 'reference number checked');
select throws_ok($$select public.record_payment(null, 'gcash', 0, 'GC1234567', '30000000-0000-4000-8000-000000000002/x.jpg', null, null, gen_random_uuid())$$,
  '22023', 'Enter the amount paid', 'amount must be more than zero');

do $$ begin perform set_config('t.p1', public.record_payment(null, 'gcash', 50000, 'gc-123 4567',
  '30000000-0000-4000-8000-000000000002/p1.jpg', '2020-01-01', 'sent from my phone',
  'f0000000-0000-4000-8000-000000000001') ->> 'payment_id', true); end $$;
select is(
  (select status::text || '/' || source::text || '/' || gcash_ref_no || '/' || (paid_at > now() - interval '1 minute')::text
     from public.payments where id = current_setting('t.p1')::uuid),
  'pending_verification/partner_upload/GC1234567/true',
  'partner GCash waits for checking, ref cleaned, date picked by partner ignored');
select is(public.record_payment(null, 'gcash', 50000, 'GC1234567', '30000000-0000-4000-8000-000000000002/p1.jpg',
  null, null, 'f0000000-0000-4000-8000-000000000001') ->> 'payment_id', current_setting('t.p1'),
  'same key → same payment (double tap)');
select is((select count(*) from public.payments), 1::bigint, 'only one payment saved');
select throws_ok($$select public.record_payment(null, 'gcash', 1000, 'GC1234567', '30000000-0000-4000-8000-000000000002/p.jpg', null, null, gen_random_uuid())$$,
  '22023', 'This GCash reference number was already used', 'a pending reference cannot be used again');
select is((select balance_centavos::text || '/' || pending_gcash_centavos::text
             from public.get_partner_balances('30000000-0000-4000-8000-000000000002')),
  '74000/50000', 'pending GCash does not lower the balance yet');
select throws_ok(format('select public.verify_gcash_payment(%L, gen_random_uuid())', current_setting('t.p1')),
  '42501', null, 'partner cannot verify');
select throws_like($$update public.payments set status = 'verified'$$, '%permission denied%', 'partner cannot edit payments');

-- Staff cannot record standalone payments (collections come in Phase 7) -------------------------
set local request.jwt.claims to '{"sub":"b0000000-0000-4000-8000-00000000000b","role":"authenticated"}';
select throws_ok($$select public.record_payment('30000000-0000-4000-8000-000000000002', 'cash', 100, null, null, null, null, gen_random_uuid())$$,
  '42501', null, 'staff cannot use record_payment');
select throws_ok($$select public.get_statement('30000000-0000-4000-8000-000000000002', public.today_ph(), public.today_ph())$$,
  '42501', null, 'staff cannot read statements');

-- Admin verifies ---------------------------------------------------------------------------------
set local request.jwt.claims to '{"sub":"a0000000-0000-4000-8000-00000000000a","role":"authenticated"}';
select is(public.verify_gcash_payment(current_setting('t.p1')::uuid, gen_random_uuid()) ->> 'status', 'verified', 'admin verifies');
select is(
  (select amount_centavos::text || '/' || entry_date::text || '/' || (description like 'GCash payment RC-%(ref GC1234567)')::text
     from public.ledger_entries where payment_id = current_setting('t.p1')::uuid),
  '-50000/' || public.today_ph() || '/true', 'verification posts the credit dated the day paid');
select is((select verified_by::text from public.payments where id = current_setting('t.p1')::uuid),
  'a0000000-0000-4000-8000-00000000000a', 'who verified is saved');
select throws_like(format('select public.verify_gcash_payment(%L, gen_random_uuid())', current_setting('t.p1')),
  'Payment RC-% is already received, so this cannot be done.', 'cannot verify twice');
select is((select actor_id::text from public.audit_log where table_name = 'payments' and action = 'UPDATE'
             and record_id = current_setting('t.p1') order by id desc limit 1),
  'a0000000-0000-4000-8000-00000000000a', 'audit log records the admin who verified');

-- Reject → nothing posted, the reference can be sent again ---------------------------------------
set local request.jwt.claims to '{"sub":"c0000000-0000-4000-8000-000000000002","role":"authenticated"}';
do $$ begin perform set_config('t.p2', public.record_payment(null, 'gcash', 10000, 'GC7654321',
  '30000000-0000-4000-8000-000000000002/p2.jpg', null, null, gen_random_uuid()) ->> 'payment_id', true); end $$;
set local request.jwt.claims to '{"sub":"a0000000-0000-4000-8000-00000000000a","role":"authenticated"}';
select throws_ok(format('select public.reject_gcash_payment(%L, %L, gen_random_uuid())', current_setting('t.p2'), '  '),
  '22023', 'Enter the reason, so the store knows what to fix', 'reject needs a reason');
select is(public.reject_gcash_payment(current_setting('t.p2')::uuid, 'Amount not in GCash', gen_random_uuid()) ->> 'status',
  'rejected', 'admin rejects');
select is((select count(*) from public.ledger_entries where payment_id = current_setting('t.p2')::uuid), 0::bigint,
  'rejected payment never reaches the ledger');
select throws_like(format('select public.verify_gcash_payment(%L, gen_random_uuid())', current_setting('t.p2')),
  '% is already rejected%', 'a rejected payment cannot be verified');
set local request.jwt.claims to '{"sub":"c0000000-0000-4000-8000-000000000002","role":"authenticated"}';
select lives_ok($$select public.record_payment(null, 'gcash', 10000, 'GC7654321', '30000000-0000-4000-8000-000000000002/p3.jpg', null, null, gen_random_uuid())$$,
  'after a rejection the same reference can be sent again');
select is((select rejection_reason from public.payments where id = current_setting('t.p2')::uuid), 'Amount not in GCash',
  'partner sees why it was rejected');

-- Admin records office payments ------------------------------------------------------------------
set local request.jwt.claims to '{"sub":"a0000000-0000-4000-8000-00000000000a","role":"authenticated"}';
select throws_ok($$select public.record_payment('30000000-0000-4000-8000-000000000002', 'cash', 100, null, null, public.today_ph() + 1, null, gen_random_uuid())$$,
  '22023', 'The payment date cannot be in the future', 'no future payment date');
select throws_ok($$select public.record_payment(gen_random_uuid(), 'cash', 100, null, null, null, null, gen_random_uuid())$$,
  'P0002', 'Store not found', 'unknown store refused');
do $$ begin perform set_config('t.p4', public.record_payment('30000000-0000-4000-8000-000000000002', 'cash', 30000,
  'ignored', null, public.today_ph() - 1, 'Paid at the office', gen_random_uuid()) ->> 'payment_id', true); end $$;
select is(
  (select p.status::text || '/' || p.source::text || '/' || coalesce(p.collected_by::text, 'none') || '/' || coalesce(p.gcash_ref_no, 'none')
          || '/' || l.amount_centavos || '/' || (l.entry_date = public.today_ph() - 1)::text
     from public.payments p join public.ledger_entries l on l.payment_id = p.id where p.id = current_setting('t.p4')::uuid),
  'verified/office/none/none/-30000/true', 'office cash counts at once, dated the day picked, nothing to remit');
do $$ begin perform set_config('t.p5', public.record_payment('30000000-0000-4000-8000-000000000002', 'gcash', 5000,
  'ADM111111', null, null, null, gen_random_uuid()) ->> 'payment_id', true); end $$;
select is(
  (select p.status::text || '/' || (p.verified_by is not null)::text || '/' || l.amount_centavos
     from public.payments p join public.ledger_entries l on l.payment_id = p.id where p.id = current_setting('t.p5')::uuid),
  'verified/true/-5000', 'GCash recorded by admin counts at once (screenshot optional)');
select throws_ok($$select public.record_payment('30000000-0000-4000-8000-000000000002', 'gcash', 100, 'ADM111111', null, null, null, gen_random_uuid())$$,
  '22023', 'This GCash reference number was already used', 'admin cannot reuse a reference either');
select is((select balance_centavos::text || '/' || pending_gcash_centavos::text
             from public.get_partner_balances('30000000-0000-4000-8000-000000000002')),
  '-11000/10000', 'overpayment shows as advance (Q11); ₱100 still waiting for check');

-- Reversals (Q3) ---------------------------------------------------------------------------------
do $$ begin perform set_config('t.e4',
  (select id::text from public.ledger_entries where payment_id = current_setting('t.p4')::uuid), true); end $$;
select throws_ok(format('select public.reverse_ledger_entry(%s, %L, gen_random_uuid())', current_setting('t.e4'), ''),
  '22023', 'Enter the reason for the correction', 'reversal needs a reason');
select is((public.reverse_ledger_entry(current_setting('t.e4')::bigint, 'Typed the wrong store',
  'f0000000-0000-4000-8000-000000000009') ->> 'amount_centavos')::bigint, 30000::bigint, 'reversal is the opposite amount');
select is((public.reverse_ledger_entry(current_setting('t.e4')::bigint, 'Typed the wrong store',
  'f0000000-0000-4000-8000-000000000009') ->> 'amount_centavos')::bigint, 30000::bigint, 'same key → same reversal');
select is(
  (select entry_type::text || '/' || entry_date::text || '/' || description from public.ledger_entries
    where reverses_entry_id = current_setting('t.e4')::bigint),
  'reversal/' || public.today_ph() || '/Correction of Cash payment ' ||
    (select receipt_no from public.payments where id = current_setting('t.p4')::uuid) || ': Typed the wrong store',
  'reversal dated today with the reason');
select throws_ok(format('select public.reverse_ledger_entry(%s, %L, gen_random_uuid())', current_setting('t.e4'), 'again'),
  '22023', 'This entry was already reversed', 'an entry can be reversed once');
select throws_ok(format('select public.reverse_ledger_entry(%s, %L, gen_random_uuid())',
  (select id from public.ledger_entries where reverses_entry_id = current_setting('t.e4')::bigint), 'undo'),
  '22023', 'A correction cannot be reversed', 'a reversal cannot be reversed');
select throws_ok($$select public.reverse_ledger_entry(-1, 'x', gen_random_uuid())$$, 'P0002', 'Entry not found', 'unknown entry');
select is((select balance_centavos from public.get_partner_balances('30000000-0000-4000-8000-000000000002')),
  19000::bigint, 'balance after the correction: 740 − 500 − 50 = ₱190');

-- Statement --------------------------------------------------------------------------------------
select is(
  (select (s ->> 'opening_centavos') || '/' || (s ->> 'charges_centavos') || '/' || (s ->> 'credits_centavos') || '/'
          || (s ->> 'closing_centavos') || '/' || (s ->> 'pending_gcash_centavos') || '/' || jsonb_array_length(s -> 'entries')
     from public.get_statement('30000000-0000-4000-8000-000000000002', public.today_ph(), public.today_ph()) s),
  '-30000/104000/55000/19000/10000/4',
  'statement for today: opening (yesterday''s cash), charges, credits, closing, pending');
select is(
  (select string_agg((e ->> 'entry_type') || ':' || (e ->> 'balance_centavos'), ',' order by ord)
     from jsonb_array_elements((public.get_statement('30000000-0000-4000-8000-000000000002', public.today_ph(), public.today_ph())) -> 'entries')
          with ordinality as x(e, ord)),
  'order_charge:44000,payment:-6000,payment:-11000,reversal:19000', 'running balance per line');
select is(
  (select (e ->> 'reversed') || '/' || (e ->> 'receipt_no' like 'RC-%')::text
     from jsonb_array_elements((public.get_statement('30000000-0000-4000-8000-000000000002', public.today_ph() - 1, public.today_ph() - 1)) -> 'entries') e),
  'true/true', 'reversed entries are flagged and carry their receipt no.');
select is(
  (select (s -> 'closing_centavos')::bigint from public.get_statement('30000000-0000-4000-8000-000000000002', public.today_ph() - 30, public.today_ph()) s),
  (select balance_centavos from public.get_partner_balances('30000000-0000-4000-8000-000000000002')),
  'closing balance = ledger balance');
select throws_ok($$select public.get_statement('30000000-0000-4000-8000-000000000002', public.today_ph(), public.today_ph() - 1)$$,
  '22023', 'Choose a start date on or before the end date', 'dates checked');

set local request.jwt.claims to '{"sub":"c0000000-0000-4000-8000-000000000002","role":"authenticated"}';
select is((public.get_statement('30000000-0000-4000-8000-000000000002', public.today_ph() - 30, public.today_ph()) ->> 'closing_centavos')::bigint,
  19000::bigint, 'partner reads own statement');
select throws_ok($$select public.get_statement('30000000-0000-4000-8000-000000000001', public.today_ph(), public.today_ph())$$,
  'P0002', 'Store not found', 'partner cannot read another store''s statement');
select throws_ok($$select public.reverse_ledger_entry(1, 'x', gen_random_uuid())$$, '42501', null, 'partner cannot reverse');

set local request.jwt.claims to '{"sub":"c0000000-0000-4000-8000-000000000001","role":"authenticated"}';
select is((select count(*) from public.payments), 0::bigint, 'Nena sees none of Jun''s payments');

select * from finish();
rollback;
