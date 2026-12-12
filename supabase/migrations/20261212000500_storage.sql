-- LOFROST — Storage buckets and access policies.
-- Photos are compressed on the client (≤1200px, ~200KB); 2 MB is a hard ceiling.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('product-photos',  'product-photos',  true,  2097152, array['image/jpeg', 'image/png', 'image/webp']),
  ('partner-photos',  'partner-photos',  false, 2097152, array['image/jpeg', 'image/png', 'image/webp']),
  ('delivery-proofs', 'delivery-proofs', false, 2097152, array['image/jpeg', 'image/png', 'image/webp']),
  ('payment-proofs',  'payment-proofs',  false, 2097152, array['image/jpeg', 'image/png', 'image/webp']),
  ('machine-photos',  'machine-photos',  false, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- Path conventions (first folder is the owning record's id):
--   product-photos/{product_id}/…      partner-photos/{partner_id}/…
--   delivery-proofs/{order_id}/…       payment-proofs/{partner_id}/…
--   machine-photos/{machine_id}/…

-- product-photos: public bucket (served by public URL); only admin writes.
create policy "product-photos read" on storage.objects for select to authenticated
  using (bucket_id = 'product-photos');
create policy "product-photos admin insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'product-photos' and (select private.is_admin()));
create policy "product-photos admin update" on storage.objects for update to authenticated
  using (bucket_id = 'product-photos' and (select private.is_admin()));
create policy "product-photos admin delete" on storage.objects for delete to authenticated
  using (bucket_id = 'product-photos' and (select private.is_admin()));

-- partner-photos: admin writes; admin, the partner, and staff who serve the partner read.
create policy "partner-photos read" on storage.objects for select to authenticated
  using (
    bucket_id = 'partner-photos' and (
      (select private.is_admin())
      or private.try_uuid((storage.foldername(name))[1]) = (select private.my_partner_id())
      or private.staff_can_access_partner(private.try_uuid((storage.foldername(name))[1]))
    )
  );
create policy "partner-photos admin insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'partner-photos' and (select private.is_admin()));
create policy "partner-photos admin update" on storage.objects for update to authenticated
  using (bucket_id = 'partner-photos' and (select private.is_admin()));
create policy "partner-photos admin delete" on storage.objects for delete to authenticated
  using (bucket_id = 'partner-photos' and (select private.is_admin()));

-- delivery-proofs: the assigned rider uploads while the order is out for delivery;
-- admin, that rider and the order's partner read.
create policy "delivery-proofs read" on storage.objects for select to authenticated
  using (
    bucket_id = 'delivery-proofs' and (
      (select private.is_admin())
      or exists (
        select 1 from public.orders o
        where o.id = private.try_uuid((storage.foldername(name))[1])
          and (o.rider_id = (select auth.uid()) or o.partner_id = (select private.my_partner_id()))
      )
    )
  );
create policy "delivery-proofs rider insert" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'delivery-proofs' and (
      (select private.is_admin())
      or ((select private.is_staff()) and exists (
        select 1 from public.orders o
        where o.id = private.try_uuid((storage.foldername(name))[1])
          and o.rider_id = (select auth.uid())
          and o.status = 'out_for_delivery'
      ))
    )
  );

-- payment-proofs: partner uploads to own folder; staff to partners they serve; admin anywhere.
create policy "payment-proofs read" on storage.objects for select to authenticated
  using (
    bucket_id = 'payment-proofs' and (
      (select private.is_admin())
      or private.try_uuid((storage.foldername(name))[1]) = (select private.my_partner_id())
      or private.staff_can_access_partner(private.try_uuid((storage.foldername(name))[1]))
    )
  );
create policy "payment-proofs insert" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'payment-proofs' and (
      (select private.is_admin())
      or private.try_uuid((storage.foldername(name))[1]) = (select private.my_partner_id())
      or private.staff_can_access_partner(private.try_uuid((storage.foldername(name))[1]))
    )
  );

-- machine-photos: admin only.
create policy "machine-photos admin read" on storage.objects for select to authenticated
  using (bucket_id = 'machine-photos' and (select private.is_admin()));
create policy "machine-photos admin insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'machine-photos' and (select private.is_admin()));
create policy "machine-photos admin update" on storage.objects for update to authenticated
  using (bucket_id = 'machine-photos' and (select private.is_admin()));
create policy "machine-photos admin delete" on storage.objects for delete to authenticated
  using (bucket_id = 'machine-photos' and (select private.is_admin()));
