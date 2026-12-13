-- Phase 8: admin dashboard + reports. All read-only and admin only (cost and profit are
-- admin-only data). Money stays in integer centavos; the app formats it.
--   dashboard_today               — today's numbers for the admin home screen
--   report_receivables_aging      — unpaid balance per store split by age (Q14: days since
--                                   delivery, payments applied to the oldest delivery first)
--   report_sales                  — sales, cost and gross profit by store / product / day / week / month
--   report_consumption_trend      — premix packs per week per active store (spot stores slowing down)
--   report_inactive_partners      — active stores with no order in X days (app_settings)
--   report_collection_efficiency  — collection results per collector for a date range

---------------------------------------------------------------------------------------------------
-- Active stores with no order (not counting cancelled ones) in p_days days. A store that never
-- ordered counts from the day it was added. Default days come from app_settings.
---------------------------------------------------------------------------------------------------
create or replace function private.inactive_partners(p_days integer)
returns table (
  partner_id          uuid,
  store_name          text,
  owner_name          text,
  barangay            text,
  mobile              text,
  last_order_date     date,
  days_without_order  integer
)
language sql
stable
set search_path = ''
as $$
  with s as (
    select coalesce(p_days, (select a.inactive_partner_days from public.app_settings a), 14) as days
  )
  select p.id, p.store_name, p.owner_name, p.barangay, p.mobile, lo.last_day,
         (public.today_ph() - coalesce(lo.last_day, (p.created_at at time zone 'Asia/Manila')::date))::integer
  from public.partners p
  cross join s
  left join lateral (
    select max((o.created_at at time zone 'Asia/Manila')::date) as last_day
    from public.orders o
    where o.partner_id = p.id and o.status <> 'cancelled'
  ) lo on true
  where p.status = 'active'
    and public.today_ph() - coalesce(lo.last_day, (p.created_at at time zone 'Asia/Manila')::date) >= s.days;
$$;
revoke all on function private.inactive_partners(integer) from public;

---------------------------------------------------------------------------------------------------
-- dashboard_today
--   "Cash to hand over" = cash staff took (deliveries + collections) not yet remitted.
---------------------------------------------------------------------------------------------------
create or replace function public.dashboard_today()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := public.today_ph();
begin
  perform private.require_role('admin');
  return jsonb_build_object(
    'date', v_today,
    'orders_to_confirm', (select count(*) from public.orders where status = 'pending'),
    'orders_placed_today', (select count(*) from public.orders
                             where status <> 'cancelled' and (created_at at time zone 'Asia/Manila')::date = v_today),
    'deliveries_due', (select count(*) from public.orders
                        where status in ('confirmed', 'packed', 'out_for_delivery') and delivery_date <= v_today),
    'deliveries_late', (select count(*) from public.orders
                         where status in ('confirmed', 'packed', 'out_for_delivery') and delivery_date < v_today),
    'deliveries_done_today', (select count(*) from public.orders
                               where status = 'delivered' and (delivered_at at time zone 'Asia/Manila')::date = v_today),
    'collections_due', (select count(*) from public.collection_tasks where task_date = v_today),
    'collections_left', (select count(*) from public.collection_tasks where task_date = v_today and status = 'pending'),
    'collections_left_centavos', (select coalesce(sum(due_amount_centavos), 0) from public.collection_tasks
                                   where task_date = v_today and status = 'pending'),
    'collected_today_centavos', (select coalesce(sum(py.amount_centavos), 0)
                                   from public.payments py
                                   join public.collection_tasks t on t.id = py.collection_task_id
                                  where t.task_date = v_today and py.status <> 'rejected'),
    'cash_with_staff_centavos', (select coalesce(sum(amount_centavos), 0) from public.payments
                                  where method = 'cash' and remittance_id is null and collected_by is not null),
    'staff_with_cash', (select count(distinct collected_by) from public.payments
                         where method = 'cash' and remittance_id is null and collected_by is not null),
    'gcash_pending', (select count(*) from public.payments where status = 'pending_verification'),
    'gcash_pending_centavos', (select coalesce(sum(amount_centavos), 0) from public.payments
                                where status = 'pending_verification'),
    'inactive_partners', (select count(*) from private.inactive_partners(null)),
    'inactive_partner_days', (select inactive_partner_days from public.app_settings));
end;
$$;

---------------------------------------------------------------------------------------------------
-- report_receivables_aging (Q14)
--   A corrected entry and its correction cancel out, so both are left out. The remaining payments
--   pay the oldest deliveries first; what is left of each delivery is aged by its delivery date:
--   current (delivered today), 1–7, 8–14, 15–30, over 30 days. Only stores that owe are listed;
--   the buckets add up to the balance.
---------------------------------------------------------------------------------------------------
create or replace function public.report_receivables_aging()
returns table (
  partner_id              uuid,
  store_name              text,
  barangay                text,
  partner_status          public.partner_status,
  collector_name          text,
  balance_centavos        bigint,
  current_centavos        bigint,
  days_1_7_centavos       bigint,
  days_8_14_centavos      bigint,
  days_15_30_centavos     bigint,
  days_over_30_centavos   bigint,
  oldest_unpaid_date      date,
  pending_gcash_centavos  bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_today date := public.today_ph();
begin
  perform private.require_role('admin');
  return query
  with live as (
    select l.id, l.partner_id, l.entry_date, l.amount_centavos
    from public.ledger_entries l
    where l.reverses_entry_id is null
      and not exists (select 1 from public.ledger_entries r where r.reverses_entry_id = l.id)
  ),
  paid as (
    select lv.partner_id, -sum(lv.amount_centavos) as total
    from live lv where lv.amount_centavos < 0
    group by lv.partner_id
  ),
  charges as (
    select lv.partner_id, lv.entry_date, lv.amount_centavos,
           sum(lv.amount_centavos) over (partition by lv.partner_id order by lv.entry_date, lv.id) as running
    from live lv where lv.amount_centavos > 0
  ),
  unpaid as (
    select c.partner_id, v_today - c.entry_date as age, c.entry_date,
           greatest(0, least(c.amount_centavos, c.running - coalesce(pd.total, 0))) as left_centavos
    from charges c
    left join paid pd on pd.partner_id = c.partner_id
  ),
  buckets as (
    select u.partner_id,
           coalesce(sum(u.left_centavos) filter (where u.age <= 0), 0)::bigint as b0,
           coalesce(sum(u.left_centavos) filter (where u.age between 1 and 7), 0)::bigint as b1,
           coalesce(sum(u.left_centavos) filter (where u.age between 8 and 14), 0)::bigint as b2,
           coalesce(sum(u.left_centavos) filter (where u.age between 15 and 30), 0)::bigint as b3,
           coalesce(sum(u.left_centavos) filter (where u.age > 30), 0)::bigint as b4,
           min(u.entry_date) filter (where u.left_centavos > 0) as oldest
    from unpaid u
    group by u.partner_id
  ),
  balances as (
    select l.partner_id, sum(l.amount_centavos)::bigint as balance
    from public.ledger_entries l
    group by l.partner_id
  )
  select p.id, p.store_name, p.barangay, p.status, pr.full_name,
         bal.balance, b.b0, b.b1, b.b2, b.b3, b.b4, b.oldest,
         coalesce((select sum(py.amount_centavos) from public.payments py
                    where py.partner_id = p.id and py.status = 'pending_verification'), 0)::bigint
  from balances bal
  join public.partners p on p.id = bal.partner_id
  join buckets b on b.partner_id = bal.partner_id
  left join public.profiles pr on pr.id = p.assigned_collector_id
  where bal.balance > 0
  order by b.oldest, p.store_name;
end;
$$;

---------------------------------------------------------------------------------------------------
-- report_sales(from, to, group_by)
--   A sale = a delivered order, dated the day it was delivered (its ledger charge). Orders whose
--   charge was corrected away are left out. Cost = the cost price saved when the order went out
--   (order_item_costs). group_by: partner | product | day | week (Mon–Sun) | month.
--   qty is only given per product (adding up different products' quantities means nothing).
---------------------------------------------------------------------------------------------------
create or replace function public.report_sales(p_from date, p_to date, p_group_by text)
returns table (
  group_key              text,
  label                  text,
  detail                 text,
  order_count            integer,
  qty                    bigint,
  sales_centavos         bigint,
  cost_centavos          bigint,
  gross_profit_centavos  bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  perform private.require_role('admin');
  if p_from is null or p_to is null or p_from > p_to then
    raise exception 'Choose a start date on or before the end date' using errcode = '22023';
  end if;
  if p_group_by is null or p_group_by not in ('partner', 'product', 'day', 'week', 'month') then
    raise exception 'Choose how to group the report' using errcode = '22023';
  end if;

  return query
  with sold as (
    select l.entry_date as sale_date, o.id as order_id, o.partner_id, i.product_id, i.qty,
           i.line_total_centavos,
           i.qty::bigint * coalesce(c.unit_cost_centavos, 0) as line_cost
    from public.ledger_entries l
    join public.orders o on o.id = l.order_id
    join public.order_items i on i.order_id = o.id
    left join public.order_item_costs c on c.order_item_id = i.id
    where l.entry_type = 'order_charge'
      and l.entry_date between p_from and p_to
      and not exists (select 1 from public.ledger_entries r where r.reverses_entry_id = l.id)
  ),
  keyed as (
    select s.*,
           case p_group_by
             when 'partner' then s.partner_id::text
             when 'product' then s.product_id::text
             when 'day' then s.sale_date::text
             when 'week' then (s.sale_date - (extract(isodow from s.sale_date)::integer - 1))::text
             else to_char(s.sale_date, 'YYYY-MM')
           end as k
    from sold s
  )
  select k.k,
         case p_group_by
           when 'partner' then max(pa.store_name)
           when 'product' then max(pr.name)
           else k.k
         end,
         case p_group_by
           when 'partner' then max(pa.barangay)
           when 'product' then max(pr.unit)
         end,
         count(distinct k.order_id)::integer,
         case when p_group_by = 'product' then sum(k.qty)::bigint end,
         sum(k.line_total_centavos)::bigint,
         sum(k.line_cost)::bigint,
         (sum(k.line_total_centavos) - sum(k.line_cost))::bigint
  from keyed k
  left join public.partners pa on pa.id = k.partner_id
  left join public.products pr on pr.id = k.product_id
  group by k.k
  order by case when p_group_by in ('day', 'week', 'month') then k.k end,
           sum(k.line_total_centavos) desc,
           2;
end;
$$;

---------------------------------------------------------------------------------------------------
-- report_consumption_trend(weeks)
--   Premix packs delivered to each active store per week (Mon–Sun), for the last p_weeks full
--   weeks, plus this week so far. recent = later half of those weeks, previous = earlier half;
--   change_pct compares them (null when the earlier half had none).
---------------------------------------------------------------------------------------------------
create or replace function public.report_consumption_trend(p_weeks integer default 8)
returns table (
  partner_id       uuid,
  store_name       text,
  barangay         text,
  week_starts      date[],
  weekly_packs     integer[],
  this_week_packs  integer,
  recent_packs     integer,
  previous_packs   integer,
  change_pct       integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_today date := public.today_ph();
  v_this_week date;
  v_first date;
  v_split date;
begin
  perform private.require_role('admin');
  if p_weeks is null or p_weeks < 2 or p_weeks > 26 or p_weeks % 2 <> 0 then
    raise exception 'Choose an even number of weeks from 2 to 26' using errcode = '22023';
  end if;
  v_this_week := v_today - (extract(isodow from v_today)::integer - 1);
  v_first := v_this_week - 7 * p_weeks;
  v_split := v_this_week - 7 * (p_weeks / 2);

  return query
  with packs as (
    select o.partner_id, (o.delivered_at at time zone 'Asia/Manila')::date as day, i.qty
    from public.orders o
    join public.order_items i on i.order_id = o.id
    join public.products pr on pr.id = i.product_id
    where o.status = 'delivered' and pr.category = 'premix'
      and (o.delivered_at at time zone 'Asia/Manila')::date >= v_first
  ),
  grid as (
    select p.id as pid, w.ws,
           coalesce((select sum(k.qty) from packs k
                      where k.partner_id = p.id and k.day >= w.ws and k.day < w.ws + 7), 0)::integer as n
    from public.partners p
    cross join (select v_first + 7 * g as ws from generate_series(0, p_weeks - 1) g) w
    where p.status = 'active'
  ),
  per_store as (
    select g.pid,
           array_agg(g.ws order by g.ws) as starts,
           array_agg(g.n order by g.ws) as counts,
           coalesce(sum(g.n) filter (where g.ws >= v_split), 0)::integer as recent,
           coalesce(sum(g.n) filter (where g.ws < v_split), 0)::integer as previous
    from grid g
    group by g.pid
  )
  select p.id, p.store_name, p.barangay, s.starts, s.counts,
         coalesce((select sum(k.qty) from packs k where k.partner_id = p.id and k.day >= v_this_week), 0)::integer,
         s.recent, s.previous,
         case when s.previous > 0 then round(100.0 * (s.recent - s.previous) / s.previous)::integer end
  from per_store s
  join public.partners p on p.id = s.pid
  order by case when s.previous > 0 then (s.recent - s.previous)::numeric / s.previous end nulls last,
           p.store_name;
end;
$$;

---------------------------------------------------------------------------------------------------
-- report_inactive_partners(days): null = the number of days in app_settings.
---------------------------------------------------------------------------------------------------
create or replace function public.report_inactive_partners(p_days integer default null)
returns table (
  partner_id          uuid,
  store_name          text,
  owner_name          text,
  barangay            text,
  mobile              text,
  last_order_date     date,
  days_without_order  integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  perform private.require_role('admin');
  if p_days is not null and (p_days < 1 or p_days > 365) then
    raise exception 'Choose from 1 to 365 days' using errcode = '22023';
  end if;
  return query
  select * from private.inactive_partners(p_days) i
  order by i.days_without_order desc, i.store_name;
end;
$$;

---------------------------------------------------------------------------------------------------
-- report_collection_efficiency(from, to): per collector (null = no collector yet).
--   paid_elsewhere = tasks closed as "already paid" (no payment taken); their amount is not
--   counted as due, so the collector is not marked down for it.
--   collected_centavos = cash + GCash taken at those tasks (rejected GCash not counted).
---------------------------------------------------------------------------------------------------
create or replace function public.report_collection_efficiency(p_from date, p_to date)
returns table (
  collector_id        uuid,
  collector_name      text,
  tasks               integer,
  visited             integer,
  collected           integer,
  partial             integer,
  not_collected       integer,
  not_visited         integer,
  paid_elsewhere      integer,
  store_closed        integer,
  no_cash             integer,
  promised_date       integer,
  due_centavos        bigint,
  collected_centavos  bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  perform private.require_role('admin');
  if p_from is null or p_to is null or p_from > p_to then
    raise exception 'Choose a start date on or before the end date' using errcode = '22023';
  end if;

  return query
  with t as (
    select ct.id, ct.collector_id, ct.status, ct.not_collected_reason, ct.due_amount_centavos,
           exists (select 1 from public.payments py where py.collection_task_id = ct.id) as has_payment,
           coalesce((select sum(py.amount_centavos) from public.payments py
                      where py.collection_task_id = ct.id and py.status <> 'rejected'), 0) as got
    from public.collection_tasks ct
    where ct.task_date between p_from and p_to
  )
  select t.collector_id, max(pr.full_name),
         count(*)::integer,
         count(*) filter (where t.status <> 'pending')::integer,
         count(*) filter (where t.status = 'collected' and t.has_payment)::integer,
         count(*) filter (where t.status = 'partial')::integer,
         count(*) filter (where t.status = 'not_collected')::integer,
         count(*) filter (where t.status = 'pending')::integer,
         count(*) filter (where t.status = 'collected' and not t.has_payment)::integer,
         count(*) filter (where t.not_collected_reason = 'store_closed')::integer,
         count(*) filter (where t.not_collected_reason = 'no_cash')::integer,
         count(*) filter (where t.not_collected_reason = 'promised_date')::integer,
         coalesce(sum(t.due_amount_centavos) filter (where not (t.status = 'collected' and not t.has_payment)), 0)::bigint,
         coalesce(sum(t.got), 0)::bigint
  from t
  left join public.profiles pr on pr.id = t.collector_id
  group by t.collector_id
  order by max(pr.full_name) nulls last;
end;
$$;

grant execute on function
  public.dashboard_today(),
  public.report_receivables_aging(),
  public.report_sales(date, date, text),
  public.report_consumption_trend(integer),
  public.report_inactive_partners(integer),
  public.report_collection_efficiency(date, date)
to authenticated;
