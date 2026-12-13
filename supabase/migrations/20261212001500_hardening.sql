-- Phase 10 hardening.
--
-- 1. Function permissions. Postgres lets everyone (PUBLIC) run a new function unless told
--    otherwise. The Phase 1 migration tried to turn that off with
--    `alter default privileges IN SCHEMA … revoke … from public`, but Postgres ignores a
--    per-schema revoke of a global default, so every function added in Phases 2–9 was callable
--    by logged-out visitors (role anon) through the API. Most refuse at once (role check), but
--    generate_collection_tasks and send_balance_reminders treat "no login" as the scheduler.
--    Fix: take PUBLIC/anon off every LOFROST function. (The global default is left alone: it
--    also covers extensions such as pgTAP.) The pgTAP test 013_hardening fails if a future
--    migration adds a function that anon can run, so the grant line cannot be forgotten again.
--    Every function the app calls already has an explicit grant to `authenticated` (or to
--    `service_role` for the server-only ones); SECURITY DEFINER functions call private helpers
--    as their owner, so those need no grant.

revoke execute on all functions in schema public from public, anon;
revoke execute on all functions in schema private from public, anon;

-- 2. Direct table writes (admin master-data screens; RLS already limits them to admin).
--    Only the columns the screens change may be updated, so record ids, "created by" and
--    timestamps cannot be rewritten. (Every change is in audit_log either way.)
revoke update on public.partners, public.routes, public.partner_prices, public.machine_maintenance_logs
  from authenticated;
grant update (store_name, owner_name, mobile, address, barangay, latitude, longitude, store_photo_path,
              status, payment_preference, collection_frequency, collection_interval_days,
              collection_weekday, collection_anchor_date, assigned_collector_id, route_id, profile_id, notes)
  on public.partners to authenticated;
grant update (name, description, is_active) on public.routes to authenticated;
-- The special-price upsert sets the key columns again on conflict (same values).
grant update (partner_id, product_id, price_centavos) on public.partner_prices to authenticated;
grant update (log_date, issue, action_taken, cost_centavos, photo_paths) on public.machine_maintenance_logs
  to authenticated;

-- A repair log's "created by" is whoever is logged in, whatever the request says.
create or replace function private.stamp_created_by()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is not null then
    new.created_by := auth.uid();
  end if;
  return new;
end;
$$;
revoke execute on function private.stamp_created_by() from public, anon;
create trigger stamp_created_by before insert on public.machine_maintenance_logs
  for each row execute function private.stamp_created_by();

-- 3. Speed: "Premix per week" summed each store's packs once per store per week (about
--    300 stores x 8 weeks scans of the year's deliveries, ~1 s on a simulated year). Same
--    results, now totalled per store and week in one pass (~0.1 s). Grants are kept by
--    "create or replace".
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
  weekly as (                      -- full weeks only; this week is counted separately
    select k.partner_id as pid, v_first + 7 * ((k.day - v_first) / 7) as ws, sum(k.qty) as n
    from packs k
    where k.day < v_this_week
    group by 1, 2
  ),
  this_week as (
    select k.partner_id as pid, sum(k.qty) as n
    from packs k
    where k.day >= v_this_week
    group by 1
  ),
  grid as (
    select p.id as pid, w.ws, coalesce(wk.n, 0)::integer as n
    from public.partners p
    cross join (select v_first + 7 * g as ws from generate_series(0, p_weeks - 1) g) w
    left join weekly wk on wk.pid = p.id and wk.ws = w.ws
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
         coalesce(tw.n, 0)::integer,
         s.recent, s.previous,
         case when s.previous > 0 then round(100.0 * (s.recent - s.previous) / s.previous)::integer end
  from per_store s
  join public.partners p on p.id = s.pid
  left join this_week tw on tw.pid = s.pid
  order by case when s.previous > 0 then (s.recent - s.previous)::numeric / s.previous end nulls last,
           p.store_name;
end;
$$;

-- 4. Speed: the rider / collector access check (RLS on partners and everything under them) and
--    the rider's delivery list looked through a rider's whole order history and a collector's
--    whole task history, which grow every day. These small partial indexes cover only open
--    orders, pending tasks and delivered-on-a-day lookups, so the cost stays flat over the year.
create index orders_rider_open_idx on public.orders (rider_id, partner_id)
  where status in ('confirmed', 'packed', 'out_for_delivery');
create index orders_delivered_date_idx on public.orders (delivery_date) where status = 'delivered';
create index collection_tasks_collector_pending_idx on public.collection_tasks (collector_id, partner_id)
  where status = 'pending';
