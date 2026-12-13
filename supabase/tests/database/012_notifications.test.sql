-- Phase 9: notifications (triggers, balance reminders, dispatcher API, push subscriptions).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
-- Notification triggers are deferred to commit; a test never commits, so after each action
-- `set constraints all immediate` fires the waiting ones (as a commit would), then back to deferred.

select plan(37);

insert into auth.users (id, email) values
  ('a0000000-0000-4000-8000-00000000000a', 'admin@test'),
  ('a0000000-0000-4000-8000-00000000000b', 'admin2@test'),
  ('b0000000-0000-4000-8000-00000000000b', 'pedro@test'),
  ('c0000000-0000-4000-8000-000000000001', 'nena@test'),
  ('c0000000-0000-4000-8000-000000000002', 'jun@test');
insert into public.profiles (id, role, full_name, mobile) values
  ('a0000000-0000-4000-8000-00000000000a', 'admin', 'Admin', '+639170000001'),
  ('a0000000-0000-4000-8000-00000000000b', 'admin', 'Admin Two', '+639170000009'),
  ('b0000000-0000-4000-8000-00000000000b', 'staff', 'Pedro Rider', '+639170000002'),
  ('c0000000-0000-4000-8000-000000000001', 'partner', 'Nena', '+639171110001'),
  ('c0000000-0000-4000-8000-000000000002', 'partner', 'Jun', '+639171110002');
update public.partners set profile_id = 'c0000000-0000-4000-8000-000000000001' where id = '30000000-0000-4000-8000-000000000001';
update public.partners set profile_id = 'c0000000-0000-4000-8000-000000000002' where id = '30000000-0000-4000-8000-000000000002';

select is(private.format_peso(123450), '₱1,234.50', 'peso text for messages');
select is(private.format_peso(-5), '-₱0.05', 'negative peso text');

-- Stock: 6 Vanilla, alert at 5 (threshold lowered for the test).
update public.products set low_stock_threshold = 5 where id = '20000000-0000-4000-8000-000000000001';
set local role authenticated;
set local request.jwt.claims to '{"sub":"a0000000-0000-4000-8000-00000000000a","role":"authenticated"}';
select public.record_stock_in('Supplier', null, public.today_ph(), null,
  '[{"product_id":"20000000-0000-4000-8000-000000000001","qty":6,"unit_cost_centavos":29000,"batch_no":"B1","expiry_date":"2027-06-30"}]',
  gen_random_uuid());

-- New order by the store → both admins; nothing for the store ----------------------------------
set local request.jwt.claims to '{"sub":"c0000000-0000-4000-8000-000000000002","role":"authenticated"}';
select set_config('t.o1', public.place_order('[{"product_id":"20000000-0000-4000-8000-000000000001","qty":2}]', null, null, gen_random_uuid()) ->> 'order_id', true);
set constraints all immediate; set constraints all deferred;
reset role;
select is((select count(*)::int from public.notifications where type = 'order_placed'), 2, 'a store order notifies every admin');
select is((select body from public.notifications where type = 'order_placed' and recipient_id = 'a0000000-0000-4000-8000-00000000000a'),
  'Kuya Jun Snack Hub ordered ₱740.00. Please confirm it.', 'the message has the final order total (special price)');
select is((select bool_and(sent_at is not null) from public.notifications where type = 'order_placed'), true,
  'admin notifications are in-app only (nothing to send)');

-- An order encoded by admin does not notify admins.
set local role authenticated;
set local request.jwt.claims to '{"sub":"a0000000-0000-4000-8000-00000000000a","role":"authenticated"}';
select set_config('t.o2', public.place_order('[{"product_id":"20000000-0000-4000-8000-000000000001","qty":1}]', null, '30000000-0000-4000-8000-000000000001', gen_random_uuid()) ->> 'order_id', true);
set constraints all immediate; set constraints all deferred;
reset role;
select is((select count(*)::int from public.notifications where type = 'order_placed'), 2, 'orders encoded by admin do not notify admins');

-- Confirm, send out, deliver with cash → the store hears each step -------------------------------
set local role authenticated;
set local request.jwt.claims to '{"sub":"a0000000-0000-4000-8000-00000000000a","role":"authenticated"}';
select public.confirm_order(current_setting('t.o1')::uuid, gen_random_uuid());
set constraints all immediate; set constraints all deferred;
reset role;
select is((select title || ' | ' || body || ' | ' || link from public.notifications
            where type = 'order_confirmed' and recipient_id = 'c0000000-0000-4000-8000-000000000002'),
  'Order confirmed | Your order ' || (select order_no from public.orders where id = current_setting('t.o1')::uuid)
    || ' (₱740.00) is confirmed. We are preparing it. | /partner/orders/' || current_setting('t.o1'),
  'store: order confirmed, with link to the order');
select is((select sent_at from public.notifications where type = 'order_confirmed'), null::timestamptz,
  'store notifications wait for push / SMS sending');

set local role authenticated;
set local request.jwt.claims to '{"sub":"a0000000-0000-4000-8000-00000000000a","role":"authenticated"}';
select public.pack_order(current_setting('t.o1')::uuid, gen_random_uuid());
select public.assign_rider(current_setting('t.o1')::uuid, 'b0000000-0000-4000-8000-00000000000b', public.today_ph(), gen_random_uuid());
select public.dispatch_order(current_setting('t.o1')::uuid, gen_random_uuid());
set constraints all immediate; set constraints all deferred;
reset role;
select is((select count(*)::int from public.notifications where recipient_id = 'c0000000-0000-4000-8000-000000000002'), 2,
  'packing and assigning a rider send nothing; out for delivery does');
select is((select title from public.notifications where type = 'order_out_for_delivery'), 'Order on the way', 'store: order on the way');
-- 6 → 4 packs: crosses the alert level of 5.
select is((select count(*)::int from public.notifications where type = 'low_stock'), 2, 'low stock: every admin, when stock drops to the alert level');
select is((select body from public.notifications where type = 'low_stock' limit 1), 'Only 4 pack left (alert at 5).', 'low stock message');

set local role authenticated;
set local request.jwt.claims to '{"sub":"b0000000-0000-4000-8000-00000000000b","role":"authenticated"}';
select public.complete_delivery(current_setting('t.o1')::uuid, 'Jun', current_setting('t.o1') || '/p.jpg', null, null, null, now(),
  '{"method":"cash","amount_centavos":50000}', gen_random_uuid());
set constraints all immediate; set constraints all deferred;
reset role;
select is((select body from public.notifications where type = 'payment_received'),
  'Thank you! We received ₱500.00 cash. Receipt ' || (select receipt_no from public.payments where order_id = current_setting('t.o1')::uuid)
    || '. Balance now: ₱240.00.', 'store: cash at delivery received, with the balance after it');

-- Dispatching the second order (4 → 3) does not alert again.
set local role authenticated;
set local request.jwt.claims to '{"sub":"a0000000-0000-4000-8000-00000000000a","role":"authenticated"}';
select public.confirm_order(current_setting('t.o2')::uuid, gen_random_uuid());
select public.pack_order(current_setting('t.o2')::uuid, gen_random_uuid());
select public.assign_rider(current_setting('t.o2')::uuid, 'b0000000-0000-4000-8000-00000000000b', public.today_ph(), gen_random_uuid());
select public.dispatch_order(current_setting('t.o2')::uuid, gen_random_uuid());
set constraints all immediate; set constraints all deferred;
reset role;
select is((select count(*)::int from public.notifications where type = 'low_stock'), 2, 'low stock alerts once, not on every movement below');
select is((select count(*)::int from public.notifications where type = 'order_confirmed'), 2, 'admin-encoded orders still notify the store');

-- GCash from the store → admins; verified → store ---------------------------------------------
set local role authenticated;
set local request.jwt.claims to '{"sub":"c0000000-0000-4000-8000-000000000002","role":"authenticated"}';
select set_config('t.g', public.record_payment(null, 'gcash', 24000, '1234 567 890', '30000000-0000-4000-8000-000000000002/g.jpg', null, null, gen_random_uuid()) ->> 'payment_id', true);
set constraints all immediate; set constraints all deferred;
reset role;
select is((select count(*)::int || ' ' || min(body) from public.notifications where type = 'gcash_proof_uploaded'),
  '2 Kuya Jun Snack Hub sent ₱240.00 by GCash (ref 1234567890).', 'GCash to check: every admin');
select is((select count(*)::int from public.notifications where type = 'payment_received'), 1, 'GCash waiting for check is not "received" yet');
set local role authenticated;
set local request.jwt.claims to '{"sub":"a0000000-0000-4000-8000-00000000000a","role":"authenticated"}';
select public.verify_gcash_payment(current_setting('t.g')::uuid, gen_random_uuid());
set constraints all immediate; set constraints all deferred;
reset role;
select is((select body from public.notifications where type = 'payment_received' and data ->> 'payment_id' = current_setting('t.g')),
  'Thank you! We received ₱240.00 by GCash. Receipt ' || (select receipt_no from public.payments where id = current_setting('t.g')::uuid)
    || '. You owe nothing now.', 'store: GCash received after the check');

-- Remittance: short → admins; exact → nothing ---------------------------------------------------
set local role authenticated;
set local request.jwt.claims to '{"sub":"a0000000-0000-4000-8000-00000000000a","role":"authenticated"}';
select public.record_remittance('b0000000-0000-4000-8000-00000000000b', 50000, 45000, null, gen_random_uuid());
set constraints all immediate; set constraints all deferred;
reset role;
select is((select count(*)::int || ' ' || min(title) || ' ' || min(body) from public.notifications where type = 'remittance_shortage'),
  '2 Cash short: ₱50.00 Pedro Rider handed over ₱450.00 but ₱500.00 was expected.', 'remittance shortage: every admin');

-- Who sees what ---------------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims to '{"sub":"c0000000-0000-4000-8000-000000000002","role":"authenticated"}';
select is((select count(*)::int from public.notifications), 4, 'a store sees only its own notifications');
update public.notifications set read_at = now() where type = 'order_confirmed';
select is((select count(*)::int from public.notifications where read_at is not null), 1, 'a store can mark its notifications read');
select throws_ok($$update public.notifications set title = 'x'$$, '42501', null, 'a store cannot change the text');
set local request.jwt.claims to '{"sub":"b0000000-0000-4000-8000-00000000000b","role":"authenticated"}';
select is((select count(*)::int from public.notifications), 0, 'staff see none of the store or admin notifications');
update public.notifications set read_at = now();
set constraints all immediate; set constraints all deferred;
reset role;
select is((select count(*)::int from public.notifications where read_at is not null), 1, 'nobody can mark someone else''s notification read');
set local role authenticated;

-- Balance reminders (the evening before a collection) ------------------------------------------
-- Jun now owes nothing. Nena owes ₱380 (admin order) and is collected daily from today.
set constraints all immediate; set constraints all deferred;
reset role;
update public.partners set collection_frequency = 'daily', collection_weekday = null, collection_anchor_date = public.today_ph()
 where id in ('30000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000003');
set local role authenticated;
set local request.jwt.claims to '{"sub":"b0000000-0000-4000-8000-00000000000b","role":"authenticated"}';
select set_config('t.o2done', public.complete_delivery(current_setting('t.o2')::uuid, 'Nena', current_setting('t.o2') || '/p.jpg', null, null, null, now(),
  '{"method":"none"}', gen_random_uuid())::text, true);
select throws_ok('select public.send_balance_reminders()', '42501', null, 'staff cannot send reminders');
set local request.jwt.claims to '';
select is(public.send_balance_reminders(), 1, 'pg_cron (no login): only stores that owe and have a login are reminded');
reset role;
select is((select body from public.notifications where type = 'balance_reminder'),
  'Our collector will visit tomorrow, ' || to_char(public.today_ph() + 1, 'Dy Mon FMDD') || '. Please prepare ₱380.00, or pay with GCash in the app.',
  'reminder: date and amount to prepare');
set local role authenticated;
set local request.jwt.claims to '';
select is(public.send_balance_reminders(), 0, 'running it again sends no second reminder for the same day');
reset role;
select is((select count(*)::int from cron.job where jobname = 'lofrost-balance-reminders' and schedule = '0 10 * * *'), 1,
  'reminders run at 6:00 PM Manila');

-- Push subscriptions ----------------------------------------------------------------------------
set local request.jwt.claims to '{"sub":"c0000000-0000-4000-8000-000000000001","role":"authenticated"}';
select throws_ok($$select public.save_push_subscription('http://evil.test/x', 'k', 'a', null)$$, '22023', null, 'push address must be https');
select public.save_push_subscription('https://push.example/abc', 'p256', 'auth1', 'Android');
set local request.jwt.claims to '{"sub":"c0000000-0000-4000-8000-000000000002","role":"authenticated"}';
select public.save_push_subscription('https://push.example/jun', 'p256j', 'authj', 'Android');
set constraints all immediate; set constraints all deferred;
reset role;
select is((select string_agg(profile_id::text || '@' || endpoint, ',' order by endpoint) from public.push_subscriptions),
  'c0000000-0000-4000-8000-000000000001@https://push.example/abc,c0000000-0000-4000-8000-000000000002@https://push.example/jun',
  'each phone saved for whoever turned notifications on');

-- Dispatcher (service role) ---------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims to '{"sub":"a0000000-0000-4000-8000-00000000000a","role":"authenticated"}';
select throws_ok('select * from public.claim_outgoing_notifications(10)', '42501', null, 'only the server (service role) can claim notifications to send');
set constraints all immediate; set constraints all deferred;
reset role;
set local role service_role;
create temp table claimed on commit drop as select * from public.claim_outgoing_notifications(50);
select is((select count(*)::int || ' ' || bool_and(sms_to is null) from claimed), '7 true',
  'claims every store notification once; no SMS while SMS is off');
select is((select subscriptions from claimed where type = 'balance_reminder'),
  '[{"auth": "auth1", "p256dh": "p256", "endpoint": "https://push.example/abc"}]'::jsonb, 'with the phones to push to');
select is((select count(*)::int from public.claim_outgoing_notifications(50)), 0, 'a claimed notification is not sent twice');
set constraints all immediate; set constraints all deferred;
reset role;
update public.app_settings set sms_enabled = true;
insert into public.notifications (recipient_id, type, title, body) values ('c0000000-0000-4000-8000-000000000001', 'balance_reminder', 'T', 'B');
set local role service_role;
select is((select sms_to from public.claim_outgoing_notifications(50)), '+639171110001', 'with SMS on, the store''s mobile is given');
select public.log_sms('+639171110001', 'T: B', 'console', true, null);
select public.remove_push_subscription('https://push.example/abc');
set constraints all immediate; set constraints all deferred;
reset role;
select is((select provider || ' ' || status from public.sms_messages), 'console sent', 'SMS attempts are logged');

select * from finish();
rollback;
