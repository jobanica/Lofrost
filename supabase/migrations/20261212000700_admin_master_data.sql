-- LOFROST Phase 2 — admin master data: partners, machines, products & pricing.

---------------------------------------------------------------------------------------------------
-- Partners: the linked login must be a partner account; the collector an active staff account.
---------------------------------------------------------------------------------------------------
create or replace function private.check_partner_refs()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.profile_id is not null
     and (tg_op = 'INSERT' or new.profile_id is distinct from old.profile_id)
     and not exists (select 1 from public.profiles p where p.id = new.profile_id and p.role = 'partner') then
    raise exception 'The login must be a partner account' using errcode = '23514';
  end if;
  if new.assigned_collector_id is not null
     and (tg_op = 'INSERT' or new.assigned_collector_id is distinct from old.assigned_collector_id)
     and not exists (select 1 from public.profiles p
                     where p.id = new.assigned_collector_id and p.role = 'staff' and p.is_active) then
    raise exception 'The collector must be an active staff account' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger check_partner_refs before insert or update of profile_id, assigned_collector_id
  on public.partners for each row execute function private.check_partner_refs();

---------------------------------------------------------------------------------------------------
-- Machines: status changes only through functions, so "deployed" always matches an open
-- assignment. Admin may still edit descriptive columns directly.
---------------------------------------------------------------------------------------------------
revoke insert, update on public.machines from authenticated;
grant insert (id, code, serial_no, model, purchase_cost_centavos, notes) on public.machines to authenticated;
grant update (code, serial_no, model, purchase_cost_centavos, notes) on public.machines to authenticated;

create or replace function public.assign_machine(
  p_machine_id uuid,
  p_partner_id uuid,
  p_start_date date,
  p_notes text default null
)
returns public.machine_assignments
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_machine public.machines;
  v_partner public.partners;
  v_row public.machine_assignments;
begin
  perform private.require_role('admin');

  select * into v_machine from public.machines where id = p_machine_id for update;
  if v_machine.id is null then
    raise exception 'Machine not found' using errcode = 'P0002';
  end if;
  if v_machine.status = 'retired' then
    raise exception 'This machine is retired' using errcode = '22023';
  end if;
  if v_machine.status = 'deployed'
     or exists (select 1 from public.machine_assignments a
                where a.machine_id = p_machine_id and a.end_date is null) then
    raise exception 'This machine is already deployed. Pull it out first.' using errcode = '22023';
  end if;

  select * into v_partner from public.partners where id = p_partner_id;
  if v_partner.id is null then
    raise exception 'Partner not found' using errcode = 'P0002';
  end if;
  if v_partner.status = 'pulled_out' then
    raise exception 'This partner is pulled out' using errcode = '22023';
  end if;

  if p_start_date is null then
    raise exception 'Start date is required' using errcode = '22023';
  end if;
  if exists (select 1 from public.machine_assignments a
             where a.machine_id = p_machine_id and a.end_date > p_start_date) then
    raise exception 'Start date overlaps this machine''s previous assignment' using errcode = '22023';
  end if;

  insert into public.machine_assignments (machine_id, partner_id, start_date, notes, created_by)
  values (p_machine_id, p_partner_id, p_start_date, nullif(trim(p_notes), ''), auth.uid())
  returning * into v_row;

  update public.machines set status = 'deployed' where id = p_machine_id;
  return v_row;
end;
$$;

create or replace function public.end_machine_assignment(
  p_machine_id uuid,
  p_end_date date,
  p_new_status public.machine_status default 'in_warehouse',
  p_notes text default null
)
returns public.machine_assignments
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.machine_assignments;
begin
  perform private.require_role('admin');

  if p_new_status not in ('in_warehouse', 'under_repair', 'retired') then
    raise exception 'After pull-out the machine must be in warehouse, under repair or retired'
      using errcode = '22023';
  end if;

  perform 1 from public.machines where id = p_machine_id for update;
  select * into v_row from public.machine_assignments
   where machine_id = p_machine_id and end_date is null;
  if v_row.id is null then
    raise exception 'This machine is not deployed' using errcode = '22023';
  end if;
  if p_end_date is null or p_end_date < v_row.start_date then
    raise exception 'Pull-out date cannot be before the start date' using errcode = '22023';
  end if;

  update public.machine_assignments
     set end_date = p_end_date,
         notes = coalesce(nullif(trim(p_notes), ''), notes)
   where id = v_row.id
  returning * into v_row;

  update public.machines set status = p_new_status where id = p_machine_id;
  return v_row;
end;
$$;

-- For machines that are NOT deployed: in warehouse <-> under repair, or retire.
create or replace function public.set_machine_status(p_machine_id uuid, p_status public.machine_status)
returns public.machines
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_machine public.machines;
begin
  perform private.require_role('admin');
  if p_status = 'deployed' then
    raise exception 'Use "Assign to partner" to deploy a machine' using errcode = '22023';
  end if;

  select * into v_machine from public.machines where id = p_machine_id for update;
  if v_machine.id is null then
    raise exception 'Machine not found' using errcode = 'P0002';
  end if;
  if v_machine.status = 'deployed' then
    raise exception 'This machine is deployed. Pull it out first.' using errcode = '22023';
  end if;

  update public.machines set status = p_status where id = p_machine_id returning * into v_machine;
  return v_machine;
end;
$$;

---------------------------------------------------------------------------------------------------
-- Products: product + cost price saved together in one transaction. Idempotent by id
-- (the form carries the new product's id, so a double-tap cannot create two products).
---------------------------------------------------------------------------------------------------
revoke insert, update on public.products, public.product_costs from authenticated;

create or replace function public.admin_save_product(
  p_id uuid,
  p_name text,
  p_category public.product_category,
  p_unit text,
  p_selling_price_centavos bigint,
  p_cost_price_centavos bigint,
  p_photo_path text,
  p_is_active boolean,
  p_low_stock_threshold integer,
  p_tracks_batches boolean
)
returns public.products
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_product public.products;
begin
  perform private.require_role('admin');
  if p_id is null then
    raise exception 'Missing product id' using errcode = '22023';
  end if;

  insert into public.products as p
    (id, name, category, unit, selling_price_centavos, photo_path, is_active,
     low_stock_threshold, tracks_batches)
  values
    (p_id, trim(p_name), p_category, trim(p_unit), p_selling_price_centavos, nullif(p_photo_path, ''),
     p_is_active, p_low_stock_threshold, p_tracks_batches)
  on conflict (id) do update
    set name = excluded.name,
        category = excluded.category,
        unit = excluded.unit,
        selling_price_centavos = excluded.selling_price_centavos,
        photo_path = excluded.photo_path,
        is_active = excluded.is_active,
        low_stock_threshold = excluded.low_stock_threshold,
        tracks_batches = excluded.tracks_batches
  returning * into v_product;

  insert into public.product_costs as c (product_id, cost_price_centavos)
  values (p_id, p_cost_price_centavos)
  on conflict (product_id) do update
    set cost_price_centavos = excluded.cost_price_centavos
  where c.cost_price_centavos is distinct from excluded.cost_price_centavos;

  return v_product;
end;
$$;

create or replace function public.admin_set_product_active(p_id uuid, p_is_active boolean)
returns public.products
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_product public.products;
begin
  perform private.require_role('admin');
  update public.products set is_active = p_is_active where id = p_id returning * into v_product;
  if v_product.id is null then
    raise exception 'Product not found' using errcode = 'P0002';
  end if;
  return v_product;
end;
$$;

grant execute on function
  public.assign_machine(uuid, uuid, date, text),
  public.end_machine_assignment(uuid, date, public.machine_status, text),
  public.set_machine_status(uuid, public.machine_status),
  public.admin_save_product(uuid, text, public.product_category, text, bigint, bigint, text, boolean, integer, boolean),
  public.admin_set_product_active(uuid, boolean)
to authenticated;
