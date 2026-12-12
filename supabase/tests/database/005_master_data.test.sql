-- Phase 2: machine assignment rules, atomic product save, partner reference checks, admin-only writes.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(24);

insert into auth.users (id, email) values
  ('a0000000-0000-4000-8000-00000000000a', 'admin@test'),
  ('b0000000-0000-4000-8000-00000000000b', 'staff@test'),
  ('c0000000-0000-4000-8000-000000000001', 'partner@test');
insert into public.profiles (id, role, full_name, mobile) values
  ('a0000000-0000-4000-8000-00000000000a', 'admin', 'Admin', '+639170000001'),
  ('b0000000-0000-4000-8000-00000000000b', 'staff', 'Rider', '+639170000002'),
  ('c0000000-0000-4000-8000-000000000001', 'partner', 'Nena', '+639171110001');

-- Partner reference checks (as postgres; triggers apply to everyone) ----------------------------
select throws_ok(
  $$update public.partners set profile_id = 'b0000000-0000-4000-8000-00000000000b'
     where id = '30000000-0000-4000-8000-000000000001'$$,
  '23514', 'The login must be a partner account', 'a staff login cannot be linked to a partner'
);
select throws_ok(
  $$update public.partners set assigned_collector_id = 'c0000000-0000-4000-8000-000000000001'
     where id = '30000000-0000-4000-8000-000000000001'$$,
  '23514', 'The collector must be an active staff account', 'a partner cannot be a collector'
);
select lives_ok(
  $$update public.partners set profile_id = 'c0000000-0000-4000-8000-000000000001',
                               assigned_collector_id = 'b0000000-0000-4000-8000-00000000000b'
     where id = '30000000-0000-4000-8000-000000000001'$$,
  'partner login and staff collector can be linked'
);

-- Admin ------------------------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims to '{"sub":"a0000000-0000-4000-8000-00000000000a","role":"authenticated"}';

-- Machine M003 is in the warehouse; M001 is deployed to partner 1 (seed).
select throws_ok(
  $$select public.assign_machine('40000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000003', '2026-12-12')$$,
  '22023', null, 'a deployed machine cannot be assigned again'
);
select throws_ok(
  $$update public.machines set status = 'retired' where id = '40000000-0000-4000-8000-000000000003'$$,
  '42501', null, 'machine status cannot be changed directly'
);
select lives_ok(
  $$update public.machines set model = 'Soft Serve Single v2' where id = '40000000-0000-4000-8000-000000000003'$$,
  'admin can edit machine details directly'
);
select is(
  (select partner_id from public.assign_machine('40000000-0000-4000-8000-000000000003',
     '30000000-0000-4000-8000-000000000003', '2026-12-12', 'New store')),
  '30000000-0000-4000-8000-000000000003'::uuid,
  'admin assigns a warehouse machine to a partner'
);
select is((select status from public.machines where id = '40000000-0000-4000-8000-000000000003'),
  'deployed'::public.machine_status, 'assigned machine becomes deployed');
select throws_ok(
  $$select public.set_machine_status('40000000-0000-4000-8000-000000000003', 'under_repair')$$,
  '22023', null, 'a deployed machine must be pulled out before changing status'
);
select throws_ok(
  $$select public.end_machine_assignment('40000000-0000-4000-8000-000000000003', '2026-12-01')$$,
  '22023', null, 'pull-out date cannot be before the start date'
);
select is(
  (select end_date from public.end_machine_assignment('40000000-0000-4000-8000-000000000003',
     '2026-12-20', 'under_repair', 'Compressor noise')),
  '2026-12-20'::date,
  'admin pulls out a machine'
);
select is((select status from public.machines where id = '40000000-0000-4000-8000-000000000003'),
  'under_repair'::public.machine_status, 'pulled-out machine takes the chosen status');
select throws_ok(
  $$select public.assign_machine('40000000-0000-4000-8000-000000000003', '30000000-0000-4000-8000-000000000001', '2026-12-15')$$,
  '22023', null, 'a new assignment cannot overlap the previous one'
);
select is(
  (select status from public.set_machine_status('40000000-0000-4000-8000-000000000003', 'in_warehouse')),
  'in_warehouse'::public.machine_status, 'repaired machine goes back to the warehouse'
);
select is((select count(*) from public.machine_assignments where machine_id = '40000000-0000-4000-8000-000000000003'),
  1::bigint, 'assignment history is kept');

-- Products: price + cost saved together, idempotent by id.
select lives_ok(
  $$select public.admin_save_product('20000000-0000-4000-8000-0000000000aa', 'Strawberry Premix 1kg', 'premix', 'pack',
     41000, 32000, null, true, 10, true)$$,
  'admin creates a product with its cost price'
);
select lives_ok(
  $$select public.admin_save_product('20000000-0000-4000-8000-0000000000aa', 'Strawberry Premix 1kg', 'premix', 'pack',
     41000, 32000, null, true, 10, true)$$,
  'saving the same product twice (double tap) is harmless'
);
select is((select count(*) from public.products where name = 'Strawberry Premix 1kg'), 1::bigint, '... and creates only one product');
select is((select cost_price_centavos from public.product_costs where product_id = '20000000-0000-4000-8000-0000000000aa'),
  32000::bigint, 'cost price saved in the admin-only table');
select throws_ok(
  $$insert into public.products (name, category, unit, selling_price_centavos) values ('X', 'cups', 'pc', 1)$$,
  '42501', null, 'products are written only through admin_save_product'
);
select lives_ok(
  $$insert into public.partner_prices (partner_id, product_id, price_centavos)
    values ('30000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-0000000000aa', 39000)$$,
  'admin sets a special price'
);

-- Staff cannot use admin functions ----------------------------------------------------------------
reset role;
set local role authenticated;
set local request.jwt.claims to '{"sub":"b0000000-0000-4000-8000-00000000000b","role":"authenticated"}';
select throws_ok(
  $$select public.admin_save_product('20000000-0000-4000-8000-0000000000bb', 'X', 'cups', 'pc', 1, 1, null, true, 0, false)$$,
  '42501', null, 'staff cannot save products'
);
select throws_ok(
  $$select public.assign_machine('40000000-0000-4000-8000-000000000003', '30000000-0000-4000-8000-000000000001', '2026-12-25')$$,
  '42501', null, 'staff cannot assign machines'
);
select throws_ok(
  $$insert into public.partner_prices (partner_id, product_id, price_centavos)
    values ('30000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002', 1)$$,
  '42501', null, 'staff cannot set special prices'
);

reset role;
select * from finish();
rollback;
