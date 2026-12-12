-- Phase 3: catalog prices, place_order (server-side prices, idempotency, checks), cancel_order.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(31);

-- Users: admin, staff, partner Nena (store 1) and partner Jun (store 2, special Vanilla ₱370).
insert into auth.users (id, email) values
  ('a0000000-0000-4000-8000-00000000000a', 'admin@test'),
  ('b0000000-0000-4000-8000-00000000000b', 'staff@test'),
  ('c0000000-0000-4000-8000-000000000001', 'nena@test'),
  ('c0000000-0000-4000-8000-000000000002', 'jun@test'),
  ('c0000000-0000-4000-8000-000000000009', 'nostore@test');
insert into public.profiles (id, role, full_name, mobile) values
  ('a0000000-0000-4000-8000-00000000000a', 'admin', 'Admin', '+639170000001'),
  ('b0000000-0000-4000-8000-00000000000b', 'staff', 'Rider', '+639170000002'),
  ('c0000000-0000-4000-8000-000000000001', 'partner', 'Nena', '+639171110001'),
  ('c0000000-0000-4000-8000-000000000002', 'partner', 'Jun', '+639171110002'),
  ('c0000000-0000-4000-8000-000000000009', 'partner', 'No Store', '+639171110009');
update public.partners set profile_id = 'c0000000-0000-4000-8000-000000000001'
 where id = '30000000-0000-4000-8000-000000000001';
update public.partners set profile_id = 'c0000000-0000-4000-8000-000000000002'
 where id = '30000000-0000-4000-8000-000000000002';
-- An inactive product nobody may order.
update public.products set is_active = false where id = '20000000-0000-4000-8000-000000000009';

set local role authenticated;

-- Partner Jun ------------------------------------------------------------------------------------
set local request.jwt.claims to '{"sub":"c0000000-0000-4000-8000-000000000002","role":"authenticated"}';

select is(
  (select price_centavos from public.get_order_catalog() where product_id = '20000000-0000-4000-8000-000000000001'),
  37000::bigint, 'catalog shows the partner''s special price'
);
select is(
  (select regular_price_centavos from public.get_order_catalog() where product_id = '20000000-0000-4000-8000-000000000001'),
  38000::bigint, 'catalog also shows the regular price'
);
select is(
  (select price_centavos from public.get_order_catalog() where product_id = '20000000-0000-4000-8000-000000000002'),
  40000::bigint, 'other products use the selling price'
);
select is(
  (select count(*) from public.get_order_catalog() where product_id = '20000000-0000-4000-8000-000000000009'),
  0::bigint, 'inactive products are not in the catalog'
);
select throws_ok(
  $$select * from public.get_order_catalog('30000000-0000-4000-8000-000000000001')$$,
  '42501', null, 'a partner cannot see another store''s catalog'
);
select ok(pg_get_function_result('public.get_order_catalog(uuid)'::regprocedure) !~ 'cost',
  'catalog returns no cost price');

-- 2 x Vanilla (special ₱370) + 3 x Cone box (₱225); the client "price" is ignored.
select is(
  (public.place_order(
     '[{"product_id":"20000000-0000-4000-8000-000000000001","qty":2,"unit_price_centavos":1},
       {"product_id":"20000000-0000-4000-8000-000000000004","qty":3}]',
     '  Please deliver after lunch  ', null, 'd0000000-0000-4000-8000-000000000001') ->> 'total_centavos')::bigint,
  141500::bigint, 'order total uses server prices: 2 × ₱370 + 3 × ₱225 = ₱1,415'
);
select is(
  (select unit_price_centavos from public.order_items
    where product_id = '20000000-0000-4000-8000-000000000001'
      and order_id = (public.place_order('[]', null, null, 'd0000000-0000-4000-8000-000000000001') ->> 'order_id')::uuid),
  37000::bigint, 'line price is the special price (and a repeated key returns the first result)'
);
select is((select count(*) from public.orders), 1::bigint, 'repeating the same key does not create a second order');
select results_eq(
  $$select status::text, source::text, placed_by, notes from public.orders$$,
  $$values ('pending', 'partner_app', 'c0000000-0000-4000-8000-000000000002'::uuid, 'Please deliver after lunch')$$,
  'order is pending, from the partner app, placed by the partner, note trimmed'
);
select is(
  (select product_name || ' / ' || unit from public.order_items where product_id = '20000000-0000-4000-8000-000000000004'),
  'Sugar Cone (box of 50) / box', 'product name and unit are copied onto the order'
);
select matches((select order_no from public.orders), '^LF-\d{6}$', 'order gets a readable number');

select throws_ok($$select public.place_order('[]', null, null, gen_random_uuid())$$,
  '22023', 'Your cart is empty', 'empty cart is refused');
select throws_ok(
  $$select public.place_order('[{"product_id":"20000000-0000-4000-8000-000000000001","qty":0}]', null, null, gen_random_uuid())$$,
  '22023', 'Quantity must be between 1 and 9,999', 'zero quantity is refused');
select throws_ok(
  $$select public.place_order('[{"product_id":"20000000-0000-4000-8000-000000000001","qty":-2}]', null, null, gen_random_uuid())$$,
  '22023', 'Quantity must be between 1 and 9,999', 'negative quantity is refused');
select throws_ok(
  $$select public.place_order('[{"product_id":"20000000-0000-4000-8000-000000000009","qty":1}]', null, null, gen_random_uuid())$$,
  '22023', 'Some products are no longer available. Please check your cart.', 'inactive product is refused');
select throws_ok(
  $$select public.place_order('[{"product_id":"20000000-0000-4000-8000-000000000001","qty":1},
                                {"product_id":"20000000-0000-4000-8000-000000000001","qty":2}]', null, null, gen_random_uuid())$$,
  '22023', 'The same product is in the cart twice', 'duplicate product lines are refused');
select throws_ok(
  $$select public.place_order('[{"product_id":"not-a-uuid","qty":1}]', null, null, gen_random_uuid())$$,
  '22023', 'A product in your cart is not valid', 'bad product id is refused');
select throws_ok(
  $$select public.place_order('[{"product_id":"20000000-0000-4000-8000-000000000001","qty":1}]',
                              null, '30000000-0000-4000-8000-000000000001', gen_random_uuid())$$,
  '42501', null, 'a partner cannot order for another store');
select throws_ok(
  $$select public.place_order('[{"product_id":"20000000-0000-4000-8000-000000000001","qty":1}]', null, null, null)$$,
  '22023', 'Missing idempotency key', 'an idempotency key is required');
select throws_ok(
  $$insert into public.orders (partner_id, source, placed_by) values
     ('30000000-0000-4000-8000-000000000002', 'partner_app', 'c0000000-0000-4000-8000-000000000002')$$,
  '42501', null, 'partner cannot insert orders directly');

-- Partner Nena cannot see or cancel Jun's order --------------------------------------------------
set local request.jwt.claims to '{"sub":"c0000000-0000-4000-8000-000000000001","role":"authenticated"}';
select is((select count(*) from public.orders), 0::bigint, 'another partner cannot see the order');
-- (the order id is fetched as postgres, since Nena cannot see it)
reset role;
do $$ begin perform set_config('test.jun_order', (select id::text from public.orders limit 1), true); end $$;
set local role authenticated;
select throws_ok(
  format('select public.cancel_order(%L, null, gen_random_uuid())', current_setting('test.jun_order')),
  'P0002', 'Order not found', 'another partner cannot cancel the order (by id)'
);

-- A partner login with no store linked -----------------------------------------------------------
set local request.jwt.claims to '{"sub":"c0000000-0000-4000-8000-000000000009","role":"authenticated"}';
select throws_ok($$select * from public.get_order_catalog()$$,
  '22023', 'Your store is not set up yet. Please contact LOFROST.', 'partner without a store gets a clear message');

-- Staff cannot order -----------------------------------------------------------------------------
set local request.jwt.claims to '{"sub":"b0000000-0000-4000-8000-00000000000b","role":"authenticated"}';
select throws_ok(
  $$select public.place_order('[{"product_id":"20000000-0000-4000-8000-000000000001","qty":1}]',
                              null, '30000000-0000-4000-8000-000000000001', gen_random_uuid())$$,
  '42501', null, 'staff cannot place orders');

-- Admin encodes for a partner --------------------------------------------------------------------
set local request.jwt.claims to '{"sub":"a0000000-0000-4000-8000-00000000000a","role":"authenticated"}';
do $$ begin
  perform set_config('test.admin_order', public.place_order(
    '[{"product_id":"20000000-0000-4000-8000-000000000001","qty":1}]',
    null, '30000000-0000-4000-8000-000000000001', gen_random_uuid()) ->> 'order_id', true);
end $$;
select results_eq(
  format('select source::text, total_centavos from public.orders where id = %L', current_setting('test.admin_order')),
  $$values ('admin_encoded', 38000::bigint)$$,
  'admin can encode an order for a partner (no special price, so ₱380)'
);
select throws_ok(
  $$select public.place_order('[{"product_id":"20000000-0000-4000-8000-000000000001","qty":1}]',
                              null, '30000000-0000-4000-8000-000000000004', gen_random_uuid())$$,
  '22023', 'This store is not active, so it cannot order right now. Please contact LOFROST.',
  'a paused store cannot order');

-- Cancel ----------------------------------------------------------------------------------------
reset role;
update public.orders set status = 'confirmed', confirmed_at = now()
 where partner_id = '30000000-0000-4000-8000-000000000001';
set local role authenticated;
-- as partner Nena (store 1): her confirmed order
set local request.jwt.claims to '{"sub":"c0000000-0000-4000-8000-000000000001","role":"authenticated"}';
select throws_ok(
  format('select public.cancel_order(%L, null, gen_random_uuid())',
         (select id from public.orders where partner_id = '30000000-0000-4000-8000-000000000001')),
  '22023', 'This order can no longer be cancelled because it is already confirmed.',
  'a partner cannot cancel a confirmed order'
);

set local request.jwt.claims to '{"sub":"c0000000-0000-4000-8000-000000000002","role":"authenticated"}';
select is(
  public.cancel_order(current_setting('test.jun_order')::uuid, '  Wrong item ', 'd0000000-0000-4000-8000-000000000002') ->> 'status',
  'cancelled', 'partner cancels own pending order'
);
select results_eq(
  format($$select status::text, cancel_reason, cancelled_by, cancelled_at is not null from public.orders where id = %L$$,
         current_setting('test.jun_order')),
  $$values ('cancelled', 'Wrong item', 'c0000000-0000-4000-8000-000000000002'::uuid, true)$$,
  'cancellation records who, when and why'
);
reset role;
select ok(
  exists (select 1 from public.audit_log
           where table_name = 'orders' and record_id = current_setting('test.jun_order')
             and action = 'UPDATE' and actor_id = 'c0000000-0000-4000-8000-000000000002'
             and new_data ->> 'status' = 'cancelled'),
  'cancellation is in the audit log with the partner as actor'
);

select * from finish();
rollback;
