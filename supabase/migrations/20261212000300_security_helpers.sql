-- LOFROST — role helpers (used by RLS + RPCs), audit trigger, idempotency helpers,
-- PIN-lockout functions, admin profile functions, read helpers.

---------------------------------------------------------------------------------------------------
-- Role helpers. SECURITY DEFINER so they can read profiles/partners without RLS recursion.
-- In policies always call them as `(select private.fn())` so Postgres evaluates them once.
---------------------------------------------------------------------------------------------------
create or replace function private.current_app_role()
returns public.user_role
language sql
stable
security definer
set search_path = ''
as $$
  select p.role from public.profiles p where p.id = auth.uid() and p.is_active;
$$;

create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(private.current_app_role() = 'admin', false);
$$;

create or replace function private.is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(private.current_app_role() = 'staff', false);
$$;

-- The partner record that belongs to the logged-in partner user (null for everyone else).
create or replace function private.my_partner_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select pa.id
  from public.partners pa
  join public.profiles pr on pr.id = pa.profile_id
  where pa.profile_id = auth.uid() and pr.is_active and pr.role = 'partner';
$$;

-- Staff may see a partner when they are its assigned collector, have an active delivery for it,
-- or have a collection task for it today / still pending.
create or replace function private.staff_can_access_partner(p_partner_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_staff() and (
    exists (select 1 from public.partners pa
            where pa.id = p_partner_id and pa.assigned_collector_id = auth.uid())
    or exists (select 1 from public.orders o
               where o.partner_id = p_partner_id and o.rider_id = auth.uid()
                 and (o.status in ('confirmed', 'packed', 'out_for_delivery')
                      or (o.status = 'delivered' and o.delivery_date = public.today_ph())))
    or exists (select 1 from public.collection_tasks ct
               where ct.partner_id = p_partner_id and ct.collector_id = auth.uid()
                 and (ct.status = 'pending' or ct.task_date = public.today_ph()))
  );
$$;

-- For RPCs: raise unless the caller has one of the given roles. Returns the caller's role.
create or replace function private.require_role(variadic p_roles public.user_role[])
returns public.user_role
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_role public.user_role := private.current_app_role();
begin
  if v_role is null or not (v_role = any (p_roles)) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return v_role;
end;
$$;

grant execute on function
  private.current_app_role(),
  private.is_admin(),
  private.is_staff(),
  private.my_partner_id(),
  private.staff_can_access_partner(uuid),
  private.require_role(public.user_role[])
to authenticated, service_role;

---------------------------------------------------------------------------------------------------
-- Audit trigger: who, what, when, before/after.
-- Trigger args = primary-key column names (default 'id').
---------------------------------------------------------------------------------------------------
create or replace function private.audit_row_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old   jsonb;
  v_new   jsonb;
  v_row   jsonb;
  v_id    text;
  v_actor uuid := auth.uid();
  v_role  text;
  v_parts text[] := '{}';
  v_col   text;
begin
  if tg_op in ('UPDATE', 'DELETE') then v_old := to_jsonb(old); end if;
  if tg_op in ('INSERT', 'UPDATE') then v_new := to_jsonb(new); end if;
  if tg_op = 'UPDATE' and v_old = v_new then
    return null;
  end if;

  v_row := coalesce(v_new, v_old);
  if tg_nargs = 0 then
    v_id := v_row ->> 'id';
  else
    foreach v_col in array tg_argv loop
      v_parts := v_parts || (v_row ->> v_col);
    end loop;
    v_id := array_to_string(v_parts, ':');
  end if;

  select p.role::text into v_role from public.profiles p where p.id = v_actor;
  v_role := coalesce(
    v_role,
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role',
    current_user
  );

  insert into public.audit_log (actor_id, actor_role, table_name, record_id, action, old_data, new_data)
  values (v_actor, v_role, tg_table_name, v_id, tg_op, v_old, v_new);
  return null;
end;
$$;

do $$
declare
  r record;
begin
  for r in
    select * from (values
      ('profiles', null), ('partners', null), ('machines', null), ('machine_assignments', null),
      ('machine_maintenance_logs', null), ('products', null), ('product_costs', 'product_id'),
      ('partner_prices', 'partner_id,product_id'), ('orders', null), ('order_items', null),
      ('order_item_costs', 'order_item_id'), ('deliveries', 'order_id'), ('stock_ins', null),
      ('stock_in_items', null), ('inventory_movements', null), ('collection_tasks', null),
      ('remittances', null), ('payments', null), ('ledger_entries', null), ('app_settings', null)
    ) as t (tbl, pk)
  loop
    execute format(
      'create trigger audit_row_change after insert or update or delete on public.%I
         for each row execute function private.audit_row_change(%s)',
      r.tbl,
      coalesce((select string_agg(quote_literal(trim(c)), ', ')
                from unnest(string_to_array(r.pk, ',')) as c), '')
    );
  end loop;
end;
$$;

-- app_settings.updated_by follows whoever changed it.
create or replace function private.app_settings_stamp()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_by := auth.uid();
  return new;
end;
$$;
create trigger app_settings_stamp before update on public.app_settings
  for each row execute function private.app_settings_stamp();

---------------------------------------------------------------------------------------------------
-- Idempotency helpers for every mutating RPC.
--   v := private.idem_claim(p_key, 'action');  if v is not null then return v; end if;
--   ... do the work ...
--   return private.idem_save(p_key, result);
-- A concurrent duplicate blocks on the unique key until the first commits, then gets its result.
---------------------------------------------------------------------------------------------------
create or replace function private.idem_claim(p_key uuid, p_action text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.idempotency_keys;
begin
  if p_key is null then
    raise exception 'Missing idempotency key' using errcode = '22023';
  end if;

  insert into public.idempotency_keys (key, actor_id, action)
  values (p_key, auth.uid(), p_action)
  on conflict (key) do nothing;
  if found then
    return null; -- first time: caller proceeds
  end if;

  select * into v_row from public.idempotency_keys where key = p_key;
  if v_row.action <> p_action or v_row.actor_id is distinct from auth.uid() then
    raise exception 'Idempotency key already used for a different request' using errcode = '22023';
  end if;
  return coalesce(v_row.result, '{}'::jsonb);
end;
$$;

create or replace function private.idem_save(p_key uuid, p_result jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.idempotency_keys set result = coalesce(p_result, '{}'::jsonb) where key = p_key;
  return coalesce(p_result, '{}'::jsonb);
end;
$$;
grant execute on function private.idem_claim(uuid, text), private.idem_save(uuid, jsonb)
  to authenticated, service_role;

---------------------------------------------------------------------------------------------------
-- PIN lockout (called only by the Next.js login server route with the service-role key).
-- 5 wrong PINs -> locked for 15 minutes.
---------------------------------------------------------------------------------------------------
create or replace function public.auth_login_locked_until(p_mobile text)
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select a.locked_until from public.auth_login_attempts a
  where a.mobile = p_mobile and a.locked_until > now();
$$;

create or replace function public.auth_record_login_result(p_mobile text, p_success boolean)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_max_attempts constant integer := 5;
  c_lock_for constant interval := interval '15 minutes';
  v_row public.auth_login_attempts;
begin
  if p_success then
    delete from public.auth_login_attempts where mobile = p_mobile;
    return null;
  end if;

  insert into public.auth_login_attempts as a (mobile, failed_count, last_failed_at)
  values (p_mobile, 1, now())
  on conflict (mobile) do update
    set failed_count = case when a.locked_until is not null and a.locked_until <= now()
                            then 1 else a.failed_count + 1 end,
        locked_until = case when a.locked_until is not null and a.locked_until <= now()
                            then null else a.locked_until end,
        last_failed_at = now()
  returning * into v_row;

  if v_row.failed_count >= c_max_attempts and v_row.locked_until is null then
    update public.auth_login_attempts set locked_until = now() + c_lock_for
    where mobile = p_mobile
    returning * into v_row;
  end if;
  return v_row.locked_until;
end;
$$;

create or replace function public.auth_clear_lockout(p_mobile text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.auth_login_attempts where mobile = p_mobile;
$$;

revoke execute on function
  public.auth_login_locked_until(text),
  public.auth_record_login_result(text, boolean),
  public.auth_clear_lockout(text)
from public, anon, authenticated;
grant execute on function
  public.auth_login_locked_until(text),
  public.auth_record_login_result(text, boolean),
  public.auth_clear_lockout(text)
to service_role;

---------------------------------------------------------------------------------------------------
-- Admin profile management (called with the ADMIN's own session so the audit log names them).
-- The Auth user itself is created/updated by the server route via the Auth admin API.
---------------------------------------------------------------------------------------------------
create or replace function public.admin_create_profile(
  p_user_id uuid,
  p_role public.user_role,
  p_full_name text,
  p_mobile text
)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile public.profiles;
begin
  perform private.require_role('admin');
  insert into public.profiles (id, role, full_name, mobile)
  values (p_user_id, p_role, trim(p_full_name), p_mobile)
  returning * into v_profile;
  return v_profile;
end;
$$;

create or replace function public.admin_update_profile(
  p_user_id uuid,
  p_full_name text,
  p_is_active boolean
)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile public.profiles;
begin
  perform private.require_role('admin');
  if p_user_id = auth.uid() and not p_is_active then
    raise exception 'You cannot deactivate your own account' using errcode = '22023';
  end if;
  update public.profiles
     set full_name = trim(p_full_name), is_active = p_is_active
   where id = p_user_id
  returning * into v_profile;
  if v_profile.id is null then
    raise exception 'User not found' using errcode = 'P0002';
  end if;
  return v_profile;
end;
$$;

grant execute on function
  public.admin_create_profile(uuid, public.user_role, text, text),
  public.admin_update_profile(uuid, text, boolean)
to authenticated;

---------------------------------------------------------------------------------------------------
-- Read helpers
---------------------------------------------------------------------------------------------------

-- Partner balances, always derived from the ledger. Filtered to what the caller may see.
create or replace function public.get_partner_balances(p_partner_id uuid default null)
returns table (
  partner_id              uuid,
  store_name              text,
  balance_centavos        bigint,
  pending_gcash_centavos  bigint,
  last_order_at           timestamptz,
  last_payment_at         timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    pa.id,
    pa.store_name,
    coalesce((select sum(l.amount_centavos) from public.ledger_entries l
              where l.partner_id = pa.id), 0)::bigint,
    coalesce((select sum(py.amount_centavos) from public.payments py
              where py.partner_id = pa.id and py.status = 'pending_verification'), 0)::bigint,
    (select max(o.created_at) from public.orders o
      where o.partner_id = pa.id and o.status <> 'cancelled'),
    (select max(py.paid_at) from public.payments py
      where py.partner_id = pa.id and py.status = 'verified')
  from public.partners pa
  where (p_partner_id is null or pa.id = p_partner_id)
    and (
      private.is_admin()
      or pa.id = private.my_partner_id()
      or private.staff_can_access_partner(pa.id)
    );
$$;
grant execute on function public.get_partner_balances(uuid) to authenticated;
