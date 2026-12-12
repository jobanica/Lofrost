-- Phase 5: order confirmation, packing, rider assignment, dispatch and delivery.
--   confirm_order, pack_order, assign_rider        — admin status steps
--   update_order_items                            — admin changes quantities / removes lines
--                                                   while Pending or Confirmed (§14 Q5)
--   dispatch_order                                — Packed → Out for delivery: deducts stock
--                                                   (refused if not enough, Q6), snapshots cost
--   cancel_order (replaced)                       — admin may also cancel Confirmed / Packed /
--                                                   Out for delivery with a reason; stock that
--                                                   already left is returned (Q4)
--   complete_delivery                             — proof (photo, receiver, GPS, time) + order
--                                                   charge on the ledger + optional payment
-- Every function: SECURITY DEFINER, role check first, idempotency key, one transaction.

---------------------------------------------------------------------------------------------------
-- Shared: lock an order and check its status.
---------------------------------------------------------------------------------------------------
create or replace function private.lock_order(p_order_id uuid, variadic p_allowed public.order_status[])
returns public.orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if v_order.id is null then
    raise exception 'Order not found' using errcode = 'P0002';
  end if;
  if not (v_order.status = any (p_allowed)) then
    raise exception 'Order % is already %, so this cannot be done.',
      v_order.order_no, replace(v_order.status::text, '_', ' ')
      using errcode = '22023';
  end if;
  return v_order;
end;
$$;

---------------------------------------------------------------------------------------------------
-- Pending → Confirmed
---------------------------------------------------------------------------------------------------
create or replace function public.confirm_order(p_order_id uuid, p_idempotency_key uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prior jsonb;
begin
  perform private.require_role('admin');
  v_prior := private.idem_claim(p_idempotency_key, 'confirm_order');
  if v_prior is not null then return v_prior; end if;

  perform private.lock_order(p_order_id, 'pending');
  update public.orders set status = 'confirmed', confirmed_at = now(), confirmed_by = auth.uid()
   where id = p_order_id;
  return private.idem_save(p_idempotency_key, jsonb_build_object('order_id', p_order_id, 'status', 'confirmed'));
end;
$$;

---------------------------------------------------------------------------------------------------
-- Confirmed → Packed
---------------------------------------------------------------------------------------------------
create or replace function public.pack_order(p_order_id uuid, p_idempotency_key uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prior jsonb;
begin
  perform private.require_role('admin');
  v_prior := private.idem_claim(p_idempotency_key, 'pack_order');
  if v_prior is not null then return v_prior; end if;

  perform private.lock_order(p_order_id, 'confirmed');
  update public.orders set status = 'packed', packed_at = now(), packed_by = auth.uid()
   where id = p_order_id;
  return private.idem_save(p_idempotency_key, jsonb_build_object('order_id', p_order_id, 'status', 'packed'));
end;
$$;

---------------------------------------------------------------------------------------------------
-- Rider + delivery date (Confirmed, Packed, or re-assigned while Out for delivery).
---------------------------------------------------------------------------------------------------
create or replace function public.assign_rider(
  p_order_id uuid,
  p_rider_id uuid,
  p_delivery_date date,
  p_idempotency_key uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prior jsonb;
begin
  perform private.require_role('admin');
  v_prior := private.idem_claim(p_idempotency_key, 'assign_rider');
  if v_prior is not null then return v_prior; end if;

  perform private.lock_order(p_order_id, 'confirmed', 'packed', 'out_for_delivery');
  if not exists (select 1 from public.profiles where id = p_rider_id and role = 'staff' and is_active) then
    raise exception 'Choose an active rider' using errcode = '22023';
  end if;
  if p_delivery_date is null or p_delivery_date < public.today_ph() then
    raise exception 'The delivery date cannot be in the past' using errcode = '22023';
  end if;

  update public.orders set rider_id = p_rider_id, delivery_date = p_delivery_date where id = p_order_id;
  return private.idem_save(p_idempotency_key, jsonb_build_object(
    'order_id', p_order_id, 'rider_id', p_rider_id, 'delivery_date', p_delivery_date));
end;
$$;

---------------------------------------------------------------------------------------------------
-- Change quantities / remove lines while Pending or Confirmed (unit prices stay as ordered).
--   p_items: [{"order_item_id": uuid, "qty": int}]  (qty 0 removes the line; lines not listed
--   stay as they are). At least one line must remain — cancel the order instead.
---------------------------------------------------------------------------------------------------
create or replace function public.update_order_items(p_order_id uuid, p_items jsonb, p_idempotency_key uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prior jsonb;
  v_order public.orders;
  v_line record;
begin
  perform private.require_role('admin');
  v_prior := private.idem_claim(p_idempotency_key, 'update_order_items');
  if v_prior is not null then return v_prior; end if;

  v_order := private.lock_order(p_order_id, 'pending', 'confirmed');
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'Nothing to change' using errcode = '22023';
  end if;

  for v_line in
    select private.try_uuid(e ->> 'order_item_id') as item_id,
           case when (e ->> 'qty') ~ '^\d{1,6}$' then (e ->> 'qty')::integer end as qty
    from jsonb_array_elements(p_items) e
  loop
    if not exists (select 1 from public.order_items where id = v_line.item_id and order_id = p_order_id) then
      raise exception 'An item is not part of this order' using errcode = '22023';
    end if;
    if v_line.qty is null or v_line.qty > 9999 then
      raise exception 'Quantity must be between 0 and 9,999' using errcode = '22023';
    end if;
    if v_line.qty = 0 then
      delete from public.order_items where id = v_line.item_id;
    else
      update public.order_items set qty = v_line.qty where id = v_line.item_id and qty <> v_line.qty;
    end if;
  end loop;

  if not exists (select 1 from public.order_items where order_id = p_order_id) then
    raise exception 'An order needs at least one item. To remove everything, cancel the order.'
      using errcode = '22023';
  end if;

  update public.orders o
     set total_centavos = (select sum(i.line_total_centavos) from public.order_items i where i.order_id = o.id)
   where o.id = p_order_id
  returning * into v_order;

  return private.idem_save(p_idempotency_key, jsonb_build_object(
    'order_id', p_order_id, 'total_centavos', v_order.total_centavos));
end;
$$;

---------------------------------------------------------------------------------------------------
-- Packed → Out for delivery. Takes the stock out of the warehouse (all lines or none) and keeps
-- each line's cost price for gross-profit reports.
---------------------------------------------------------------------------------------------------
create or replace function public.dispatch_order(p_order_id uuid, p_idempotency_key uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prior jsonb;
  v_order public.orders;
  v_item record;
begin
  perform private.require_role('admin');
  v_prior := private.idem_claim(p_idempotency_key, 'dispatch_order');
  if v_prior is not null then return v_prior; end if;

  v_order := private.lock_order(p_order_id, 'packed');
  if v_order.rider_id is null or v_order.delivery_date is null then
    raise exception 'Assign a rider and delivery date first' using errcode = '22023';
  end if;

  -- Product-id order so two dispatches lock products in the same order (no deadlock).
  for v_item in
    select i.id, i.product_id, i.qty from public.order_items i where i.order_id = p_order_id order by i.product_id
  loop
    perform private.add_stock_movement(v_item.product_id, 'order_out', -v_item.qty, null, null, p_order_id);
    insert into public.order_item_costs (order_item_id, unit_cost_centavos)
    select v_item.id, coalesce((select c.cost_price_centavos from public.product_costs c
                                where c.product_id = v_item.product_id), 0)
    on conflict (order_item_id) do update set unit_cost_centavos = excluded.unit_cost_centavos;
  end loop;

  update public.orders
     set status = 'out_for_delivery', out_for_delivery_at = now(), out_for_delivery_by = auth.uid()
   where id = p_order_id;
  return private.idem_save(p_idempotency_key, jsonb_build_object('order_id', p_order_id, 'status', 'out_for_delivery'));
end;
$$;

---------------------------------------------------------------------------------------------------
-- cancel_order (replaces the Phase 3 version)
--   Partner: own orders, only while Pending.
--   Admin: Pending (reason optional) or Confirmed / Packed / Out for delivery (reason required).
--   Stock that already left (Out for delivery) comes back as order_return movements.
---------------------------------------------------------------------------------------------------
create or replace function public.cancel_order(
  p_order_id uuid,
  p_reason text default null,
  p_idempotency_key uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role public.user_role := private.require_role('admin', 'partner');
  v_prior jsonb;
  v_order public.orders;
  v_reason text := nullif(left(trim(coalesce(p_reason, '')), 500), '');
  v_item record;
begin
  v_prior := private.idem_claim(p_idempotency_key, 'cancel_order');
  if v_prior is not null then return v_prior; end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if v_order.id is null
     or (v_role = 'partner' and v_order.partner_id is distinct from private.my_partner_id()) then
    raise exception 'Order not found' using errcode = 'P0002';
  end if;

  if v_role = 'partner' and v_order.status <> 'pending' then
    raise exception 'This order can no longer be cancelled because it is already %.',
      replace(v_order.status::text, '_', ' ') using errcode = '22023';
  end if;
  if v_order.status in ('delivered', 'cancelled') then
    raise exception 'This order can no longer be cancelled because it is already %.',
      v_order.status using errcode = '22023';
  end if;
  if v_order.status <> 'pending' and v_reason is null then
    raise exception 'Enter the reason for cancelling' using errcode = '22023';
  end if;

  if v_order.status = 'out_for_delivery' then
    for v_item in
      select i.product_id, i.qty from public.order_items i where i.order_id = p_order_id order by i.product_id
    loop
      perform private.add_stock_movement(v_item.product_id, 'order_return', v_item.qty, null, null, p_order_id,
                                         'Order cancelled: ' || v_reason);
    end loop;
  end if;

  update public.orders
     set status = 'cancelled', cancelled_at = now(), cancelled_by = auth.uid(), cancel_reason = v_reason
   where id = p_order_id
  returning * into v_order;

  return private.idem_save(p_idempotency_key,
    jsonb_build_object('order_id', v_order.id, 'order_no', v_order.order_no, 'status', v_order.status));
end;
$$;

---------------------------------------------------------------------------------------------------
-- complete_delivery: Out for delivery → Delivered.
--   Proof: receiver name + photo (delivery-proofs/{order_id}/…) + GPS (optional) + device time.
--   Ledger: order_charge for the order total, dated the delivery day.
--   p_payment: {"method": "none"}                                  — unpaid, goes to balance
--              {"method": "cash",  "amount_centavos": 41500}         — full or partial (or more,
--                                                                      e.g. old balance too)
--              {"method": "gcash", "amount_centavos": …, "gcash_ref_no": "…",
--               "proof_photo_path": "{partner_id}/…"}               — pending admin verification
--   Cash goes on the ledger now; GCash only after admin verifies it (Phase 6).
---------------------------------------------------------------------------------------------------
create or replace function public.complete_delivery(
  p_order_id uuid,
  p_receiver_name text,
  p_photo_path text,
  p_latitude numeric,
  p_longitude numeric,
  p_gps_accuracy_m numeric,
  p_captured_at timestamptz,
  p_payment jsonb,
  p_idempotency_key uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role public.user_role := private.require_role('admin', 'staff');
  v_prior jsonb;
  v_order public.orders;
  v_at timestamptz;
  v_day date;
  v_method text := coalesce(p_payment ->> 'method', 'none');
  v_amount bigint;
  v_ref text;
  v_proof text;
  v_payment public.payments;
begin
  v_prior := private.idem_claim(p_idempotency_key, 'complete_delivery');
  if v_prior is not null then return v_prior; end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if v_order.id is null or (v_role = 'staff' and v_order.rider_id is distinct from auth.uid()) then
    raise exception 'Order not found' using errcode = 'P0002';
  end if;
  if v_order.status <> 'out_for_delivery' then
    raise exception 'Order % is %, not out for delivery.', v_order.order_no, replace(v_order.status::text, '_', ' ')
      using errcode = '22023';
  end if;

  if length(trim(coalesce(p_receiver_name, ''))) = 0 then
    raise exception 'Enter the name of the person who received the order' using errcode = '22023';
  end if;
  if coalesce(p_photo_path, '') = '' then
    raise exception 'Take a photo of the delivered items' using errcode = '22023';
  end if;
  if split_part(p_photo_path, '/', 1) <> p_order_id::text then
    raise exception 'The delivery photo is not for this order' using errcode = '22023';
  end if;
  if (p_latitude is null) <> (p_longitude is null) then
    raise exception 'Location is incomplete' using errcode = '22023';
  end if;

  -- Device time (it matters when the phone was offline), kept between dispatch and now.
  v_at := least(greatest(coalesce(p_captured_at, now()), v_order.out_for_delivery_at), now());
  v_day := (v_at at time zone 'Asia/Manila')::date;

  insert into public.deliveries
    (order_id, rider_id, receiver_name, photo_path, latitude, longitude, gps_accuracy_m, captured_at)
  values
    (p_order_id, coalesce(v_order.rider_id, auth.uid()), left(trim(p_receiver_name), 200), p_photo_path,
     round(p_latitude, 6), round(p_longitude, 6), round(p_gps_accuracy_m, 1), v_at);

  update public.orders set status = 'delivered', delivered_at = v_at where id = p_order_id;

  insert into public.ledger_entries (partner_id, entry_type, amount_centavos, entry_date, order_id, description, created_by)
  values (v_order.partner_id, 'order_charge', v_order.total_centavos, v_day, p_order_id,
          'Order ' || v_order.order_no, auth.uid());

  if v_method not in ('none', 'cash', 'gcash') then
    raise exception 'Choose how the partner paid' using errcode = '22023';
  end if;

  if v_method <> 'none' then
    v_amount := case when (p_payment ->> 'amount_centavos') ~ '^\d{1,12}$'
                     then (p_payment ->> 'amount_centavos')::bigint end;
    if v_amount is null or v_amount <= 0 then
      raise exception 'Enter the amount paid' using errcode = '22023';
    end if;

    if v_method = 'cash' then
      insert into public.payments
        (partner_id, amount_centavos, method, status, source, order_id, collected_by, recorded_by, paid_at)
      values
        (v_order.partner_id, v_amount, 'cash', 'verified', 'delivery', p_order_id,
         coalesce(v_order.rider_id, auth.uid()), auth.uid(), v_at)
      returning * into v_payment;

      insert into public.ledger_entries (partner_id, entry_type, amount_centavos, entry_date, payment_id, description, created_by)
      values (v_order.partner_id, 'payment', -v_amount, v_day, v_payment.id,
              'Cash payment ' || v_payment.receipt_no || ' (order ' || v_order.order_no || ')', auth.uid());
    else
      v_ref := upper(regexp_replace(coalesce(p_payment ->> 'gcash_ref_no', ''), '[\s-]', '', 'g'));
      v_proof := nullif(p_payment ->> 'proof_photo_path', '');
      if v_ref !~ '^[0-9A-Z]{6,30}$' then
        raise exception 'Enter the GCash reference number' using errcode = '22023';
      end if;
      if v_proof is null then
        raise exception 'Add the GCash screenshot' using errcode = '22023';
      end if;
      if split_part(v_proof, '/', 1) <> v_order.partner_id::text then
        raise exception 'The GCash screenshot is not for this store' using errcode = '22023';
      end if;
      if exists (select 1 from public.payments where gcash_ref_no = v_ref and status <> 'rejected') then
        raise exception 'This GCash reference number was already used' using errcode = '22023';
      end if;

      insert into public.payments
        (partner_id, amount_centavos, method, status, gcash_ref_no, proof_photo_path, source, order_id,
         recorded_by, paid_at)
      values
        (v_order.partner_id, v_amount, 'gcash', 'pending_verification', v_ref, v_proof, 'delivery', p_order_id,
         auth.uid(), v_at)
      returning * into v_payment;
    end if;
  end if;

  return private.idem_save(p_idempotency_key, jsonb_build_object(
    'order_id', p_order_id,
    'status', 'delivered',
    'payment_id', v_payment.id,
    'receipt_no', v_payment.receipt_no,
    'payment_status', v_payment.status));
end;
$$;

grant execute on function
  public.confirm_order(uuid, uuid),
  public.pack_order(uuid, uuid),
  public.assign_rider(uuid, uuid, date, uuid),
  public.update_order_items(uuid, jsonb, uuid),
  public.dispatch_order(uuid, uuid),
  public.complete_delivery(uuid, text, text, numeric, numeric, numeric, timestamptz, jsonb, uuid)
to authenticated;
