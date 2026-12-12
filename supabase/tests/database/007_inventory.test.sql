-- Phase 4: stock-in, adjustments, no negative stock, derived stock levels, admin-only access.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(30);

insert into auth.users (id, email) values
  ('a0000000-0000-4000-8000-00000000000a', 'admin@test'),
  ('b0000000-0000-4000-8000-00000000000b', 'staff@test'),
  ('c0000000-0000-4000-8000-000000000001', 'partner@test');
insert into public.profiles (id, role, full_name, mobile) values
  ('a0000000-0000-4000-8000-00000000000a', 'admin', 'Admin', '+639170000001'),
  ('b0000000-0000-4000-8000-00000000000b', 'staff', 'Rider', '+639170000002'),
  ('c0000000-0000-4000-8000-000000000001', 'partner', 'Nena', '+639171110001');
update public.partners set profile_id = 'c0000000-0000-4000-8000-000000000001'
 where id = '30000000-0000-4000-8000-000000000001';

set local role authenticated;
set local request.jwt.claims to '{"sub":"a0000000-0000-4000-8000-00000000000a","role":"authenticated"}';

-- Stock-in: 30 Vanilla (premix, batch tracked) @ ₱290 + 20 cone boxes @ ₱165 ------------------
select is(
  public.record_stock_in('Davao Dairy Supply', 'DR-1001', public.today_ph(), null,
    '[{"product_id":"20000000-0000-4000-8000-000000000001","qty":30,"unit_cost_centavos":29000,"batch_no":"B-0601","expiry_date":"2027-06-30"},
      {"product_id":"20000000-0000-4000-8000-000000000004","qty":20,"unit_cost_centavos":16500}]',
    'e0000000-0000-4000-8000-000000000001') - 'stock_in_id',
  '{"lines": 2, "total_cost_centavos": 1200000}'::jsonb,
  'stock-in records 2 lines worth ₱12,000'
);
select is(
  (public.record_stock_in('ignored', null, public.today_ph(), null, '[]', 'e0000000-0000-4000-8000-000000000001') ->> 'lines')::int,
  2, 'a repeated key returns the first result'
);
select is((select count(*) from public.stock_ins), 1::bigint, 'repeated key does not record a second delivery');
select is((select qty_on_hand from public.v_stock_levels where product_id = '20000000-0000-4000-8000-000000000001'),
  30, 'stock on hand is the sum of movements');
select results_eq(
  $$select movement_type::text, qty_change, balance_after, created_by from public.inventory_movements
     where product_id = '20000000-0000-4000-8000-000000000001'$$,
  $$values ('stock_in', 30, 30, 'a0000000-0000-4000-8000-00000000000a'::uuid)$$,
  'stock-in movement links to the delivery line, by the admin'
);
select is((select batch_no || ' ' || expiry_date from public.stock_in_items
            where product_id = '20000000-0000-4000-8000-000000000001'),
  'B-0601 2027-06-30', 'batch no. and expiry kept for premix');

select throws_ok(
  $$select public.record_stock_in('S', null, public.today_ph(), null,
     '[{"product_id":"20000000-0000-4000-8000-000000000002","qty":5,"unit_cost_centavos":31000}]', gen_random_uuid())$$,
  '22023', 'Enter the batch no. and expiry date for Chocolate Premix 1kg', 'premix needs batch and expiry');
select throws_ok(
  $$select public.record_stock_in('S', null, public.today_ph(), null,
     '[{"product_id":"20000000-0000-4000-8000-000000000002","qty":5,"unit_cost_centavos":31000,"batch_no":"X","expiry_date":"2027-02-30"}]', gen_random_uuid())$$,
  '22023', 'Enter a valid expiry date for Chocolate Premix 1kg', 'impossible expiry date is refused');
select throws_ok(
  $$select public.record_stock_in('S', null, public.today_ph() + 1, null,
     '[{"product_id":"20000000-0000-4000-8000-000000000004","qty":5,"unit_cost_centavos":1}]', gen_random_uuid())$$,
  '22023', 'The date received cannot be in the future', 'future date is refused');
select throws_ok(
  $$select public.record_stock_in('  ', null, public.today_ph(), null,
     '[{"product_id":"20000000-0000-4000-8000-000000000004","qty":5,"unit_cost_centavos":1}]', gen_random_uuid())$$,
  '22023', 'Enter the supplier name', 'supplier is required');
select throws_ok(
  $$select public.record_stock_in('S', null, public.today_ph(), null, '[]', gen_random_uuid())$$,
  '22023', 'Add at least one product', 'empty delivery is refused');
select throws_ok(
  $$select public.record_stock_in('S', null, public.today_ph(), null,
     '[{"product_id":"20000000-0000-4000-8000-000000000004","qty":5,"unit_cost_centavos":1},
       {"product_id":"20000000-0000-4000-8000-000000000006","qty":0,"unit_cost_centavos":1}]', gen_random_uuid())$$,
  '22023', 'Enter a quantity for Paper Cup 3oz (50 pcs)', 'zero quantity is refused');
select is((select count(*) from public.stock_ins), 1::bigint, 'a refused delivery leaves nothing behind');
select is((select qty_on_hand from public.v_stock_levels where product_id = '20000000-0000-4000-8000-000000000004'),
  20, 'stock unchanged after refused deliveries');

-- Adjustments ------------------------------------------------------------------------------------
select is(
  (public.adjust_stock('20000000-0000-4000-8000-000000000001', -2, 'damaged', 'Torn packs', 'e0000000-0000-4000-8000-000000000002') ->> 'balance_after')::int,
  28, 'damaged: remove 2 → 28 left'
);
select is(
  (public.adjust_stock('20000000-0000-4000-8000-000000000001', -2, 'damaged', null, 'e0000000-0000-4000-8000-000000000002') ->> 'balance_after')::int,
  28, 'repeated adjustment key does not remove twice'
);
select is((select count(*) from public.inventory_movements where movement_type = 'adjustment'), 1::bigint,
  'only one adjustment recorded');
select throws_ok(
  $$select public.adjust_stock('20000000-0000-4000-8000-000000000001', 2, 'expired', null, gen_random_uuid())$$,
  '22023', 'Damaged or expired stock can only be removed', 'expired cannot add stock');
select is(
  (public.adjust_stock('20000000-0000-4000-8000-000000000001', 5, 'count_correction', null, gen_random_uuid()) ->> 'balance_after')::int,
  33, 'count correction can add (notes optional)'
);
select throws_ok(
  $$select public.adjust_stock('20000000-0000-4000-8000-000000000001', -34, 'count_correction', null, gen_random_uuid())$$,
  '22023', 'Not enough stock of Vanilla Premix 1kg: only 33 pack on hand.', 'stock can never go below zero');
select throws_ok(
  $$select public.adjust_stock('20000000-0000-4000-8000-000000000001', -1, null, null, gen_random_uuid())$$,
  '22023', 'Choose a reason', 'reason is required');
select throws_ok(
  $$select public.adjust_stock('20000000-0000-4000-8000-000000000001', 0, 'count_correction', null, gen_random_uuid())$$,
  '22023', 'Enter how many to add or remove', 'zero adjustment is refused');
select ok(
  (select bool_and(m.balance_after = (select sum(m2.qty_change) from public.inventory_movements m2
                                       where m2.product_id = m.product_id and m2.id <= m.id))
     from public.inventory_movements m),
  'every balance_after equals the running sum of the log'
);

-- Low stock: cones threshold 15 → 14 on hand is low.
select ok(not (select is_low from public.v_stock_levels where product_id = '20000000-0000-4000-8000-000000000004'),
  '20 cone boxes is not low');
do $$ begin perform public.adjust_stock('20000000-0000-4000-8000-000000000004', -6, 'count_correction', null, gen_random_uuid()); end $$;
select ok((select is_low from public.v_stock_levels where product_id = '20000000-0000-4000-8000-000000000004'),
  '14 cone boxes (threshold 15) is low');

select throws_ok(
  $$insert into public.stock_ins (supplier_name) values ('direct')$$,
  '42501', null, 'stock-ins cannot be written directly, even by admin');

-- Staff and partner ------------------------------------------------------------------------------
set local request.jwt.claims to '{"sub":"b0000000-0000-4000-8000-00000000000b","role":"authenticated"}';
select throws_ok(
  $$select public.adjust_stock('20000000-0000-4000-8000-000000000001', -1, 'damaged', null, gen_random_uuid())$$,
  '42501', null, 'staff cannot adjust stock');
select is((select count(*) from public.inventory_movements) + (select count(*) from public.v_stock_levels),
  0::bigint, 'staff cannot see inventory');

set local request.jwt.claims to '{"sub":"c0000000-0000-4000-8000-000000000001","role":"authenticated"}';
select throws_ok(
  $$select public.record_stock_in('S', null, public.today_ph(), null,
     '[{"product_id":"20000000-0000-4000-8000-000000000004","qty":5,"unit_cost_centavos":1}]', gen_random_uuid())$$,
  '42501', null, 'partner cannot record stock-in');

reset role;
select ok(
  exists (select 1 from public.audit_log where table_name = 'inventory_movements' and action = 'INSERT'
            and actor_id = 'a0000000-0000-4000-8000-00000000000a'),
  'stock movements are in the audit log with the admin as actor'
);

select * from finish();
rollback;
