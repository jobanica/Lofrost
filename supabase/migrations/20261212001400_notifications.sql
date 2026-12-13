-- Phase 9: notifications.
--   In-app notifications are written by triggers in the same transaction as the event, so they
--   only exist if the event really happened (deferred until commit, so totals and balances are final).
--   Partners: order confirmed, out for delivery, payment received, balance reminder the evening
--             before a collection. These also go out as web push (+ SMS when switched on) by the
--             app's dispatcher, which claims them with claim_outgoing_notifications().
--   Admins (in-app only): new order from a store, GCash to check, low stock, remittance shortage.

-- sent_at: when push / SMS delivery was done. Admin notifications need none (set at insert).
alter table public.notifications add column sent_at timestamptz;
update public.notifications set sent_at = created_at;
create index notifications_unsent_idx on public.notifications (created_at) where sent_at is null;

---------------------------------------------------------------------------------------------------
-- Helpers
---------------------------------------------------------------------------------------------------
-- 123450 → '₱1,234.50' (for notification text; the app formats amounts everywhere else).
create or replace function private.format_peso(p_centavos bigint)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when p_centavos < 0 then '-' else '' end || '₱'
         || to_char(abs(p_centavos) / 100, 'FM999,999,999,990') || '.'
         || lpad((abs(p_centavos) % 100)::text, 2, '0');
$$;

create or replace function private.notify(
  p_recipient uuid, p_type public.notification_type, p_title text, p_body text, p_link text, p_data jsonb
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.notifications (recipient_id, type, title, body, link, data, sent_at)
  select pr.id, p_type, p_title, p_body, p_link, coalesce(p_data, '{}'::jsonb),
         case when pr.role = 'partner' then null else now() end
  from public.profiles pr
  where pr.id = p_recipient and pr.is_active;
$$;

create or replace function private.notify_admins(
  p_type public.notification_type, p_title text, p_body text, p_link text, p_data jsonb
)
returns void
language sql
security definer
set search_path = ''
as $$
  select private.notify(pr.id, p_type, p_title, p_body, p_link, p_data)
  from public.profiles pr
  where pr.role = 'admin' and pr.is_active;
$$;

-- To the store's login, if it has one.
create or replace function private.notify_partner(
  p_partner_id uuid, p_type public.notification_type, p_title text, p_body text, p_link text, p_data jsonb
)
returns void
language sql
security definer
set search_path = ''
as $$
  select private.notify(pa.profile_id, p_type, p_title, p_body, p_link, p_data)
  from public.partners pa
  where pa.id = p_partner_id and pa.profile_id is not null;
$$;

revoke all on function
  private.format_peso(bigint),
  private.notify(uuid, public.notification_type, text, text, text, jsonb),
  private.notify_admins(public.notification_type, text, text, text, jsonb),
  private.notify_partner(uuid, public.notification_type, text, text, text, jsonb)
from public;

---------------------------------------------------------------------------------------------------
-- Orders: new order (admins), confirmed / out for delivery (store)
---------------------------------------------------------------------------------------------------
create or replace function private.on_order_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  o public.orders;
  v_store text;
begin
  -- Deferred: read the row as it is at commit (total filled in, latest status).
  select * into o from public.orders where id = new.id;
  if o.id is null then return null; end if;
  select store_name into v_store from public.partners where id = o.partner_id;

  if tg_op = 'INSERT' then
    if o.source = 'partner_app' then
      perform private.notify_admins('order_placed', 'New order ' || o.order_no,
        v_store || ' ordered ' || private.format_peso(o.total_centavos) || '. Please confirm it.',
        '/admin/orders/' || o.id, jsonb_build_object('order_id', o.id));
    end if;
  elsif new.status is distinct from old.status then
    if new.status = 'confirmed' then
      perform private.notify_partner(o.partner_id, 'order_confirmed', 'Order confirmed',
        'Your order ' || o.order_no || ' (' || private.format_peso(o.total_centavos) || ') is confirmed. We are preparing it.',
        '/partner/orders/' || o.id, jsonb_build_object('order_id', o.id));
    elsif new.status = 'out_for_delivery' then
      perform private.notify_partner(o.partner_id, 'order_out_for_delivery', 'Order on the way',
        'Your order ' || o.order_no || ' is out for delivery. Please prepare '
          || private.format_peso(o.total_centavos) || ' or pay with GCash.',
        '/partner/orders/' || o.id, jsonb_build_object('order_id', o.id));
    end if;
  end if;
  return null;
end;
$$;

create constraint trigger orders_notify_insert after insert on public.orders
  deferrable initially deferred for each row execute function private.on_order_notify();
create constraint trigger orders_notify_status after update of status on public.orders
  deferrable initially deferred for each row execute function private.on_order_notify();

---------------------------------------------------------------------------------------------------
-- Payments: payment received (store) when it counts; GCash to check (admins)
---------------------------------------------------------------------------------------------------
create or replace function private.on_payment_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.payments;
  v_store text;
  v_balance bigint;
begin
  select * into p from public.payments where id = new.id;
  if p.id is null then return null; end if;

  if p.status = 'verified' and (tg_op = 'INSERT' or old.status is distinct from 'verified') then
    select coalesce(sum(amount_centavos), 0) into v_balance from public.ledger_entries where partner_id = p.partner_id;
    perform private.notify_partner(p.partner_id, 'payment_received', 'Payment received',
      'Thank you! We received ' || private.format_peso(p.amount_centavos)
        || case p.method when 'gcash' then ' by GCash' else ' cash' end
        || '. Receipt ' || p.receipt_no || '. '
        || case when v_balance > 0 then 'Balance now: ' || private.format_peso(v_balance) || '.'
                when v_balance < 0 then 'Advance: ' || private.format_peso(-v_balance) || '.'
                else 'You owe nothing now.' end,
      '/partner/payments/' || p.id, jsonb_build_object('payment_id', p.id));
  end if;

  if tg_op = 'INSERT' and p.status = 'pending_verification' then
    select store_name into v_store from public.partners where id = p.partner_id;
    perform private.notify_admins('gcash_proof_uploaded', 'GCash to check',
      v_store || ' sent ' || private.format_peso(p.amount_centavos) || ' by GCash (ref ' || p.gcash_ref_no || ').',
      '/admin/payments/' || p.id, jsonb_build_object('payment_id', p.id));
  end if;
  return null;
end;
$$;

create constraint trigger payments_notify_insert after insert on public.payments
  deferrable initially deferred for each row execute function private.on_payment_notify();
create constraint trigger payments_notify_status after update of status on public.payments
  deferrable initially deferred for each row execute function private.on_payment_notify();

---------------------------------------------------------------------------------------------------
-- Low stock: when a movement takes an active product down to its threshold or below.
---------------------------------------------------------------------------------------------------
create or replace function private.on_stock_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  pr public.products;
begin
  select * into pr from public.products where id = new.product_id;
  if pr.is_active and new.qty_change < 0
     and new.balance_after <= pr.low_stock_threshold
     and new.balance_after - new.qty_change > pr.low_stock_threshold then
    perform private.notify_admins('low_stock', 'Low stock: ' || pr.name,
      'Only ' || new.balance_after || ' ' || pr.unit || ' left (alert at ' || pr.low_stock_threshold || ').',
      '/admin/inventory/' || pr.id, jsonb_build_object('product_id', pr.id));
  end if;
  return null;
end;
$$;

create trigger inventory_movements_notify after insert on public.inventory_movements
  for each row execute function private.on_stock_notify();

---------------------------------------------------------------------------------------------------
-- Remittance shortage (admins).
---------------------------------------------------------------------------------------------------
create or replace function private.on_remittance_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_staff text;
begin
  if new.difference_centavos < 0 then
    select full_name into v_staff from public.profiles where id = new.staff_id;
    perform private.notify_admins('remittance_shortage', 'Cash short: ' || private.format_peso(-new.difference_centavos),
      v_staff || ' handed over ' || private.format_peso(new.remitted_cash_centavos) || ' but '
        || private.format_peso(new.expected_cash_centavos) || ' was expected.',
      '/admin/remittances', jsonb_build_object('remittance_id', new.id, 'staff_id', new.staff_id));
  end if;
  return null;
end;
$$;

create trigger remittances_notify after insert on public.remittances
  for each row execute function private.on_remittance_notify();

revoke all on function
  private.on_order_notify(), private.on_payment_notify(), private.on_stock_notify(), private.on_remittance_notify()
from public;

---------------------------------------------------------------------------------------------------
-- send_balance_reminders: pg_cron 6:00 PM Manila. Stores that still owe (minus GCash waiting) and
-- whose collection is tomorrow (schedule or promised date) get one reminder for that date.
---------------------------------------------------------------------------------------------------
create or replace function public.send_balance_reminders(p_date date default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tomorrow date := coalesce(p_date, public.today_ph()) + 1;
  v_count integer := 0;
  r record;
begin
  if auth.uid() is not null then
    perform private.require_role('admin');
  end if;

  for r in
    select p.id, p.profile_id, d.due
    from public.partners p
    join public.profiles pr on pr.id = p.profile_id and pr.is_active
    cross join lateral (select private.amount_to_collect(p.id) as due) d
    where d.due > 0
      and (private.is_collection_due(p, v_tomorrow)
           or exists (select 1 from public.collection_tasks t where t.partner_id = p.id and t.promised_date = v_tomorrow))
      and not exists (select 1 from public.notifications n
                       where n.recipient_id = p.profile_id and n.type = 'balance_reminder'
                         and n.data ->> 'collection_date' = v_tomorrow::text)
  loop
    perform private.notify(r.profile_id, 'balance_reminder', 'Collection tomorrow',
      'Our collector will visit tomorrow, ' || to_char(v_tomorrow, 'Dy Mon FMDD') || '. Please prepare '
        || private.format_peso(r.due) || ', or pay with GCash in the app.',
      '/partner/pay', jsonb_build_object('collection_date', v_tomorrow, 'amount_centavos', r.due));
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;
grant execute on function public.send_balance_reminders(date) to authenticated;

---------------------------------------------------------------------------------------------------
-- Dispatcher API (service role only, called by the app's server).
--   claim_outgoing_notifications: takes store notifications not yet sent (newest day only; older
--   ones are just marked so a long outage does not flood phones), marks them sent, and returns
--   what to send: push subscriptions + the store's mobile if SMS is on.
---------------------------------------------------------------------------------------------------
create or replace function public.claim_outgoing_notifications(p_limit integer default 50)
returns table (
  id             uuid,
  recipient_id   uuid,
  type           public.notification_type,
  title          text,
  body           text,
  link           text,
  sms_to         text,
  subscriptions  jsonb
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  update public.notifications set sent_at = now()
   where sent_at is null and created_at < now() - interval '24 hours';

  return query
  with claimed as (
    update public.notifications n set sent_at = now()
     where n.id in (select n2.id from public.notifications n2
                     where n2.sent_at is null
                     order by n2.created_at
                     limit greatest(1, least(coalesce(p_limit, 50), 200))
                     for update skip locked)
    returning n.*
  )
  select c.id, c.recipient_id, c.type, c.title, c.body, c.link,
         case when (select a.sms_enabled from public.app_settings a) then pr.mobile end,
         coalesce((select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
                     from public.push_subscriptions s where s.profile_id = c.recipient_id), '[]'::jsonb)
  from claimed c
  join public.profiles pr on pr.id = c.recipient_id
  order by c.created_at;
end;
$$;

create or replace function public.remove_push_subscription(p_endpoint text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.push_subscriptions where endpoint = p_endpoint;
$$;

create or replace function public.log_sms(p_to text, p_body text, p_provider text, p_ok boolean, p_error text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.sms_messages (to_mobile, body, provider, status, error, sent_at)
  values (p_to, p_body, p_provider, case when p_ok then 'sent'::public.sms_status else 'failed'::public.sms_status end,
          left(p_error, 500), case when p_ok then now() end);
$$;

revoke all on function
  public.claim_outgoing_notifications(integer), public.remove_push_subscription(text),
  public.log_sms(text, text, text, boolean, text)
from public, anon, authenticated;
grant execute on function
  public.claim_outgoing_notifications(integer), public.remove_push_subscription(text),
  public.log_sms(text, text, text, boolean, text)
to service_role;

---------------------------------------------------------------------------------------------------
-- Push subscriptions: one row per phone (endpoint). Saving again from the same phone moves it to
-- whoever is logged in now (shared phones).
---------------------------------------------------------------------------------------------------
create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_user_agent text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_role('admin', 'staff', 'partner');
  if p_endpoint is null or p_endpoint !~ '^https://' or length(p_endpoint) > 1000
     or coalesce(p_p256dh, '') = '' or coalesce(p_auth, '') = '' then
    raise exception 'This phone gave an invalid notification address' using errcode = '22023';
  end if;
  insert into public.push_subscriptions (profile_id, endpoint, p256dh, auth, user_agent)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth, left(p_user_agent, 300))
  on conflict (endpoint) do update
    set profile_id = excluded.profile_id, p256dh = excluded.p256dh, auth = excluded.auth,
        user_agent = excluded.user_agent, created_at = now();
end;
$$;
grant execute on function public.save_push_subscription(text, text, text, text) to authenticated;

---------------------------------------------------------------------------------------------------
-- Schedule (18:00 PHT = 10:00 UTC)
---------------------------------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('lofrost-balance-reminders', '0 10 * * *', 'select public.send_balance_reminders()');
  else
    raise notice 'pg_cron not available: balance reminder job not scheduled';
  end if;
end;
$$;
