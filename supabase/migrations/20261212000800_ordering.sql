-- Phase 3: partner ordering.
--   get_order_catalog  — active products with the price this partner pays (special price first)
--   place_order        — prices computed here, never taken from the client; idempotent
--   cancel_order       — only while the order is still Pending (partner: own orders only)
-- Admin may encode an order on behalf of a partner (source = admin_encoded).

---------------------------------------------------------------------------------------------------
-- Which partner an ordering call is about. Partners: always their own store (asking for another
-- store is refused). Admin: must name the store.
---------------------------------------------------------------------------------------------------
create or replace function private.ordering_partner_id(p_partner_id uuid)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_role public.user_role := private.require_role('admin', 'partner');
  v_mine uuid;
begin
  if v_role = 'partner' then
    v_mine := private.my_partner_id();
    if v_mine is null then
      raise exception 'Your store is not set up yet. Please contact LOFROST.' using errcode = '22023';
    end if;
    if p_partner_id is not null and p_partner_id <> v_mine then
      raise exception 'Not allowed' using errcode = '42501';
    end if;
    return v_mine;
  end if;

  if p_partner_id is null then
    raise exception 'Choose a partner' using errcode = '22023';
  end if;
  return p_partner_id;
end;
$$;

---------------------------------------------------------------------------------------------------
-- Catalog: active products and the price this partner pays. No cost prices here.
---------------------------------------------------------------------------------------------------
create or replace function public.get_order_catalog(p_partner_id uuid default null)
returns table (
  product_id              uuid,
  name                    text,
  category                public.product_category,
  unit                    text,
  photo_path              text,
  price_centavos          bigint,
  regular_price_centavos  bigint,
  is_special_price        boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  with target as (select private.ordering_partner_id(p_partner_id) as partner_id)
  select
    p.id,
    p.name,
    p.category,
    p.unit,
    p.photo_path,
    coalesce(pp.price_centavos, p.selling_price_centavos),
    p.selling_price_centavos,
    pp.price_centavos is not null
  from public.products p
  cross join target t
  left join public.partner_prices pp on pp.partner_id = t.partner_id and pp.product_id = p.id
  where p.is_active
  order by p.category, p.name;
$$;

---------------------------------------------------------------------------------------------------
-- Cart lines from JSON. Bad ids / quantities come back as null so the caller can reject them.
---------------------------------------------------------------------------------------------------
create or replace function private.parse_cart(p_items jsonb)
returns table (product_id uuid, qty integer)
language sql
immutable
set search_path = ''
as $$
  select
    private.try_uuid(e ->> 'product_id'),
    case when (e ->> 'qty') ~ '^\d{1,6}$' then (e ->> 'qty')::integer end
  from jsonb_array_elements(p_items) e;
$$;

---------------------------------------------------------------------------------------------------
-- place_order(items, notes, partner, key)
--   p_items: [{"product_id": uuid, "qty": int}, ...]  — any price sent by the client is ignored.
--   Returns {"order_id", "order_no", "total_centavos"}; a repeated key returns the same result.
---------------------------------------------------------------------------------------------------
create or replace function public.place_order(
  p_items jsonb,
  p_notes text default null,
  p_partner_id uuid default null,
  p_idempotency_key uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_partner_id uuid := private.ordering_partner_id(p_partner_id);
  v_role public.user_role := private.current_app_role();
  v_prior jsonb;
  v_status public.partner_status;
  v_order public.orders;
  v_lines integer;
  v_result jsonb;
begin
  v_prior := private.idem_claim(p_idempotency_key, 'place_order');
  if v_prior is not null then
    return v_prior;
  end if;

  select status into v_status from public.partners where id = v_partner_id;
  if v_status is null then
    raise exception 'Partner not found' using errcode = 'P0002';
  end if;
  if v_status <> 'active' then
    raise exception 'This store is not active, so it cannot order right now. Please contact LOFROST.'
      using errcode = '22023';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Your cart is empty' using errcode = '22023';
  end if;
  if jsonb_array_length(p_items) > 100 then
    raise exception 'Too many items in one order' using errcode = '22023';
  end if;

  -- Check every line before writing anything.
  if exists (select 1 from private.parse_cart(p_items) where product_id is null) then
    raise exception 'A product in your cart is not valid' using errcode = '22023';
  end if;
  if exists (select 1 from private.parse_cart(p_items) where qty is null or qty < 1 or qty > 9999) then
    raise exception 'Quantity must be between 1 and 9,999' using errcode = '22023';
  end if;
  if (select count(*) <> count(distinct product_id) from private.parse_cart(p_items)) then
    raise exception 'The same product is in the cart twice' using errcode = '22023';
  end if;
  if exists (
    select 1 from private.parse_cart(p_items) c
    left join public.products p on p.id = c.product_id
    where p.id is null or not p.is_active
  ) then
    raise exception 'Some products are no longer available. Please check your cart.' using errcode = '22023';
  end if;

  insert into public.orders (partner_id, status, source, placed_by, notes)
  values (
    v_partner_id,
    'pending',
    case when v_role = 'admin' then 'admin_encoded' else 'partner_app' end::public.order_source,
    auth.uid(),
    nullif(left(trim(coalesce(p_notes, '')), 500), '')
  )
  returning * into v_order;

  -- Price = this partner's special price, else the product's selling price (server-side only).
  insert into public.order_items (order_id, product_id, product_name, unit, qty, unit_price_centavos)
  select v_order.id, p.id, p.name, p.unit, c.qty, coalesce(pp.price_centavos, p.selling_price_centavos)
  from private.parse_cart(p_items) c
  join public.products p on p.id = c.product_id
  left join public.partner_prices pp on pp.partner_id = v_partner_id and pp.product_id = p.id;
  get diagnostics v_lines = row_count;

  update public.orders o
     set total_centavos = (select coalesce(sum(i.line_total_centavos), 0)
                           from public.order_items i where i.order_id = o.id)
   where o.id = v_order.id
  returning * into v_order;

  v_result := jsonb_build_object(
    'order_id', v_order.id,
    'order_no', v_order.order_no,
    'total_centavos', v_order.total_centavos,
    'lines', v_lines
  );
  return private.idem_save(p_idempotency_key, v_result);
end;
$$;

---------------------------------------------------------------------------------------------------
-- cancel_order: only while Pending. Partners can cancel only their own orders.
-- (Admin cancelling later statuses, with stock returned, comes with deliveries in Phase 5.)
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
begin
  v_prior := private.idem_claim(p_idempotency_key, 'cancel_order');
  if v_prior is not null then
    return v_prior;
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if v_order.id is null
     or (v_role = 'partner' and v_order.partner_id is distinct from private.my_partner_id()) then
    raise exception 'Order not found' using errcode = 'P0002';
  end if;
  if v_order.status <> 'pending' then
    raise exception 'This order can no longer be cancelled because it is already %.',
      replace(v_order.status::text, '_', ' ')
      using errcode = '22023';
  end if;

  update public.orders
     set status = 'cancelled',
         cancelled_at = now(),
         cancelled_by = auth.uid(),
         cancel_reason = nullif(left(trim(coalesce(p_reason, '')), 500), '')
   where id = p_order_id
  returning * into v_order;

  return private.idem_save(p_idempotency_key,
    jsonb_build_object('order_id', v_order.id, 'order_no', v_order.order_no, 'status', v_order.status));
end;
$$;

grant execute on function
  public.get_order_catalog(uuid),
  public.place_order(jsonb, text, uuid, uuid),
  public.cancel_order(uuid, text, uuid)
to authenticated;

