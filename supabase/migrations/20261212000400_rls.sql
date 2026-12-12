-- LOFROST — grants + Row Level Security on every table, plus RLS-respecting views.
-- Rule of thumb: authenticated users get SELECT (RLS filters rows). Direct INSERT/UPDATE/DELETE is
-- granted only on admin master data. Money & stock tables are written only by SECURITY DEFINER
-- functions.

---------------------------------------------------------------------------------------------------
-- Start from zero: nothing for anon, nothing implicit for authenticated.
---------------------------------------------------------------------------------------------------
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from anon, authenticated;

-- Re-grant the functions that authenticated users are meant to call.
grant execute on function
  public.today_ph(),
  public.admin_create_profile(uuid, public.user_role, text, text),
  public.admin_update_profile(uuid, text, boolean),
  public.get_partner_balances(uuid)
to authenticated;

-- Read access (rows filtered by RLS below).
grant select on
  public.profiles, public.routes, public.partners, public.machines, public.machine_assignments,
  public.machine_maintenance_logs, public.products, public.product_costs, public.partner_prices,
  public.orders, public.order_items, public.order_item_costs, public.deliveries,
  public.stock_ins, public.stock_in_items, public.inventory_movements,
  public.collection_tasks, public.remittances, public.payments, public.ledger_entries,
  public.audit_log, public.app_settings, public.notifications, public.push_subscriptions,
  public.sms_messages
to authenticated;

-- Direct writes (admin master data; RLS restricts to admin).
grant insert, update on
  public.routes, public.partners, public.machines, public.machine_maintenance_logs,
  public.products, public.product_costs
to authenticated;
grant delete on public.routes, public.partner_prices to authenticated;
grant insert, update on public.partner_prices to authenticated;
grant update (inactive_partner_days, sms_enabled) on public.app_settings to authenticated;
grant update (collector_id) on public.collection_tasks to authenticated;
grant update (read_at) on public.notifications to authenticated;
grant insert, delete on public.push_subscriptions to authenticated;

---------------------------------------------------------------------------------------------------
-- Enable RLS everywhere.
---------------------------------------------------------------------------------------------------
do $$
declare
  t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end;
$$;

---------------------------------------------------------------------------------------------------
-- Policies
---------------------------------------------------------------------------------------------------

-- profiles: own row; admin all. (Writes only via admin functions / service role.)
create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select private.is_admin()));

-- routes: everyone logged in (staff/admin) reads; admin writes.
create policy routes_select on public.routes for select to authenticated
  using ((select private.is_admin()) or (select private.is_staff()));
create policy routes_admin_insert on public.routes for insert to authenticated
  with check ((select private.is_admin()));
create policy routes_admin_update on public.routes for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy routes_admin_delete on public.routes for delete to authenticated
  using ((select private.is_admin()));

-- partners
create policy partners_select on public.partners for select to authenticated
  using (
    (select private.is_admin())
    or id = (select private.my_partner_id())
    or private.staff_can_access_partner(id)
  );
create policy partners_admin_insert on public.partners for insert to authenticated
  with check ((select private.is_admin()));
create policy partners_admin_update on public.partners for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- machines & maintenance: admin only. Assignments: admin read, written by functions.
create policy machines_admin_select on public.machines for select to authenticated
  using ((select private.is_admin()));
create policy machines_admin_insert on public.machines for insert to authenticated
  with check ((select private.is_admin()));
create policy machines_admin_update on public.machines for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy machine_assignments_admin_select on public.machine_assignments for select to authenticated
  using ((select private.is_admin()));
create policy machine_maintenance_admin_select on public.machine_maintenance_logs for select to authenticated
  using ((select private.is_admin()));
create policy machine_maintenance_admin_insert on public.machine_maintenance_logs for insert to authenticated
  with check ((select private.is_admin()));
create policy machine_maintenance_admin_update on public.machine_maintenance_logs for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- products: admin all; staff all (names on delivery lists); partners active only.
create policy products_select on public.products for select to authenticated
  using (
    (select private.is_admin())
    or (select private.is_staff())
    or (is_active and (select private.my_partner_id()) is not null)
  );
create policy products_admin_insert on public.products for insert to authenticated
  with check ((select private.is_admin()));
create policy products_admin_update on public.products for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- product_costs: admin only.
create policy product_costs_admin_select on public.product_costs for select to authenticated
  using ((select private.is_admin()));
create policy product_costs_admin_insert on public.product_costs for insert to authenticated
  with check ((select private.is_admin()));
create policy product_costs_admin_update on public.product_costs for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- partner_prices: admin all; partner reads own.
create policy partner_prices_select on public.partner_prices for select to authenticated
  using ((select private.is_admin()) or partner_id = (select private.my_partner_id()));
create policy partner_prices_admin_insert on public.partner_prices for insert to authenticated
  with check ((select private.is_admin()));
create policy partner_prices_admin_update on public.partner_prices for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy partner_prices_admin_delete on public.partner_prices for delete to authenticated
  using ((select private.is_admin()));

-- orders: admin all; partner own; rider the orders assigned to them.
create policy orders_select on public.orders for select to authenticated
  using (
    (select private.is_admin())
    or partner_id = (select private.my_partner_id())
    or (rider_id = (select auth.uid()) and (select private.is_staff()))
  );
-- order_items / deliveries follow the order's visibility (orders RLS applies inside EXISTS).
create policy order_items_select on public.order_items for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id));
create policy deliveries_select on public.deliveries for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id));
create policy order_item_costs_admin_select on public.order_item_costs for select to authenticated
  using ((select private.is_admin()));

-- inventory: admin only.
create policy stock_ins_admin_select on public.stock_ins for select to authenticated
  using ((select private.is_admin()));
create policy stock_in_items_admin_select on public.stock_in_items for select to authenticated
  using ((select private.is_admin()));
create policy inventory_movements_admin_select on public.inventory_movements for select to authenticated
  using ((select private.is_admin()));

-- collection_tasks: admin all (+ reassign collector); staff their own. Partners: none.
create policy collection_tasks_select on public.collection_tasks for select to authenticated
  using (
    (select private.is_admin())
    or (collector_id = (select auth.uid()) and (select private.is_staff()))
  );
create policy collection_tasks_admin_update on public.collection_tasks for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- remittances: admin all; staff own.
create policy remittances_select on public.remittances for select to authenticated
  using (
    (select private.is_admin())
    or (staff_id = (select auth.uid()) and (select private.is_staff()))
  );

-- payments: admin all; partner own; staff the ones they collected/recorded.
create policy payments_select on public.payments for select to authenticated
  using (
    (select private.is_admin())
    or partner_id = (select private.my_partner_id())
    or ((select private.is_staff())
        and (collected_by = (select auth.uid()) or recorded_by = (select auth.uid())))
  );

-- ledger: admin all; partner own. (Staff see balances via get_partner_balances().)
create policy ledger_entries_select on public.ledger_entries for select to authenticated
  using ((select private.is_admin()) or partner_id = (select private.my_partner_id()));

-- audit log: admin read only.
create policy audit_log_admin_select on public.audit_log for select to authenticated
  using ((select private.is_admin()));

-- settings: everyone logged in reads; admin updates.
create policy app_settings_select on public.app_settings for select to authenticated
  using ((select private.current_app_role()) is not null);
create policy app_settings_admin_update on public.app_settings for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- notifications: own only (mark as read).
create policy notifications_own_select on public.notifications for select to authenticated
  using (recipient_id = (select auth.uid()));
create policy notifications_own_update on public.notifications for update to authenticated
  using (recipient_id = (select auth.uid())) with check (recipient_id = (select auth.uid()));

-- push subscriptions: own only.
create policy push_subscriptions_own_select on public.push_subscriptions for select to authenticated
  using (profile_id = (select auth.uid()));
create policy push_subscriptions_own_insert on public.push_subscriptions for insert to authenticated
  with check (profile_id = (select auth.uid()) and (select private.current_app_role()) is not null);
create policy push_subscriptions_own_delete on public.push_subscriptions for delete to authenticated
  using (profile_id = (select auth.uid()));

-- sms outbox: admin read only.
create policy sms_messages_admin_select on public.sms_messages for select to authenticated
  using ((select private.is_admin()));

-- auth_login_attempts, idempotency_keys: RLS on, no policies => only service role / functions.

---------------------------------------------------------------------------------------------------
-- Views (security_invoker: the caller's RLS applies)
---------------------------------------------------------------------------------------------------

-- Stock on hand = sum of the movement log. Admin only.
create view public.v_stock_levels with (security_invoker = true) as
select
  p.id as product_id,
  p.name,
  p.category,
  p.unit,
  p.is_active,
  p.low_stock_threshold,
  coalesce(sum(m.qty_change), 0)::integer as qty_on_hand,
  coalesce(sum(m.qty_change), 0) <= p.low_stock_threshold as is_low
from public.products p
left join public.inventory_movements m on m.product_id = p.id
where (select private.is_admin())
group by p.id;

-- Cash a staff member is holding (collected, not yet remitted).
create view public.v_staff_cash_on_hand with (security_invoker = true) as
select
  py.collected_by as staff_id,
  sum(py.amount_centavos)::bigint as cash_on_hand_centavos,
  count(*)::integer as payment_count
from public.payments py
where py.method = 'cash' and py.remittance_id is null and py.collected_by is not null
group by py.collected_by;

grant select on public.v_stock_levels, public.v_staff_cash_on_hand to authenticated;
