-- LOFROST — all tables, constraints and indexes (see docs/SCHEMA.md).

---------------------------------------------------------------------------------------------------
-- Users & auth
---------------------------------------------------------------------------------------------------
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  role        public.user_role not null,
  full_name   text not null check (length(trim(full_name)) > 0),
  mobile      text not null unique check (mobile ~ '^\+639[0-9]{9}$'),
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
comment on table public.profiles is 'One row per login (admin, staff, partner). Login = mobile + PIN.';

create table public.auth_login_attempts (
  mobile          text primary key,
  failed_count    integer not null default 0 check (failed_count >= 0),
  locked_until    timestamptz,
  last_failed_at  timestamptz
);
comment on table public.auth_login_attempts is 'Per-mobile PIN lockout. Server-only (service role).';

---------------------------------------------------------------------------------------------------
-- Partners & routes
---------------------------------------------------------------------------------------------------
create table public.routes (
  id           uuid primary key default gen_random_uuid(),
  name         text not null unique check (length(trim(name)) > 0),
  description  text,
  is_active    boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table public.partners (
  id                        uuid primary key default gen_random_uuid(),
  profile_id                uuid unique references public.profiles (id) on delete set null,
  store_name                text not null check (length(trim(store_name)) > 0),
  owner_name                text not null check (length(trim(owner_name)) > 0),
  mobile                    text check (mobile ~ '^\+639[0-9]{9}$'),
  address                   text,
  barangay                  text,
  latitude                  numeric(9, 6) check (latitude between -90 and 90),
  longitude                 numeric(9, 6) check (longitude between -180 and 180),
  store_photo_path          text,
  status                    public.partner_status not null default 'active',
  payment_preference        public.payment_preference not null default 'cash_on_delivery',
  credit_limit_centavos     bigint check (credit_limit_centavos >= 0), -- future use, NOT enforced in v1
  collection_frequency      public.collection_frequency not null default 'weekly',
  collection_interval_days  integer,
  collection_weekday        smallint check (collection_weekday between 1 and 7), -- ISO: 1 = Mon
  collection_anchor_date    date not null default public.today_ph(),
  assigned_collector_id     uuid references public.profiles (id) on delete set null,
  route_id                  uuid references public.routes (id) on delete set null,
  notes                     text,
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now(),
  constraint partners_custom_interval_chk check (
    (collection_frequency = 'custom_interval' and collection_interval_days is not null
       and collection_interval_days >= 1)
    or (collection_frequency <> 'custom_interval' and collection_interval_days is null)
  ),
  constraint partners_weekly_weekday_chk check (
    (collection_frequency = 'weekly') = (collection_weekday is not null)
  ),
  constraint partners_gps_pair_chk check ((latitude is null) = (longitude is null))
);
create index partners_assigned_collector_idx on public.partners (assigned_collector_id);
create index partners_route_idx on public.partners (route_id);
create index partners_status_idx on public.partners (status);

---------------------------------------------------------------------------------------------------
-- Machines
---------------------------------------------------------------------------------------------------
create table public.machines (
  id                      uuid primary key default gen_random_uuid(),
  code                    text not null unique check (length(trim(code)) > 0),
  serial_no               text,
  model                   text not null default '',
  purchase_cost_centavos  bigint not null default 0 check (purchase_cost_centavos >= 0),
  status                  public.machine_status not null default 'in_warehouse',
  notes                   text,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);

create table public.machine_assignments (
  id          uuid primary key default gen_random_uuid(),
  machine_id  uuid not null references public.machines (id),
  partner_id  uuid not null references public.partners (id),
  start_date  date not null,
  end_date    date,
  notes       text,
  created_by  uuid references public.profiles (id),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint machine_assignments_dates_chk check (end_date is null or end_date >= start_date)
);
-- At most one open assignment per machine.
create unique index machine_assignments_one_open_idx
  on public.machine_assignments (machine_id) where end_date is null;
create index machine_assignments_partner_idx on public.machine_assignments (partner_id);

create table public.machine_maintenance_logs (
  id             uuid primary key default gen_random_uuid(),
  machine_id     uuid not null references public.machines (id),
  log_date       date not null default public.today_ph(),
  issue          text not null,
  action_taken   text not null default '',
  cost_centavos  bigint not null default 0 check (cost_centavos >= 0),
  photo_paths    text[] not null default '{}',
  created_by     uuid references public.profiles (id),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index machine_maintenance_logs_machine_idx on public.machine_maintenance_logs (machine_id, log_date desc);

---------------------------------------------------------------------------------------------------
-- Products & pricing
---------------------------------------------------------------------------------------------------
create table public.products (
  id                      uuid primary key default gen_random_uuid(),
  name                    text not null check (length(trim(name)) > 0),
  category                public.product_category not null,
  unit                    text not null check (length(trim(unit)) > 0),
  selling_price_centavos  bigint not null check (selling_price_centavos >= 0),
  photo_path              text,
  is_active               boolean not null default true,
  low_stock_threshold     integer not null default 0 check (low_stock_threshold >= 0),
  tracks_batches          boolean not null default false,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);
create index products_category_idx on public.products (category, name);

-- Admin-only: cost price kept out of `products` so partners/staff can never read it.
create table public.product_costs (
  product_id           uuid primary key references public.products (id) on delete cascade,
  cost_price_centavos  bigint not null check (cost_price_centavos >= 0),
  updated_at           timestamptz not null default now()
);

create table public.partner_prices (
  partner_id      uuid not null references public.partners (id) on delete cascade,
  product_id      uuid not null references public.products (id) on delete cascade,
  price_centavos  bigint not null check (price_centavos >= 0),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  primary key (partner_id, product_id)
);
create index partner_prices_product_idx on public.partner_prices (product_id);

---------------------------------------------------------------------------------------------------
-- Orders & delivery (before inventory, which references orders)
---------------------------------------------------------------------------------------------------
create sequence public.order_no_seq;

create table public.orders (
  id                      uuid primary key default gen_random_uuid(),
  order_no                text not null unique
                            default ('LF-' || lpad(nextval('public.order_no_seq')::text, 6, '0')),
  partner_id              uuid not null references public.partners (id),
  status                  public.order_status not null default 'pending',
  source                  public.order_source not null,
  placed_by               uuid not null references public.profiles (id),
  total_centavos          bigint not null default 0 check (total_centavos >= 0),
  notes                   text,
  rider_id                uuid references public.profiles (id),
  delivery_date           date,
  confirmed_at            timestamptz,
  confirmed_by            uuid references public.profiles (id),
  packed_at               timestamptz,
  packed_by               uuid references public.profiles (id),
  out_for_delivery_at     timestamptz,
  out_for_delivery_by     uuid references public.profiles (id),
  delivered_at            timestamptz,
  cancelled_at            timestamptz,
  cancelled_by            uuid references public.profiles (id),
  cancel_reason           text,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  constraint orders_cancel_chk check (
    (status = 'cancelled') = (cancelled_at is not null)
  ),
  constraint orders_delivered_chk check (
    (status = 'delivered') = (delivered_at is not null)
  )
);
create index orders_partner_idx on public.orders (partner_id, created_at desc);
create index orders_rider_date_idx on public.orders (rider_id, delivery_date);
create index orders_status_idx on public.orders (status);

create table public.order_items (
  id                    uuid primary key default gen_random_uuid(),
  order_id              uuid not null references public.orders (id) on delete cascade,
  product_id            uuid not null references public.products (id),
  product_name          text not null,
  unit                  text not null,
  qty                   integer not null check (qty > 0),
  unit_price_centavos   bigint not null check (unit_price_centavos >= 0),
  line_total_centavos   bigint generated always as (qty::bigint * unit_price_centavos) stored,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  unique (order_id, product_id)
);
create index order_items_product_idx on public.order_items (product_id);

-- Admin-only: cost snapshot taken when the order goes Out for delivery (gross profit reports).
create table public.order_item_costs (
  order_item_id       uuid primary key references public.order_items (id) on delete cascade,
  unit_cost_centavos  bigint not null check (unit_cost_centavos >= 0),
  created_at          timestamptz not null default now()
);

create table public.deliveries (
  order_id        uuid primary key references public.orders (id),
  rider_id        uuid not null references public.profiles (id),
  receiver_name   text not null check (length(trim(receiver_name)) > 0),
  photo_path      text not null,
  latitude        numeric(9, 6) check (latitude between -90 and 90),
  longitude       numeric(9, 6) check (longitude between -180 and 180),
  gps_accuracy_m  numeric(8, 1) check (gps_accuracy_m >= 0),
  captured_at     timestamptz not null,   -- device time (offline sync)
  recorded_at     timestamptz not null default now(),
  constraint deliveries_gps_pair_chk check ((latitude is null) = (longitude is null))
);
create index deliveries_rider_idx on public.deliveries (rider_id, captured_at desc);

---------------------------------------------------------------------------------------------------
-- Inventory (warehouse)
---------------------------------------------------------------------------------------------------
create table public.stock_ins (
  id             uuid primary key default gen_random_uuid(),
  supplier_name  text not null check (length(trim(supplier_name)) > 0),
  reference_no   text,
  received_date  date not null default public.today_ph(),
  notes          text,
  created_by     uuid references public.profiles (id),
  created_at     timestamptz not null default now()
);

create table public.stock_in_items (
  id                  uuid primary key default gen_random_uuid(),
  stock_in_id         uuid not null references public.stock_ins (id),
  product_id          uuid not null references public.products (id),
  qty                 integer not null check (qty > 0),
  unit_cost_centavos  bigint not null check (unit_cost_centavos >= 0),
  batch_no            text,
  expiry_date         date,
  created_at          timestamptz not null default now()
);
create index stock_in_items_stock_in_idx on public.stock_in_items (stock_in_id);
create index stock_in_items_product_idx on public.stock_in_items (product_id);

-- Append-only stock log. Stock on hand = sum(qty_change).
create table public.inventory_movements (
  id                 bigint generated always as identity primary key,
  product_id         uuid not null references public.products (id),
  movement_type      public.inventory_movement_type not null,
  qty_change         integer not null check (qty_change <> 0),
  balance_after      integer not null,
  adjustment_reason  public.adjustment_reason,
  stock_in_item_id   uuid references public.stock_in_items (id),
  order_id           uuid references public.orders (id),
  notes              text,
  created_by         uuid references public.profiles (id),
  created_at         timestamptz not null default now(),
  constraint inventory_movements_shape_chk check (
    (movement_type = 'stock_in' and qty_change > 0 and stock_in_item_id is not null
       and order_id is null and adjustment_reason is null)
    or (movement_type = 'order_out' and qty_change < 0 and order_id is not null
       and stock_in_item_id is null and adjustment_reason is null)
    or (movement_type = 'order_return' and qty_change > 0 and order_id is not null
       and stock_in_item_id is null and adjustment_reason is null)
    or (movement_type = 'adjustment' and adjustment_reason is not null
       and stock_in_item_id is null and order_id is null)
  )
);
create index inventory_movements_product_idx on public.inventory_movements (product_id, id);
create index inventory_movements_order_idx on public.inventory_movements (order_id) where order_id is not null;

---------------------------------------------------------------------------------------------------
-- Collections & remittance (before payments, which reference them)
---------------------------------------------------------------------------------------------------
create table public.collection_tasks (
  id                    uuid primary key default gen_random_uuid(),
  partner_id            uuid not null references public.partners (id),
  collector_id          uuid references public.profiles (id),
  task_date             date not null,
  due_amount_centavos   bigint not null check (due_amount_centavos >= 0),
  status                public.collection_task_status not null default 'pending',
  not_collected_reason  public.not_collected_reason,
  promised_date         date,
  notes                 text,
  completed_at          timestamptz,
  completed_by          uuid references public.profiles (id),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  unique (partner_id, task_date),
  constraint collection_tasks_reason_chk check (
    (status = 'not_collected') = (not_collected_reason is not null)
  ),
  constraint collection_tasks_promised_chk check (
    (not_collected_reason is not distinct from 'promised_date') = (promised_date is not null)
  ),
  constraint collection_tasks_completed_chk check (
    (status = 'pending') = (completed_at is null)
  )
);
create index collection_tasks_collector_date_idx on public.collection_tasks (collector_id, task_date);
create index collection_tasks_date_idx on public.collection_tasks (task_date);

create table public.remittances (
  id                      uuid primary key default gen_random_uuid(),
  staff_id                uuid not null references public.profiles (id),
  remit_date              date not null default public.today_ph(),
  expected_cash_centavos  bigint not null check (expected_cash_centavos >= 0),
  remitted_cash_centavos  bigint not null check (remitted_cash_centavos >= 0),
  difference_centavos     bigint generated always as (remitted_cash_centavos - expected_cash_centavos) stored,
  received_by             uuid not null references public.profiles (id),
  notes                   text,
  created_at              timestamptz not null default now()
);
create index remittances_staff_idx on public.remittances (staff_id, remit_date desc);

---------------------------------------------------------------------------------------------------
-- Payments & ledger
---------------------------------------------------------------------------------------------------
create sequence public.receipt_no_seq;

create table public.payments (
  id                  uuid primary key default gen_random_uuid(),
  receipt_no          text not null unique
                        default ('RC-' || lpad(nextval('public.receipt_no_seq')::text, 6, '0')),
  partner_id          uuid not null references public.partners (id),
  amount_centavos     bigint not null check (amount_centavos > 0),
  method              public.payment_method not null,
  status              public.payment_status not null,
  gcash_ref_no        text check (gcash_ref_no ~ '^[0-9A-Z]{6,30}$'), -- normalised: no spaces, upper-case
  proof_photo_path    text,
  source              public.payment_source not null,
  order_id            uuid references public.orders (id),
  collection_task_id  uuid references public.collection_tasks (id),
  collected_by        uuid references public.profiles (id),
  recorded_by         uuid not null references public.profiles (id),
  paid_at             timestamptz not null,
  verified_by         uuid references public.profiles (id),
  verified_at         timestamptz,
  rejection_reason    text,
  remittance_id       uuid references public.remittances (id),
  notes               text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint payments_method_chk check (
    (method = 'cash' and gcash_ref_no is null and status = 'verified')
    or (method = 'gcash' and gcash_ref_no is not null and remittance_id is null)
  ),
  constraint payments_verified_chk check (
    method = 'cash' or ((status = 'verified') = (verified_at is not null))
  ),
  constraint payments_rejected_chk check (
    (status = 'rejected') = (rejection_reason is not null)
  )
);
-- A GCash reference can never be reused, except to re-submit after a rejection.
create unique index payments_gcash_ref_unique_idx
  on public.payments (gcash_ref_no) where gcash_ref_no is not null and status <> 'rejected';
create index payments_partner_idx on public.payments (partner_id, paid_at desc);
create index payments_pending_gcash_idx on public.payments (created_at) where status = 'pending_verification';
create index payments_unremitted_cash_idx on public.payments (collected_by)
  where method = 'cash' and remittance_id is null;
create index payments_order_idx on public.payments (order_id) where order_id is not null;
create index payments_task_idx on public.payments (collection_task_id) where collection_task_id is not null;

-- Append-only. Partner balance = sum(amount_centavos). + = partner owes more, - = credit.
create table public.ledger_entries (
  id                 bigint generated always as identity primary key,
  partner_id         uuid not null references public.partners (id),
  entry_type         public.ledger_entry_type not null,
  amount_centavos    bigint not null check (amount_centavos <> 0),
  entry_date         date not null,
  order_id           uuid references public.orders (id),
  payment_id         uuid references public.payments (id),
  reverses_entry_id  bigint unique references public.ledger_entries (id),
  description        text not null check (length(trim(description)) > 0),
  created_by         uuid references public.profiles (id),
  created_at         timestamptz not null default now(),
  constraint ledger_entries_shape_chk check (
    (entry_type = 'order_charge' and amount_centavos > 0 and order_id is not null
       and payment_id is null and reverses_entry_id is null)
    or (entry_type = 'payment' and amount_centavos < 0 and payment_id is not null
       and order_id is null and reverses_entry_id is null)
    or (entry_type = 'reversal' and reverses_entry_id is not null)
  )
);
create unique index ledger_one_charge_per_order_idx
  on public.ledger_entries (order_id) where entry_type = 'order_charge';
create unique index ledger_one_entry_per_payment_idx
  on public.ledger_entries (payment_id) where entry_type = 'payment';
create index ledger_partner_date_idx on public.ledger_entries (partner_id, entry_date, id);

---------------------------------------------------------------------------------------------------
-- Audit, idempotency, settings
---------------------------------------------------------------------------------------------------
create table public.audit_log (
  id           bigint generated always as identity primary key,
  occurred_at  timestamptz not null default now(),
  actor_id     uuid,          -- null = system (pg_cron, migrations)
  actor_role   text,
  table_name   text not null,
  record_id    text,
  action       text not null check (action in ('INSERT', 'UPDATE', 'DELETE')),
  old_data     jsonb,
  new_data     jsonb
);
create index audit_log_record_idx on public.audit_log (table_name, record_id, occurred_at desc);
create index audit_log_occurred_idx on public.audit_log (occurred_at desc);

create table public.idempotency_keys (
  key         uuid primary key,
  actor_id    uuid,
  action      text not null,
  result      jsonb,
  created_at  timestamptz not null default now()
);
create index idempotency_keys_created_idx on public.idempotency_keys (created_at);

create table public.app_settings (
  id                     boolean primary key default true check (id),
  inactive_partner_days  integer not null default 14 check (inactive_partner_days between 1 and 365),
  sms_enabled            boolean not null default false,
  updated_by             uuid references public.profiles (id),
  updated_at             timestamptz not null default now()
);
insert into public.app_settings (id) values (true);

---------------------------------------------------------------------------------------------------
-- Notifications
---------------------------------------------------------------------------------------------------
create table public.notifications (
  id            uuid primary key default gen_random_uuid(),
  recipient_id  uuid not null references public.profiles (id) on delete cascade,
  type          public.notification_type not null,
  title         text not null,
  body          text not null default '',
  link          text,
  data          jsonb not null default '{}'::jsonb,
  read_at       timestamptz,
  created_at    timestamptz not null default now()
);
create index notifications_recipient_idx on public.notifications (recipient_id, created_at desc);
create index notifications_unread_idx on public.notifications (recipient_id) where read_at is null;

create table public.push_subscriptions (
  id          uuid primary key default gen_random_uuid(),
  profile_id  uuid not null references public.profiles (id) on delete cascade,
  endpoint    text not null unique,
  p256dh      text not null,
  auth        text not null,
  user_agent  text,
  created_at  timestamptz not null default now()
);
create index push_subscriptions_profile_idx on public.push_subscriptions (profile_id);

create table public.sms_messages (
  id          uuid primary key default gen_random_uuid(),
  to_mobile   text not null check (to_mobile ~ '^\+639[0-9]{9}$'),
  body        text not null,
  provider    text not null,
  status      public.sms_status not null default 'queued',
  error       text,
  created_at  timestamptz not null default now(),
  sent_at     timestamptz
);

---------------------------------------------------------------------------------------------------
-- updated_at triggers
---------------------------------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'profiles', 'routes', 'partners', 'machines', 'machine_assignments', 'machine_maintenance_logs',
    'products', 'product_costs', 'partner_prices', 'orders', 'order_items', 'collection_tasks',
    'payments', 'app_settings'
  ] loop
    execute format(
      'create trigger set_updated_at before update on public.%I
         for each row execute function private.set_updated_at()', t);
  end loop;
end;
$$;

---------------------------------------------------------------------------------------------------
-- Append-only guards
---------------------------------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['ledger_entries', 'inventory_movements', 'audit_log'] loop
    execute format(
      'create trigger forbid_update_delete before update or delete on public.%I
         for each row execute function private.forbid_change()', t);
    execute format(
      'create trigger forbid_truncate before truncate on public.%I
         for each statement execute function private.forbid_change()', t);
  end loop;
end;
$$;
