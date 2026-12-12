-- Phase 5: confirm → pack → assign rider → dispatch (stock out, cost snapshot) → deliver
-- (proof, ledger charge, cash / GCash / unpaid), admin edits and late cancellations.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(52);

insert into auth.users (id, email) values
  ('a0000000-0000-4000-8000-00000000000a', 'admin@test'),
  ('b0000000-0000-4000-8000-00000000000b', 'rider1@test'),
  ('b0000000-0000-4000-8000-00000000000c', 'rider2@test'),
  ('c0000000-0000-4000-8000-000000000001', 'nena@test'),
  ('c0000000-0000-4000-8000-000000000002', 'jun@test');
insert into public.profiles (id, role, full_name, mobile) values
  ('a0000000-0000-4000-8000-00000000000a', 'admin', 'Admin', '+639170000001'),
  ('b0000000-0000-4000-8000-00000000000b', 'staff', 'Pedro Rider', '+639170000002'),
  ('b0000000-0000-4000-8000-00000000000c', 'staff', 'Other Rider', '+639170000003'),
  ('c0000000-0000-4000-8000-000000000001', 'partner', 'Nena', '+639171110001'),
  ('c0000000-0000-4000-8000-000000000002', 'partner', 'Jun', '+639171110002');
update public.partners set profile_id = 'c0000000-0000-4000-8000-000000000001' where id = '30000000-0000-4000-8000-000000000001';
update public.partners set profile_id = 'c0000000-0000-4000-8000-000000000002' where id = '30000000-0000-4000-8000-000000000002';

set local role authenticated;

-- Warehouse: 10 Vanilla, 5 cone boxes.
set local request.jwt.claims to '{"sub":"a0000000-0000-4000-8000-00000000000a","role":"authenticated"}';
do $$ begin perform public.record_stock_in('Supplier', null, public.today_ph(), null,
  '[{"product_id":"20000000-0000-4000-8000-000000000001","qty":10,"unit_cost_centavos":29000,"batch_no":"B1","expiry_date":"2027-01-31"},
    {"product_id":"20000000-0000-4000-8000-000000000004","qty":5,"unit_cost_centavos":16500}]', gen_random_uuid()); end $$;

-- Jun orders 2 Vanilla (special ₱370) + 1 cone box (₱225) = ₱965.
set local request.jwt.claims to '{"sub":"c0000000-0000-4000-8000-000000000002","role":"authenticated"}';
do $$ begin perform set_config('t.o1', public.place_order(
  '[{"product_id":"20000000-0000-4000-8000-000000000001","qty":2},{"product_id":"20000000-0000-4000-8000-000000000004","qty":1}]',
  null, null, gen_random_uuid()) ->> 'order_id', true); end $$;
select throws_ok(format('select public.confirm_order(%L, gen_random_uuid())', current_setting('t.o1')),
  '42501', null, 'partner cannot confirm orders');

-- Admin: edit while pending, confirm, pack ---------------------------------------------------------
set local request.jwt.claims to '{"sub":"a0000000-0000-4000-8000-00000000000a","role":"authenticated"}';
select is(
  (public.update_order_items(current_setting('t.o1')::uuid,
     jsonb_build_array(jsonb_build_object('order_item_id',
       (select id from public.order_items where order_id = current_setting('t.o1')::uuid
          and product_id = '20000000-0000-4000-8000-000000000004'), 'qty', 3)),
     gen_random_uuid()) ->> 'total_centavos')::bigint,
  141500::bigint, 'admin changes cones to 3: total 2×₱370 + 3×₱225 = ₱1,415 (prices as ordered)'
);
select throws_ok(
  format($$select public.update_order_items(%L, (select jsonb_agg(jsonb_build_object('order_item_id', id, 'qty', 0))
            from public.order_items where order_id = %L), gen_random_uuid())$$, current_setting('t.o1'), current_setting('t.o1')),
  '22023', 'An order needs at least one item. To remove everything, cancel the order.', 'cannot remove every line');
select throws_ok(
  format($$select public.update_order_items(%L, '[{"order_item_id":"%s","qty":1}]', gen_random_uuid())$$,
         current_setting('t.o1'), gen_random_uuid()),
  '22023', 'An item is not part of this order', 'lines of other orders cannot be changed');

select is(public.confirm_order(current_setting('t.o1')::uuid, 'f0000000-0000-4000-8000-000000000001') ->> 'status',
  'confirmed', 'admin confirms');
select is(public.confirm_order(current_setting('t.o1')::uuid, 'f0000000-0000-4000-8000-000000000001') ->> 'status',
  'confirmed', 'repeated confirm key returns the same result');
select throws_ok(format('select public.confirm_order(%L, gen_random_uuid())', current_setting('t.o1')),
  '22023', null, 'cannot confirm twice');
select throws_ok(format('select public.dispatch_order(%L, gen_random_uuid())', current_setting('t.o1')),
  '22023', null, 'cannot send out before packing');
select is(public.pack_order(current_setting('t.o1')::uuid, gen_random_uuid()) ->> 'status', 'packed', 'admin packs');
select throws_ok(
  format($$select public.update_order_items(%L, '[]', gen_random_uuid())$$, current_setting('t.o1')),
  '22023', null, 'items cannot change after packing');
select throws_ok(format('select public.dispatch_order(%L, gen_random_uuid())', current_setting('t.o1')),
  '22023', 'Assign a rider and delivery date first', 'cannot send out without a rider');
select throws_ok(
  format('select public.assign_rider(%L, %L, public.today_ph(), gen_random_uuid())', current_setting('t.o1'), 'c0000000-0000-4000-8000-000000000001'),
  '22023', 'Choose an active rider', 'a partner cannot be the rider');
select throws_ok(
  format('select public.assign_rider(%L, %L, public.today_ph() - 1, gen_random_uuid())', current_setting('t.o1'), 'b0000000-0000-4000-8000-00000000000b'),
  '22023', 'The delivery date cannot be in the past', 'delivery date cannot be in the past');
select lives_ok(
  format('select public.assign_rider(%L, %L, public.today_ph(), gen_random_uuid())', current_setting('t.o1'), 'b0000000-0000-4000-8000-00000000000b'),
  'admin assigns rider for today');

-- Dispatch: stock out + cost snapshot ------------------------------------------------------------
select is(public.dispatch_order(current_setting('t.o1')::uuid, gen_random_uuid()) ->> 'status',
  'out_for_delivery', 'admin sends the order out');
select is((select qty_on_hand from public.v_stock_levels where product_id = '20000000-0000-4000-8000-000000000001'),
  8, 'vanilla stock 10 → 8');
select is((select qty_on_hand from public.v_stock_levels where product_id = '20000000-0000-4000-8000-000000000004'),
  2, 'cone stock 5 → 2');
select is(
  (select count(*) from public.inventory_movements where order_id = current_setting('t.o1')::uuid and movement_type = 'order_out'),
  2::bigint, 'one order_out movement per line, linked to the order');
select is(
  (select c.unit_cost_centavos from public.order_item_costs c join public.order_items i on i.id = c.order_item_id
    where i.order_id = current_setting('t.o1')::uuid and i.product_id = '20000000-0000-4000-8000-000000000001'),
  29000::bigint, 'cost price copied at dispatch');

-- Nena's order needs more than is left: refused, nothing taken.
set local request.jwt.claims to '{"sub":"c0000000-0000-4000-8000-000000000001","role":"authenticated"}';
do $$ begin perform set_config('t.o2', public.place_order(
  '[{"product_id":"20000000-0000-4000-8000-000000000001","qty":9},{"product_id":"20000000-0000-4000-8000-000000000004","qty":1}]',
  null, null, gen_random_uuid()) ->> 'order_id', true); end $$;
set local request.jwt.claims to '{"sub":"a0000000-0000-4000-8000-00000000000a","role":"authenticated"}';
do $$ begin
  perform public.confirm_order(current_setting('t.o2')::uuid, gen_random_uuid());
  perform public.pack_order(current_setting('t.o2')::uuid, gen_random_uuid());
  perform public.assign_rider(current_setting('t.o2')::uuid, 'b0000000-0000-4000-8000-00000000000c', public.today_ph(), gen_random_uuid());
end $$;
select throws_ok(format('select public.dispatch_order(%L, gen_random_uuid())', current_setting('t.o2')),
  '22023', 'Not enough stock of Vanilla Premix 1kg: only 8 pack on hand.', 'not enough stock blocks Out for delivery');
select is((select qty_on_hand from public.v_stock_levels where product_id = '20000000-0000-4000-8000-000000000004'),
  2, 'refused dispatch takes nothing (cones still 2)');
select is((select status::text from public.orders where id = current_setting('t.o2')::uuid), 'packed', 'order stays packed');

-- Riders -----------------------------------------------------------------------------------------
set local request.jwt.claims to '{"sub":"b0000000-0000-4000-8000-00000000000b","role":"authenticated"}';
select is((select count(*) from public.orders), 1::bigint, 'rider sees only orders assigned to them');
select is((select store_name from public.partners), 'Kuya Jun Snack Hub', 'rider sees the store they deliver to');
select throws_ok(format('select public.dispatch_order(%L, gen_random_uuid())', current_setting('t.o1')),
  '42501', null, 'rider cannot dispatch');

set local request.jwt.claims to '{"sub":"b0000000-0000-4000-8000-00000000000c","role":"authenticated"}';
select throws_ok(
  format($$select public.complete_delivery(%L, 'Jun', %L, null, null, null, now(), '{"method":"none"}', gen_random_uuid())$$,
         current_setting('t.o1'), current_setting('t.o1') || '/p.jpg'),
  'P0002', 'Order not found', 'another rider cannot deliver this order');

set local request.jwt.claims to '{"sub":"b0000000-0000-4000-8000-00000000000b","role":"authenticated"}';
select throws_ok(
  format($$select public.complete_delivery(%L, 'Jun', '', null, null, null, now(), '{"method":"none"}', gen_random_uuid())$$, current_setting('t.o1')),
  '22023', 'Take a photo of the delivered items', 'photo is required');
select throws_ok(
  format($$select public.complete_delivery(%L, 'Jun', 'other-order/p.jpg', null, null, null, now(), '{"method":"none"}', gen_random_uuid())$$, current_setting('t.o1')),
  '22023', 'The delivery photo is not for this order', 'photo must be in this order''s folder');
select throws_ok(
  format($$select public.complete_delivery(%L, '  ', %L, null, null, null, now(), '{"method":"none"}', gen_random_uuid())$$,
         current_setting('t.o1'), current_setting('t.o1') || '/p.jpg'),
  '22023', 'Enter the name of the person who received the order', 'receiver name is required');
select throws_ok(
  format($$select public.complete_delivery(%L, 'Jun', %L, null, null, null, now(), '{"method":"cash","amount_centavos":0}', gen_random_uuid())$$,
         current_setting('t.o1'), current_setting('t.o1') || '/p.jpg'),
  '22023', 'Enter the amount paid', 'cash amount must be more than zero');

-- Partial cash ₱1,000 of ₱1,415.
select is(
  public.complete_delivery(current_setting('t.o1')::uuid, ' Jun Reyes ', current_setting('t.o1') || '/p.jpg',
    7.112134, 125.615321, 8.5, now() - interval '5 minutes', '{"method":"cash","amount_centavos":100000}',
    'f0000000-0000-4000-8000-000000000002') ->> 'payment_status',
  'verified', 'rider records delivery with partial cash'
);
select is(
  public.complete_delivery(current_setting('t.o1')::uuid, 'Jun', 'x', null, null, null, now(), '{"method":"none"}',
    'f0000000-0000-4000-8000-000000000002') ->> 'status',
  'delivered', 'repeated delivery key returns the first result'
);
select results_eq(
  format($$select receiver_name, rider_id, latitude, gps_accuracy_m from public.deliveries where order_id = %L$$, current_setting('t.o1')),
  $$values ('Jun Reyes', 'b0000000-0000-4000-8000-00000000000b'::uuid, 7.112134::numeric, 8.5::numeric)$$,
  'proof saved: receiver, rider, GPS'
);
select is(
  (select balance_centavos from public.get_partner_balances('30000000-0000-4000-8000-000000000002')),
  41500::bigint, 'rider sees the store''s balance: ₱1,415 − ₱1,000 = ₱415'
);
select results_eq(
  $$select source::text, collected_by, status::text, receipt_no ~ '^RC-\d{6}$' from public.payments$$,
  $$values ('delivery', 'b0000000-0000-4000-8000-00000000000b'::uuid, 'verified', true)$$,
  'cash payment: from delivery, collected by the rider, with a receipt number'
);
select is((select cash_on_hand_centavos from public.v_staff_cash_on_hand), 100000::bigint, 'rider now holds ₱1,000 cash');
select throws_ok(
  format($$select public.complete_delivery(%L, 'Jun', %L, null, null, null, now(), '{"method":"none"}', gen_random_uuid())$$,
         current_setting('t.o1'), current_setting('t.o1') || '/p.jpg'),
  '22023', null, 'cannot deliver twice');

-- Partner Jun sees the result ----------------------------------------------------------------------
set local request.jwt.claims to '{"sub":"c0000000-0000-4000-8000-000000000002","role":"authenticated"}';
select results_eq(
  $$select entry_type::text, amount_centavos, entry_date = public.today_ph() from public.ledger_entries order by id$$,
  $$values ('order_charge', 141500::bigint, true), ('payment', -100000::bigint, true)$$,
  'ledger: charge on delivery day, then the cash payment'
);
select is((select status::text from public.orders where id = current_setting('t.o1')::uuid), 'delivered', 'partner sees Delivered');
select is((select receiver_name from public.deliveries), 'Jun Reyes', 'partner sees who received it');

-- GCash at delivery: pending, not on the ledger yet -------------------------------------------------
do $$ begin perform set_config('t.o3', public.place_order(
  '[{"product_id":"20000000-0000-4000-8000-000000000004","qty":1}]', null, null, gen_random_uuid()) ->> 'order_id', true); end $$;
set local request.jwt.claims to '{"sub":"a0000000-0000-4000-8000-00000000000a","role":"authenticated"}';
do $$ begin
  perform public.confirm_order(current_setting('t.o3')::uuid, gen_random_uuid());
  perform public.pack_order(current_setting('t.o3')::uuid, gen_random_uuid());
  perform public.assign_rider(current_setting('t.o3')::uuid, 'b0000000-0000-4000-8000-00000000000b', public.today_ph(), gen_random_uuid());
  perform public.dispatch_order(current_setting('t.o3')::uuid, gen_random_uuid());
end $$;
set local request.jwt.claims to '{"sub":"b0000000-0000-4000-8000-00000000000b","role":"authenticated"}';
select throws_ok(
  format($$select public.complete_delivery(%L, 'Jun', %L, null, null, null, now(),
           '{"method":"gcash","amount_centavos":22500,"gcash_ref_no":"1234567890123"}', gen_random_uuid())$$,
         current_setting('t.o3'), current_setting('t.o3') || '/p.jpg'),
  '22023', 'Add the GCash screenshot', 'GCash needs the screenshot');
select is(
  public.complete_delivery(current_setting('t.o3')::uuid, 'Jun', current_setting('t.o3') || '/p.jpg', null, null, null, now(),
    '{"method":"gcash","amount_centavos":22500,"gcash_ref_no":"1234 5678-90123","proof_photo_path":"30000000-0000-4000-8000-000000000002/g.jpg"}',
    gen_random_uuid()) ->> 'payment_status',
  'pending_verification', 'GCash at delivery waits for admin verification'
);
select is((select gcash_ref_no from public.payments where method = 'gcash'), '1234567890123', 'GCash ref stored without spaces/dashes');
select results_eq(
  $$select balance_centavos, pending_gcash_centavos from public.get_partner_balances('30000000-0000-4000-8000-000000000002')$$,
  $$values (64000::bigint, 22500::bigint)$$,
  'GCash does not reduce the balance yet (₱415 + ₱225 owed, ₱225 pending)'
);

-- Admin cancels after dispatch: reason required, stock returned ------------------------------------
set local request.jwt.claims to '{"sub":"a0000000-0000-4000-8000-00000000000a","role":"authenticated"}';
do $$ begin
  perform public.record_stock_in('Supplier', null, public.today_ph(), null,
    '[{"product_id":"20000000-0000-4000-8000-000000000001","qty":10,"unit_cost_centavos":29000,"batch_no":"B2","expiry_date":"2027-03-31"}]', gen_random_uuid());
  perform public.dispatch_order(current_setting('t.o2')::uuid, gen_random_uuid());
end $$;
select is((select qty_on_hand from public.v_stock_levels where product_id = '20000000-0000-4000-8000-000000000001'),
  9, 'after restock Nena''s order goes out: vanilla 18 → 9');

set local request.jwt.claims to '{"sub":"b0000000-0000-4000-8000-00000000000c","role":"authenticated"}';
select throws_ok(
  format($$select public.complete_delivery(%L, 'Nena', %L, null, null, null, now(),
           '{"method":"gcash","amount_centavos":100,"gcash_ref_no":"1234567890123","proof_photo_path":"30000000-0000-4000-8000-000000000001/g.jpg"}', gen_random_uuid())$$,
         current_setting('t.o2'), current_setting('t.o2') || '/p.jpg'),
  '22023', 'This GCash reference number was already used', 'a GCash reference number can be used only once');
select throws_ok(
  format($$select public.complete_delivery(%L, 'Nena', %L, null, null, null, now(),
           '{"method":"gcash","amount_centavos":100,"gcash_ref_no":"9999999999","proof_photo_path":"30000000-0000-4000-8000-000000000002/g.jpg"}', gen_random_uuid())$$,
         current_setting('t.o2'), current_setting('t.o2') || '/p.jpg'),
  '22023', 'The GCash screenshot is not for this store', 'GCash screenshot must be in this store''s folder');

set local request.jwt.claims to '{"sub":"a0000000-0000-4000-8000-00000000000a","role":"authenticated"}';
select throws_ok(format('select public.cancel_order(%L, null, gen_random_uuid())', current_setting('t.o2')),
  '22023', 'Enter the reason for cancelling', 'admin must give a reason after confirmation');
select is(public.cancel_order(current_setting('t.o2')::uuid, 'Store closed', gen_random_uuid()) ->> 'status',
  'cancelled', 'admin cancels an order that is out for delivery');
select is((select qty_on_hand from public.v_stock_levels where product_id = '20000000-0000-4000-8000-000000000001'),
  18, 'stock comes back (order_return)');
select throws_ok(format($$select public.cancel_order(%L, 'x', gen_random_uuid())$$, current_setting('t.o1')),
  '22023', 'This order can no longer be cancelled because it is already delivered.', 'a delivered order cannot be cancelled');

reset role;
select ok(
  exists (select 1 from public.audit_log where table_name = 'ledger_entries' and action = 'INSERT'
            and actor_id = 'b0000000-0000-4000-8000-00000000000b'),
  'ledger entries are audited with the rider as actor'
);

select * from finish();
rollback;
