-- Storage policies: photo folders are scoped to the owning partner/order; scheduled jobs exist.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(8);

insert into auth.users (id, email) values
  ('c0000000-0000-4000-8000-000000000001', 'partnerA@test'),
  ('b0000000-0000-4000-8000-00000000000b', 'rider@test');
insert into public.profiles (id, role, full_name, mobile) values
  ('c0000000-0000-4000-8000-000000000001', 'partner', 'Nena', '+639171110001'),
  ('b0000000-0000-4000-8000-00000000000b', 'staff', 'Rider', '+639170000002');
update public.partners set profile_id = 'c0000000-0000-4000-8000-000000000001'
 where id = '30000000-0000-4000-8000-000000000001';
insert into public.orders (id, partner_id, source, placed_by, status, rider_id) values
  ('50000000-0000-4000-8000-00000000000a', '30000000-0000-4000-8000-000000000001', 'partner_app',
   'c0000000-0000-4000-8000-000000000001', 'out_for_delivery', 'b0000000-0000-4000-8000-00000000000b');
insert into storage.objects (bucket_id, name) values
  ('partner-photos', '30000000-0000-4000-8000-000000000002/store.jpg');

-- Partner A
set local role authenticated;
set local request.jwt.claims to '{"sub":"c0000000-0000-4000-8000-000000000001","role":"authenticated"}';
select lives_ok(
  $$insert into storage.objects (bucket_id, name) values ('payment-proofs', '30000000-0000-4000-8000-000000000001/gcash1.jpg')$$,
  'partner can upload a GCash screenshot to own folder'
);
select throws_ok(
  $$insert into storage.objects (bucket_id, name) values ('payment-proofs', '30000000-0000-4000-8000-000000000002/gcash1.jpg')$$,
  '42501', null, 'partner cannot upload into another partner''s folder'
);
select throws_ok(
  $$insert into storage.objects (bucket_id, name) values ('payment-proofs', 'not-a-uuid/gcash1.jpg')$$,
  '42501', null, 'malformed folder names are rejected'
);
select is((select count(*) from storage.objects where bucket_id = 'partner-photos'), 0::bigint,
  'partner cannot see another partner''s store photo');
select throws_ok(
  $$insert into storage.objects (bucket_id, name) values ('delivery-proofs', '50000000-0000-4000-8000-00000000000a/proof.jpg')$$,
  '42501', null, 'partner cannot upload delivery proof'
);

-- Rider of the order
reset role;
set local role authenticated;
set local request.jwt.claims to '{"sub":"b0000000-0000-4000-8000-00000000000b","role":"authenticated"}';
select lives_ok(
  $$insert into storage.objects (bucket_id, name) values ('delivery-proofs', '50000000-0000-4000-8000-00000000000a/proof.jpg')$$,
  'assigned rider can upload delivery proof while out for delivery'
);
select throws_ok(
  $$insert into storage.objects (bucket_id, name) values ('machine-photos', '40000000-0000-4000-8000-000000000001/x.jpg')$$,
  '42501', null, 'staff cannot upload machine photos'
);

reset role;
select ok(
  (select count(*) from cron.job where jobname = 'lofrost-purge-housekeeping') = 1,
  'housekeeping job is scheduled'
);

select * from finish();
rollback;
