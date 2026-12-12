-- Row Level Security: partners see only their own data; staff only assigned partners/tasks;
-- cost prices are admin-only.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(30);

-- Users ------------------------------------------------------------------------------------------
insert into auth.users (id, email) values
  ('a0000000-0000-4000-8000-00000000000a', 'admin@test'),
  ('b0000000-0000-4000-8000-00000000000b', 'staff1@test'),
  ('b0000000-0000-4000-8000-00000000000c', 'staff2@test'),
  ('c0000000-0000-4000-8000-000000000001', 'partnerA@test'),
  ('c0000000-0000-4000-8000-000000000002', 'partnerB@test'),
  ('d0000000-0000-4000-8000-00000000000d', 'nobody@test');
insert into public.profiles (id, role, full_name, mobile) values
  ('a0000000-0000-4000-8000-00000000000a', 'admin',   'Admin',    '+639170000001'),
  ('b0000000-0000-4000-8000-00000000000b', 'staff',   'Rider 1',  '+639170000002'),
  ('b0000000-0000-4000-8000-00000000000c', 'staff',   'Rider 2',  '+639170000003'),
  ('c0000000-0000-4000-8000-000000000001', 'partner', 'Nena',     '+639171110001'),
  ('c0000000-0000-4000-8000-000000000002', 'partner', 'Jun',      '+639171110002');
-- partner A = seed partner 1, partner B = seed partner 2; staff1 collects for A.
update public.partners set profile_id = 'c0000000-0000-4000-8000-000000000001',
                           assigned_collector_id = 'b0000000-0000-4000-8000-00000000000b'
 where id = '30000000-0000-4000-8000-000000000001';
update public.partners set profile_id = 'c0000000-0000-4000-8000-000000000002'
 where id = '30000000-0000-4000-8000-000000000002';

-- Money fixtures for both partners.
insert into public.orders (id, partner_id, source, placed_by, total_centavos, status, delivered_at, rider_id) values
  ('50000000-0000-4000-8000-00000000000a', '30000000-0000-4000-8000-000000000001', 'partner_app',
   'c0000000-0000-4000-8000-000000000001', 76000, 'delivered', now(), null),
  ('50000000-0000-4000-8000-00000000000b', '30000000-0000-4000-8000-000000000002', 'partner_app',
   'c0000000-0000-4000-8000-000000000002', 45000, 'delivered', now(), null),
  ('50000000-0000-4000-8000-00000000000c', '30000000-0000-4000-8000-000000000002', 'partner_app',
   'c0000000-0000-4000-8000-000000000002', 22500, 'packed', null, 'b0000000-0000-4000-8000-00000000000c');
insert into public.ledger_entries (partner_id, entry_type, amount_centavos, entry_date, order_id, description) values
  ('30000000-0000-4000-8000-000000000001', 'order_charge', 76000, '2026-12-10', '50000000-0000-4000-8000-00000000000a', 'A'),
  ('30000000-0000-4000-8000-000000000002', 'order_charge', 45000, '2026-12-10', '50000000-0000-4000-8000-00000000000b', 'B');
insert into public.payments (id, partner_id, amount_centavos, method, status, source, collected_by, recorded_by, paid_at) values
  ('60000000-0000-4000-8000-00000000000a', '30000000-0000-4000-8000-000000000001', 20000, 'cash', 'verified',
   'collection', 'b0000000-0000-4000-8000-00000000000b', 'b0000000-0000-4000-8000-00000000000b', now());
insert into public.ledger_entries (partner_id, entry_type, amount_centavos, entry_date, payment_id, description) values
  ('30000000-0000-4000-8000-000000000001', 'payment', -20000, '2026-12-11', '60000000-0000-4000-8000-00000000000a', 'Cash');

-- Partner A --------------------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims to '{"sub":"c0000000-0000-4000-8000-000000000001","role":"authenticated"}';

select is((select count(*) from public.partners), 1::bigint, 'partner sees exactly one partner row');
select is((select id from public.partners), '30000000-0000-4000-8000-000000000001'::uuid, '... and it is their own');
select is((select count(*) from public.orders), 1::bigint, 'partner sees only own orders');
select is((select count(*) from public.ledger_entries), 2::bigint, 'partner sees only own ledger entries');
select is((select count(*) from public.payments), 1::bigint, 'partner sees only own payments');
select is((select count(*) from public.product_costs), 0::bigint, 'partner cannot see cost prices');
select is((select count(*) from public.partner_prices), 0::bigint, 'partner cannot see another partner''s special price');
select is((select count(*) from public.products where not is_active), 0::bigint, 'partner sees active products only');
select is((select count(*) from public.profiles), 1::bigint, 'partner sees only own profile');
select is((select count(*) from public.collection_tasks), 0::bigint, 'partner sees no collection tasks');
select is((select count(*) from public.machines), 0::bigint, 'partner cannot see machines');
select is(
  (select balance_centavos from public.get_partner_balances()),
  56000::bigint,
  'partner balance is derived from the ledger (760.00 - 200.00 = 560.00)'
);
select is((select count(*) from public.get_partner_balances()), 1::bigint, 'balance function returns own partner only');
select throws_ok(
  $$insert into public.partners (store_name, owner_name, collection_frequency) values ('Hack', 'Hack', 'daily')$$,
  '42501', null, 'partner cannot create partners'
);
select throws_ok(
  $$insert into public.ledger_entries (partner_id, entry_type, amount_centavos, entry_date, order_id, description)
    values ('30000000-0000-4000-8000-000000000001', 'order_charge', 1, '2026-12-12', '50000000-0000-4000-8000-00000000000a', 'x')$$,
  '42501', null, 'partner cannot write the ledger'
);
select throws_ok(
  $$select public.admin_create_profile('d0000000-0000-4000-8000-00000000000d', 'admin', 'Evil', '+639170009999')$$,
  '42501', null, 'partner cannot create accounts'
);

-- Partner B updates nothing of A's: update silently matches zero rows.
reset role;
set local role authenticated;
set local request.jwt.claims to '{"sub":"c0000000-0000-4000-8000-000000000002","role":"authenticated"}';
select is((select count(*) from public.partner_prices), 1::bigint, 'partner B sees own special price');
select is((select count(*) from public.ledger_entries), 1::bigint, 'partner B sees only own ledger');

-- Staff 1 (assigned collector of A) -------------------------------------------------------------
reset role;
set local role authenticated;
set local request.jwt.claims to '{"sub":"b0000000-0000-4000-8000-00000000000b","role":"authenticated"}';
select is((select count(*) from public.partners), 1::bigint, 'staff sees only assigned partners');
select is((select count(*) from public.ledger_entries), 0::bigint, 'staff cannot read ledger entries');
select is((select balance_centavos from public.get_partner_balances('30000000-0000-4000-8000-000000000001')),
  56000::bigint, 'staff can see the balance of an assigned partner');
select is((select count(*) from public.get_partner_balances('30000000-0000-4000-8000-000000000002')),
  0::bigint, 'staff cannot see the balance of an unassigned partner');
select is((select count(*) from public.payments), 1::bigint, 'staff sees payments they collected');
select is((select cash_on_hand_centavos from public.v_staff_cash_on_hand), 20000::bigint, 'staff sees own cash on hand');
select is((select count(*) from public.product_costs), 0::bigint, 'staff cannot see cost prices');

-- Staff 2 (rider of partner B's packed order) ---------------------------------------------------
reset role;
set local role authenticated;
set local request.jwt.claims to '{"sub":"b0000000-0000-4000-8000-00000000000c","role":"authenticated"}';
select is((select count(*) from public.orders), 1::bigint, 'rider sees only orders assigned to them');
select is((select count(*) from public.partners), 1::bigint, 'rider sees the partner of their delivery');

-- Logged in but without a profile ---------------------------------------------------------------
reset role;
set local role authenticated;
set local request.jwt.claims to '{"sub":"d0000000-0000-4000-8000-00000000000d","role":"authenticated"}';
select is((select count(*) from public.products), 0::bigint, 'user without a profile sees no products');

-- Admin -----------------------------------------------------------------------------------------
reset role;
set local role authenticated;
set local request.jwt.claims to '{"sub":"a0000000-0000-4000-8000-00000000000a","role":"authenticated"}';
select is((select count(*) from public.partners), 4::bigint, 'admin sees all partners');
select is((select count(*) from public.product_costs), 9::bigint, 'admin sees cost prices');

reset role;
select * from finish();
rollback;
