-- Phase 4: warehouse inventory.
--   private.add_stock_movement — the ONLY writer of inventory_movements (locks the product row,
--                                computes balance_after, refuses negative stock)
--   record_stock_in            — supplier delivery: header + lines + stock_in movements
--   adjust_stock               — manual adjustment with a required reason
-- Stock on hand is never stored: it is the sum of the movement log (balance_after is a snapshot
-- written under the product row lock, so it always equals that sum).

-- 'YYYY-MM-DD' -> date, or null when it is not a real date (e.g. 2026-02-30).
create or replace function private.try_date(p text)
returns date
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p is null or p !~ '^\d{4}-\d{2}-\d{2}$' then
    return null;
  end if;
  return p::date;
exception when others then
  return null;
end;
$$;

---------------------------------------------------------------------------------------------------
-- One movement. Caller must already have checked the role. Locks the product row first so two
-- movements for the same product run one after the other.
---------------------------------------------------------------------------------------------------
create or replace function private.add_stock_movement(
  p_product_id uuid,
  p_type public.inventory_movement_type,
  p_qty_change integer,
  p_reason public.adjustment_reason default null,
  p_stock_in_item_id uuid default null,
  p_order_id uuid default null,
  p_notes text default null
)
returns public.inventory_movements
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
  v_unit text;
  v_on_hand integer;
  v_row public.inventory_movements;
begin
  select name, unit into v_name, v_unit from public.products where id = p_product_id for update;
  if v_name is null then
    raise exception 'Product not found' using errcode = 'P0002';
  end if;

  select coalesce(sum(qty_change), 0)::integer into v_on_hand
  from public.inventory_movements where product_id = p_product_id;

  if v_on_hand + p_qty_change < 0 then
    raise exception 'Not enough stock of %: only % % on hand.', v_name, v_on_hand, v_unit
      using errcode = '22023';
  end if;

  insert into public.inventory_movements
    (product_id, movement_type, qty_change, balance_after, adjustment_reason, stock_in_item_id,
     order_id, notes, created_by)
  values
    (p_product_id, p_type, p_qty_change, v_on_hand + p_qty_change, p_reason, p_stock_in_item_id,
     p_order_id, nullif(left(trim(coalesce(p_notes, '')), 500), ''), auth.uid())
  returning * into v_row;
  return v_row;
end;
$$;

---------------------------------------------------------------------------------------------------
-- record_stock_in(supplier, reference, date, notes, items, key)
--   p_items: [{"product_id", "qty", "unit_cost_centavos", "batch_no", "expiry_date"}, ...]
--   Batch no. + expiry are required for products that track batches (premix).
---------------------------------------------------------------------------------------------------
create or replace function public.record_stock_in(
  p_supplier_name text,
  p_reference_no text,
  p_received_date date,
  p_notes text,
  p_items jsonb,
  p_idempotency_key uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prior jsonb;
  v_stock_in_id uuid;
  v_line record;
  v_item_id uuid;
  v_lines integer := 0;
  v_total bigint := 0;
begin
  perform private.require_role('admin');
  v_prior := private.idem_claim(p_idempotency_key, 'record_stock_in');
  if v_prior is not null then
    return v_prior;
  end if;

  if length(trim(coalesce(p_supplier_name, ''))) = 0 then
    raise exception 'Enter the supplier name' using errcode = '22023';
  end if;
  if p_received_date is null or p_received_date > public.today_ph() then
    raise exception 'The date received cannot be in the future' using errcode = '22023';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Add at least one product' using errcode = '22023';
  end if;
  if jsonb_array_length(p_items) > 100 then
    raise exception 'Too many lines in one delivery' using errcode = '22023';
  end if;

  insert into public.stock_ins (supplier_name, reference_no, received_date, notes, created_by)
  values (trim(p_supplier_name), nullif(trim(coalesce(p_reference_no, '')), ''), p_received_date,
          nullif(trim(coalesce(p_notes, '')), ''), auth.uid())
  returning id into v_stock_in_id;

  -- Lines in product-id order, so concurrent deliveries lock products in the same order.
  for v_line in
    select
      private.try_uuid(e ->> 'product_id') as product_id,
      case when (e ->> 'qty') ~ '^\d{1,6}$' then (e ->> 'qty')::integer end as qty,
      case when (e ->> 'unit_cost_centavos') ~ '^\d{1,12}$' then (e ->> 'unit_cost_centavos')::bigint end as unit_cost,
      nullif(trim(coalesce(e ->> 'batch_no', '')), '') as batch_no,
      e ->> 'expiry_date' as expiry_text,
      p.name, p.tracks_batches
    from jsonb_array_elements(p_items) with ordinality as x(e, n)
    left join public.products p on p.id = private.try_uuid(e ->> 'product_id')
    order by product_id, x.n
  loop
    if v_line.name is null then
      raise exception 'A product in the list is not valid' using errcode = '22023';
    end if;
    if v_line.qty is null or v_line.qty < 1 or v_line.qty > 999999 then
      raise exception 'Enter a quantity for %', v_line.name using errcode = '22023';
    end if;
    if v_line.unit_cost is null then
      raise exception 'Enter the cost per unit for %', v_line.name using errcode = '22023';
    end if;
    if coalesce(v_line.expiry_text, '') <> '' and private.try_date(v_line.expiry_text) is null then
      raise exception 'Enter a valid expiry date for %', v_line.name using errcode = '22023';
    end if;
    if v_line.tracks_batches and (v_line.batch_no is null or coalesce(v_line.expiry_text, '') = '') then
      raise exception 'Enter the batch no. and expiry date for %', v_line.name using errcode = '22023';
    end if;

    insert into public.stock_in_items (stock_in_id, product_id, qty, unit_cost_centavos, batch_no, expiry_date)
    values (v_stock_in_id, v_line.product_id, v_line.qty, v_line.unit_cost, v_line.batch_no,
            private.try_date(v_line.expiry_text))
    returning id into v_item_id;

    perform private.add_stock_movement(v_line.product_id, 'stock_in', v_line.qty, null, v_item_id);
    v_lines := v_lines + 1;
    v_total := v_total + v_line.qty::bigint * v_line.unit_cost;
  end loop;

  return private.idem_save(p_idempotency_key, jsonb_build_object(
    'stock_in_id', v_stock_in_id, 'lines', v_lines, 'total_cost_centavos', v_total));
end;
$$;

---------------------------------------------------------------------------------------------------
-- adjust_stock(product, qty_change, reason, notes, key)
--   damaged / expired can only remove stock; count_correction can add or remove.
---------------------------------------------------------------------------------------------------
create or replace function public.adjust_stock(
  p_product_id uuid,
  p_qty_change integer,
  p_reason public.adjustment_reason,
  p_notes text,
  p_idempotency_key uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prior jsonb;
  v_row public.inventory_movements;
begin
  perform private.require_role('admin');
  v_prior := private.idem_claim(p_idempotency_key, 'adjust_stock');
  if v_prior is not null then
    return v_prior;
  end if;

  if p_reason is null then
    raise exception 'Choose a reason' using errcode = '22023';
  end if;
  if p_qty_change is null or p_qty_change = 0 or abs(p_qty_change) > 999999 then
    raise exception 'Enter how many to add or remove' using errcode = '22023';
  end if;
  if p_reason in ('damaged', 'expired') and p_qty_change > 0 then
    raise exception 'Damaged or expired stock can only be removed' using errcode = '22023';
  end if;

  v_row := private.add_stock_movement(p_product_id, 'adjustment', p_qty_change, p_reason, null, null, p_notes);

  return private.idem_save(p_idempotency_key, jsonb_build_object(
    'movement_id', v_row.id, 'product_id', v_row.product_id, 'balance_after', v_row.balance_after));
end;
$$;

grant execute on function
  public.record_stock_in(text, text, date, text, jsonb, uuid),
  public.adjust_stock(uuid, integer, public.adjustment_reason, text, uuid)
to authenticated;
