# LOFROST — Database Schema (v1)

Status: **APPROVED** (owner accepted all suggested defaults, 2026-12-12) and implemented in
`supabase/migrations/2026121200*.sql`. Decisions are recorded in section 14 and in `PROGRESS.md`.

## 0. Conventions

| Rule | Detail |
|---|---|
| IDs | `uuid` PK, `default gen_random_uuid()`. Append-only logs use `bigint generated always as identity`. |
| Money | `bigint`, integer **centavos**, column suffix `_centavos`. ₱1,234.00 = `123400`. Never `numeric`/`float`. |
| Quantities | `integer`, in the product's selling unit. |
| Time | `timestamptz` everywhere (stored UTC). Business dates are `date` computed with `public.today_ph()` = `(now() at time zone 'Asia/Manila')::date`. |
| Mobile numbers | Stored E.164: `+639XXXXXXXXX` (check `^\+639\d{9}$`). UI accepts `09XXXXXXXXX`. |
| Timestamps | Every mutable table has `created_at`, `updated_at` (trigger-maintained). |
| Writes | Admin CRUD on master data (partners, machines, products, routes) may go direct through RLS. **Every money and stock change goes only through `SECURITY DEFINER` Postgres functions** (one transaction each). Clients have no INSERT/UPDATE/DELETE grant on money/stock tables. |
| Balances | **Never stored.** Partner balance = `sum(ledger_entries.amount_centavos)`. Stock on hand = `sum(inventory_movements.qty_change)`. |
| Idempotency | Every mutating RPC takes `p_idempotency_key uuid` (generated on the client per submit, reused on offline retry). See `idempotency_keys`. |
| Audit | Trigger `audit_row_change()` on every money/stock table writes to `audit_log` (who, what, when, before/after). |

---

## 1. Enums

| Enum | Values |
|---|---|
| `user_role` | `admin`, `staff`, `partner` |
| `partner_status` | `active`, `paused`, `pulled_out` |
| `payment_preference` | `cash_on_delivery`, `gcash` |
| `collection_frequency` | `daily`, `every_2_days`, `weekly`, `custom_interval` |
| `machine_status` | `in_warehouse`, `deployed`, `under_repair`, `retired` |
| `product_category` | `premix`, `cones`, `cups`, `toppings`, `other_supplies` |
| `order_status` | `pending`, `confirmed`, `packed`, `out_for_delivery`, `delivered`, `cancelled` |
| `order_source` | `partner_app`, `admin_encoded` |
| `inventory_movement_type` | `stock_in`, `order_out`, `order_return` *(Q4)*, `adjustment` |
| `adjustment_reason` | `damaged`, `expired`, `count_correction` |
| `ledger_entry_type` | `order_charge`, `payment`, `reversal` *(Q3)* |
| `payment_method` | `cash`, `gcash` |
| `payment_status` | `pending_verification`, `verified`, `rejected` |
| `payment_source` | `delivery`, `collection`, `partner_upload`, `office` (paid directly to admin) |
| `collection_task_status` | `pending`, `collected`, `partial`, `not_collected` |
| `not_collected_reason` | `store_closed`, `no_cash`, `promised_date` |
| `notification_type` | `order_placed`, `order_confirmed`, `order_out_for_delivery`, `payment_received`, `balance_reminder`, `gcash_proof_uploaded`, `low_stock`, `remittance_shortage` |

---

## 2. Users & auth

### `profiles` — one row per login (admin, staff, partner)
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | = `auth.users.id`, on delete cascade |
| role | user_role | not null |
| full_name | text | not null |
| mobile | text | not null, **unique**, E.164 — the login identifier |
| is_active | boolean | default true; inactive users are banned in Auth and rejected by every RPC |
| created_at / updated_at | timestamptz | |

**Login = mobile + 6-digit PIN.** Supabase Auth user with a hidden synthetic email
`m639XXXXXXXXX@users.lofrost.invalid` and password = `HMAC-SHA256(PIN_PEPPER, mobile:PIN)`.
The pepper is a server-only secret, so a PIN cannot be brute-forced by calling Supabase Auth
directly — every attempt must go through the app's login action, which enforces the lockout.
The user only ever sees "Mobile number" and "PIN". No SMS provider needed. Public sign-up is off.
- Admin creates accounts and resets PINs through a Next.js server route using the service-role key
  (`auth.admin.createUser` / `updateUserById`) — the key never reaches the browser.
- Partner changes PIN: must enter current PIN, then new PIN.
- Login goes through a server route that enforces a per-mobile lockout (Q2).

### `auth_login_attempts` — PIN brute-force protection (Q2)
| Column | Type | Notes |
|---|---|---|
| mobile | text PK | |
| failed_count | int | reset on success |
| locked_until | timestamptz null | |
| last_failed_at | timestamptz | |

---

## 3. Partners & routes

### `routes` — delivery area / route
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| name | text unique | e.g. "Toril", "Buhangin North" |
| description | text null | |
| is_active | boolean | default true |

### `partners`
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| profile_id | uuid null unique → profiles | the partner's login (one login per store) |
| store_name | text | not null |
| owner_name | text | not null |
| mobile | text | store contact number, E.164 |
| address | text | |
| barangay | text | used for grouping delivery lists |
| latitude / longitude | numeric(9,6) null | GPS pin |
| store_photo_path | text null | Storage path in `partner-photos` |
| status | partner_status | default `active` |
| payment_preference | payment_preference | default `cash_on_delivery` |
| credit_limit_centavos | bigint null | **future use only — not enforced anywhere** |
| collection_frequency | collection_frequency | not null |
| collection_interval_days | int null | required (≥1) only when `custom_interval` |
| collection_weekday | smallint null | ISO 1=Mon…7=Sun; required only when `weekly` |
| collection_anchor_date | date | not null; schedule counts from here |
| assigned_collector_id | uuid null → profiles (role staff) | |
| route_id | uuid null → routes | |
| notes | text null | |

Check constraints enforce the frequency/interval/weekday combinations.
**Due rule** (`is_collection_due(partner, date)`): `date >= anchor` and
- daily → every day
- every_2_days → `(date − anchor) % 2 = 0`
- weekly → `isodow(date) = collection_weekday`
- custom_interval → `(date − anchor) % collection_interval_days = 0`

---

## 4. Machines

### `machines`
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| code | text unique | LOFROST machine code |
| serial_no | text null | |
| model | text | |
| purchase_cost_centavos | bigint ≥ 0 | |
| status | machine_status | default `in_warehouse` |
| notes | text null | |

### `machine_assignments` — history (which partner, from–to)
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| machine_id | uuid → machines | |
| partner_id | uuid → partners | |
| start_date | date | |
| end_date | date null | null = currently deployed there |
| notes | text null | |
| created_by | uuid → profiles | |

Partial unique index: one open assignment per machine (`machine_id where end_date is null`).
Assign / pull-out done via `assign_machine()` / `end_machine_assignment()` which also set
`machines.status`. Admins may insert/update the descriptive machine columns directly, but **not**
`status` (column grants): status changes only through `assign_machine`, `end_machine_assignment`
and `set_machine_status` (warehouse / repair / retired, never for a deployed machine).

### `machine_maintenance_logs`
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| machine_id | uuid → machines | |
| log_date | date | |
| issue | text | |
| action_taken | text | |
| cost_centavos | bigint ≥ 0 | default 0 |
| photo_paths | text[] | Storage paths in `machine-photos` |
| created_by | uuid → profiles | |

---

## 5. Products & pricing

### `products`
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| name | text | e.g. "Vanilla Premix 1kg" |
| category | product_category | |
| unit | text | selling unit label: "pack", "box", "pc", "sleeve"… |
| selling_price_centavos | bigint ≥ 0 | default price |
| photo_path | text null | `product-photos` bucket (public) |
| is_active | boolean | inactive = hidden from partner catalog |
| low_stock_threshold | int ≥ 0 | default 0 |
| tracks_batches | boolean | true for premix → stock-in requires batch no. + expiry |

### `product_costs` — **admin-only** (kept out of `products` so partners/staff can never read cost)
| Column | Type | Notes |
|---|---|---|
| product_id | uuid PK → products | |
| cost_price_centavos | bigint ≥ 0 | current cost price |

### `partner_prices` — optional per-partner special price
| Column | Type | Notes |
|---|---|---|
| partner_id | uuid → partners | PK (partner_id, product_id) |
| product_id | uuid → products | |
| price_centavos | bigint ≥ 0 | overrides `selling_price_centavos` for this partner |

`products` and `product_costs` have no direct INSERT/UPDATE grant: `admin_save_product()` writes
both rows in one transaction (idempotent by product id), `admin_set_product_active()` hides/shows.

---

## 6. Inventory (warehouse)

### `stock_ins` — supplier delivery header
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| supplier_name | text | |
| reference_no | text null | supplier DR / invoice no. |
| received_date | date | |
| notes | text null | |
| created_by | uuid → profiles | |

### `stock_in_items`
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| stock_in_id | uuid → stock_ins | |
| product_id | uuid → products | |
| qty | int > 0 | |
| unit_cost_centavos | bigint ≥ 0 | |
| batch_no | text null | required when product `tracks_batches` |
| expiry_date | date null | required when product `tracks_batches` |

### `inventory_movements` — **append-only** log (UPDATE/DELETE revoked + blocked by trigger)
| Column | Type | Notes |
|---|---|---|
| id | bigint identity PK | |
| product_id | uuid → products | |
| movement_type | inventory_movement_type | |
| qty_change | int ≠ 0 | + in / − out; sign checked per type |
| balance_after | int | stock on hand after this movement (computed in-function under row lock) |
| adjustment_reason | adjustment_reason null | **required** when `adjustment` |
| stock_in_item_id | uuid null → stock_in_items | |
| order_id | uuid null → orders | for `order_out` / `order_return` |
| notes | text null | optional free text |
| created_by | uuid null → profiles | |
| created_at | timestamptz | |

Concurrency: every stock function locks the affected `products` rows (`SELECT … FOR UPDATE`)
before computing `balance_after`, so two simultaneous dispatches cannot oversell.

**View `v_stock_levels`**: product_id, qty_on_hand (= sum of qty_change), low_stock_threshold, is_low.

---

## 7. Orders & delivery

### `orders`
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| order_no | text unique | human number from a sequence, e.g. `LF-000123` |
| partner_id | uuid → partners | |
| status | order_status | default `pending` |
| source | order_source | partner app or admin-encoded |
| placed_by | uuid → profiles | |
| total_centavos | bigint | snapshot = sum of item line totals (set by functions only) |
| notes | text null | partner's note |
| rider_id | uuid null → profiles (staff) | |
| delivery_date | date null | set when rider assigned; drives the rider's daily list |
| confirmed_at/_by, packed_at/_by, out_for_delivery_at/_by, delivered_at | timestamptz / uuid | status timeline |
| cancelled_at / cancelled_by / cancel_reason | | |

Status changes only via functions; allowed transitions:
`pending → confirmed → packed → out_for_delivery → delivered`; `pending → cancelled` (partner or
admin); later cancellations per Q4.

### `order_items`
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| order_id | uuid → orders | |
| product_id | uuid → products | |
| product_name / unit | text | snapshot at order time |
| qty | int > 0 | |
| unit_price_centavos | bigint | snapshot: partner special price, else selling price — computed **server-side**, client prices ignored |
| line_total_centavos | bigint | generated: `qty * unit_price_centavos` |

Unique (order_id, product_id).

### `order_item_costs` — **admin-only**, cost snapshot for gross profit
| Column | Type | Notes |
|---|---|---|
| order_item_id | uuid PK → order_items | |
| unit_cost_centavos | bigint | copied from `product_costs` when order goes Out for delivery |

### `deliveries` — proof of delivery (1 per delivered order)
| Column | Type | Notes |
|---|---|---|
| order_id | uuid PK → orders | |
| rider_id | uuid → profiles | |
| receiver_name | text | not null |
| photo_path | text | `delivery-proofs` bucket, not null |
| latitude / longitude | numeric(9,6) null | GPS at capture (null if denied) |
| gps_accuracy_m | numeric null | |
| captured_at | timestamptz | device time (matters for offline sync) |
| recorded_at | timestamptz | server time it synced |

---

## 8. Ledger, payments, collections, remittance

### `ledger_entries` — **append-only**, the only source of partner balances
| Column | Type | Notes |
|---|---|---|
| id | bigint identity PK | |
| partner_id | uuid → partners | |
| entry_type | ledger_entry_type | |
| amount_centavos | bigint | **signed**: + = partner owes more (charge), − = credit (payment) |
| entry_date | date | business date (delivery date / payment date) |
| order_id | uuid null → orders | for `order_charge` |
| payment_id | uuid null → payments | for `payment` |
| reverses_entry_id | bigint null unique → ledger_entries | for `reversal` (Q3) |
| description | text | e.g. "Order LF-000123", "GCash 1234567890123" |
| created_by | uuid null → profiles | |
| created_at | timestamptz | |

Checks: `order_charge` > 0, `payment` < 0, `reversal` = −(reversed amount).
Unique: one `order_charge` per order, one `payment` entry per payment.
Posting rules:
- Order marked **Delivered** → `order_charge` for `orders.total_centavos` (same transaction).
- **Cash** payment recorded → `payment` entry immediately.
- **GCash** payment → nothing until admin **verifies**; then `payment` entry. Rejected → never posted.

**Function `get_partner_balances(partner_id?)`**: partner_id, store_name, balance_centavos (sum),
pending_gcash_centavos, last_order_at, last_payment_at. Filtered to what the caller may see
(admin all, partner own, staff only partners they serve — staff never read raw ledger rows).

### `payments`
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| receipt_no | text unique | e.g. `RC-000456`, for the digital receipt |
| partner_id | uuid → partners | |
| amount_centavos | bigint > 0 | partial payments allowed |
| method | payment_method | |
| status | payment_status | cash → always `verified`; gcash → starts `pending_verification` |
| gcash_ref_no | text null | required for gcash, null for cash; stored digits-only |
| proof_photo_path | text null | `payment-proofs` bucket; required for gcash |
| source | payment_source | |
| order_id | uuid null → orders | when paid at delivery |
| collection_task_id | uuid null → collection_tasks | when paid at collection |
| collected_by | uuid null → profiles | staff/admin who physically received cash |
| recorded_by | uuid → profiles | |
| paid_at | timestamptz | device time of payment |
| verified_by / verified_at | | |
| rejection_reason | text null | |
| remittance_id | uuid null → remittances | set when the collector's cash is remitted |
| notes | text null | |

**GCash ref uniqueness:** unique index on `gcash_ref_no` where `status <> 'rejected'`
(a rejected typo can be re-submitted correctly; a verified/pending ref can never be reused).

### `collection_tasks`
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| partner_id | uuid → partners | |
| collector_id | uuid null → profiles | copied from partner's assigned collector at generation |
| task_date | date | |
| due_amount_centavos | bigint | balance snapshot when generated (Q9) |
| status | collection_task_status | default `pending` |
| not_collected_reason | not_collected_reason null | required when `not_collected` |
| promised_date | date null | required when reason = `promised_date` |
| notes | text null | |
| completed_at / completed_by | | |

Unique (partner_id, task_date). Amount collected = sum of linked `payments` (no duplicated number).
Status `collected` vs `partial` is set by the function from collected amount vs due amount.

**Generator** `generate_collection_tasks(date)` — pg_cron `0 22 * * *` UTC = **6:00 AM PHT**
(PH has no DST). Creates a task for every partner where (schedule is due today **or** a promised
date is today) **and** outstanding balance > 0. Idempotent (safe to re-run).

### `remittances` — collector end-of-day cash turnover
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| staff_id | uuid → profiles | |
| remit_date | date | |
| expected_cash_centavos | bigint | sum of this staff's unremitted **cash** payments (delivery + collection) |
| remitted_cash_centavos | bigint ≥ 0 | what admin actually counted |
| difference_centavos | bigint | generated: remitted − expected (negative = **shortage**) |
| received_by | uuid → profiles (admin) | |
| notes | text null | |

On save, all included cash payments get `remittance_id`; a shortage creates an admin notification.
Shortages never touch the partner ledger (the partner did pay).
**View `v_staff_cash_on_hand`**: staff_id, unremitted cash total, count of payments.

---

## 9. Audit, idempotency, settings, notifications

### `audit_log` — insert-only (admin read)
| Column | Type |
|---|---|
| id | bigint identity PK |
| occurred_at | timestamptz |
| actor_id / actor_role | uuid null / text (null = system, e.g. pg_cron) |
| table_name / record_id | text / text |
| action | text (`INSERT`/`UPDATE`/`DELETE`) |
| old_data / new_data | jsonb |

Audited tables: `orders`, `order_items`, `order_item_costs`, `deliveries`, `payments`,
`ledger_entries`, `collection_tasks`, `remittances`, `stock_ins`, `stock_in_items`,
`inventory_movements`, `products`, `product_costs`, `partner_prices`, `partners`, `machines`,
`machine_assignments`, `machine_maintenance_logs`, `profiles`, `app_settings`.

### `idempotency_keys`
| Column | Type | Notes |
|---|---|---|
| key | uuid PK | client-generated per submit |
| actor_id | uuid | |
| action | text | e.g. `place_order` |
| result | jsonb | returned again on retry instead of re-executing |
| created_at | timestamptz | purged after 30 days by pg_cron |

### `app_settings` — single row
| Column | Type | Notes |
|---|---|---|
| id | boolean PK default true, check (id) | singleton |
| inactive_partner_days | int | default 14 — "no order in X days" alert |
| sms_enabled | boolean | default **false** |
| updated_by / updated_at | | |

### `notifications` (in-app)
| Column | Type |
|---|---|
| id | uuid PK |
| recipient_id | uuid → profiles |
| type | notification_type |
| title / body | text |
| link | text null (in-app route) |
| data | jsonb |
| read_at | timestamptz null |
| sent_at | timestamptz null — null = waiting for phone push / SMS (partners only; admin notices are in-app only, set at once). Phase 9 |
| created_at | timestamptz |

### `push_subscriptions` (web push)
id, profile_id → profiles, endpoint (unique), p256dh, auth, user_agent, created_at.

### `sms_messages` (outbox for the swappable SMS provider; console/log provider first)
id, to_mobile, body, provider, status (`queued`/`sent`/`failed`), error, created_at, sent_at.

---

## 10. Postgres functions (planned, by phase)

All `SECURITY DEFINER`, `set search_path = ''`, check caller role first, take `p_idempotency_key`.

| Phase | Function | Does (one transaction) |
|---|---|---|
| 1 | `today_ph()`, `current_role()`, `is_admin()`, `is_staff()`, `my_partner_id()`, `staff_can_access_partner(uuid)` | RLS helpers |
| 2 | `assign_machine`, `end_machine_assignment`, `set_machine_status` | assignment history + machine status (done) |
| 2 | `admin_save_product`, `admin_set_product_active` | product + cost price in one transaction (done) |
| 2 | trigger `private.check_partner_refs` | partner login must be a partner profile; collector must be active staff (done) |
| 3 | `get_order_catalog(partner_id?)` | active products + the price this partner pays (special first); no cost (done) |
| 3 | `place_order(items jsonb, notes, partner_id?, key)` | prices from DB (special price first), creates order + items; only **active** stores; `partner_id` only honoured for admin (source `admin_encoded`) (done) |
| 3 | `cancel_order(order_id, reason?, key)` | partner: own orders, only while `pending`. Phase 5: admin may also cancel `confirmed` / `packed` / `out_for_delivery` with a reason (required); out-for-delivery stock comes back as `order_return` movements (Q4). Delivered orders cannot be cancelled (done) |
| 4 | `record_stock_in(supplier, ref, date, notes, items jsonb, key)` | stock_in + items + `stock_in` movements; batch no. + expiry required for batch-tracked products; date not in the future (done) |
| 4 | `private.add_stock_movement(...)` | the only writer of `inventory_movements`: locks the product row, `balance_after` = sum of log, refuses negative stock (also used by Phase 5 dispatch) (done) |
| 4 | `adjust_stock(product, qty_change, reason, notes?, key)` | `adjustment` movement, reason required; damaged/expired can only remove (done) |
| 5 | `confirm_order`, `pack_order` | pending → confirmed → packed, admin only (done) |
| 5 | `assign_rider(order, rider, date, key)` | active staff only; date not in the past; while confirmed / packed / out for delivery (done) |
| 5 | `update_order_items(order, items jsonb, key)` | change qty / remove lines while pending or confirmed (Q5), at the prices ordered; total recomputed; at least one line stays (done) |
| 5 | `dispatch_order(order, key)` | packed → out_for_delivery; needs rider + date; `order_out` movements (refused if stock short) + cost snapshot into `order_item_costs` (Q6) (done) |
| 5 | `complete_delivery(order, receiver, photo, lat, lng, accuracy, captured_at, payment jsonb, key)` | assigned rider or admin; delivery proof + `order_charge`; payment `none` / `cash` (verified + ledger credit, any amount — Q11) / `gcash` (ref unique, screenshot, `pending_verification`, no ledger until Phase 6 verification) (done) |
| 6 | `record_payment(partner, method, amount, ref, proof, paid_on, notes, key)` | partner: GCash only, own store, screenshot required → `pending_verification` (source `partner_upload`). Admin: cash or GCash at the office (source `office`), counts at once (admin is the checker), date ≤ today, `collected_by` empty (nothing to remit) (done) |
| 6 | `verify_gcash_payment(payment, key)`, `reject_gcash_payment(payment, reason, key)` | admin; pending only; verify posts the `payment` credit dated the day paid; reject needs a reason, posts nothing, frees the ref (done) |
| 6 | `reverse_ledger_entry(entry, reason, key)` (Q3) | admin; opposite `reversal` entry dated today, reason in the description; once per entry; a reversal cannot be reversed (done) |
| 6 | `get_statement(partner, from, to)` | admin any store, partner own: opening balance, entries with running balance + reversed flag, charges, credits, closing balance, pending GCash (done) |
| 7 | `is_collection_due(partner, date)` | due rule above (done) |
| 7 | `generate_collection_tasks(date)` | pg_cron 6:00 AM Manila (or admin); stores due today or promised today with balance − pending GCash > 0 (Q9, Q10); one task per store per day; amount = balance − pending GCash (done) |
| 7 | `complete_collection_task(task, result, payment jsonb, reason, promised_date, notes, captured_at, key)` | task's collector or admin; pending only; `paid` → cash (verified + ledger credit, source `collection`) or GCash (pending check) → collected / partial; `paid` with no payment closes a task when nothing is owed; `not_collected` needs a reason, promised date within 60 days (done) |
| 7 | `record_remittance(staff, expected, remitted, notes, key)` | admin; all the staff member's unremitted cash (delivery + collection); refuses if the expected amount changed; difference saved; payments linked (done) |
| 8 | `dashboard_today()` | admin; today's counts and amounts (orders, deliveries, collections, cash with staff, GCash to check, inactive stores) (done) |
| 8 | `report_receivables_aging()` | admin; per owing store: buckets today / 1–7 / 8–14 / 15–30 / 30+ days since delivery, payments applied oldest first, corrected pairs left out (Q14) (done) |
| 8 | `report_sales(from, to, by)` | admin; by partner / product / day / week / month: orders, qty, sales, cost (`order_item_costs`), gross profit; corrected charges left out (done) |
| 8 | `report_consumption_trend(weeks)` | admin; premix packs per week per active store, later half vs earlier half (done) |
| 8 | `report_inactive_partners(days)` | admin; active stores with no non-cancelled order in `app_settings.inactive_partner_days` (done) |
| 8 | `report_collection_efficiency(from, to)` | admin; per collector: visits, outcomes, reasons, amount due vs collected (done) |
| 9 | triggers `private.on_order_notify` / `on_payment_notify` (deferred, fire at commit with final totals) | admin: new order from the app, GCash proof sent; partner: order confirmed, out for delivery, payment received (cash, or GCash once checked) with the balance after (done) |
| 9 | triggers `private.on_stock_notify`, `on_remittance_notify` | admin: low stock (when stock first falls to the product's alert level), cash short at a hand-over (done) |
| 9 | `send_balance_reminders(date)` | pg_cron 6:00 PM Manila (or admin); stores with a login that owe and are due (or promised) tomorrow; once per store per day (done) |
| 9 | `save_push_subscription(endpoint, p256dh, auth, ua)` | any logged-in user; https only; a phone moves to whoever is logged in (done) |
| 9 | `claim_outgoing_notifications(limit)`, `remove_push_subscription(endpoint)`, `log_sms(...)` | **service role only** (server push dispatcher): claim unsent partner notices once (skip locked; older than 24 h are dropped, not pushed), forget dead phones, write the SMS outbox (done) |
| 10 | `report_consumption_trend(weeks)` (replaced, same results) | totals each store's weeks in one pass (was one scan per store per week) (done) |
| 10 | trigger `private.stamp_created_by` on `machine_maintenance_logs` | "created by" is always the logged-in admin, whatever the request says (done) |

---

## 11. Row Level Security matrix

RLS **enabled on every table**. `R` = select, `W` = direct insert/update allowed by policy,
`fn` = only through functions, `—` = no access.

| Table | Admin | Staff | Partner |
|---|---|---|---|
| profiles | R W | R own | R own |
| routes | R W | R | — |
| partners | R W | R where assigned collector, or has a delivery/collection task for them | R own |
| machines, machine_assignments, machine_maintenance_logs | R W(fn for assignments) | — | — |
| products | R, fn | R | R active only |
| product_costs | R, fn | — | — |
| order_item_costs | R, fn | — | — |
| partner_prices | R W | — | R own |
| stock_ins, stock_in_items, inventory_movements | R, fn | — | — |
| orders, order_items | R, fn | R orders where `rider_id` = me | R own, fn |
| deliveries | R, fn | R own, fn | R own orders |
| ledger_entries | R, fn | — (balance only, via view for accessible partners) | R own |
| payments | R, fn | R where collected_by/recorded_by = me, fn | R own, fn (GCash upload) |
| collection_tasks | R W(assign), fn | R own (collector = me), fn | — |
| remittances | R, fn | R own | — |
| audit_log | R | — | — |
| idempotency_keys, auth_login_attempts | — (functions / server only) | — | — |
| app_settings | R W | R | R |
| notifications, push_subscriptions | own | own | own |

Grants: `anon` gets nothing. `authenticated` gets no INSERT/UPDATE/DELETE on money/stock/audit
tables; `ledger_entries`, `inventory_movements`, `audit_log` also have a trigger that raises on
UPDATE/DELETE (append-only even for the service role, except migrations).

Go-live (`20261212001600_service_role_profiles.sql`): new Supabase projects give `service_role`
no SELECT/INSERT/UPDATE/DELETE on tables the migrations create, so **every table grant must be
written in a migration, for `service_role` too**. It has only `select, insert` on `profiles`
(used by `npm run user:create`); everything else it does goes through its granted functions.

Phase 10 (`20261212001500_hardening.sql`):
- No function in `public` or `private` can be run by `anon` (Postgres gives every new function
  to PUBLIC by default; the migration takes that back). **Every new function must be granted
  explicitly** (`grant execute … to authenticated` / `service_role`); test 013 fails if `anon`
  can run one, or if a new function that changes data has no `p_idempotency_key` and is not on
  the reviewed list.
- Direct admin edits are limited to the columns the screens change: `partners` (the form's
  fields), `routes` (name, description, is_active), `partner_prices` (partner, product, price),
  `machine_maintenance_logs` (date, issue, action, cost, photos), `collection_tasks`
  (collector only). Ids, `created_at`/`created_by` and `credit_limit_centavos` cannot be rewritten.
- Speed indexes (partial): `orders (rider_id, partner_id)` for open orders,
  `orders (delivery_date)` for delivered ones, `collection_tasks (collector_id, partner_id)` for
  pending ones — the staff access check stays flat as history grows.

## 12. Storage buckets
| Bucket | Public | Path | Access |
|---|---|---|---|
| `product-photos` | yes | `{product_id}/…` | admin write |
| `partner-photos` | no | `{partner_id}/…` | admin write; admin, own partner, accessible staff read |
| `delivery-proofs` | no | `{order_id}/…` | assigned rider write; admin, rider, partner read |
| `payment-proofs` | no | `{partner_id}/{payment_id}…` | partner/staff write own; admin read all |
| `machine-photos` | no | `{machine_id}/…` | admin only |

Photos compressed on the client (≤1200px, ~200KB) before upload.

## 13. Scheduled jobs (pg_cron, UTC)
| Job | Cron | PHT |
|---|---|---|
| `generate_collection_tasks(today_ph())` | `0 22 * * *` | 6:00 AM |
| `send_balance_reminders()` (`lofrost-balance-reminders`) | `0 10 * * *` | 6:00 PM |
| purge old `idempotency_keys` | `0 19 * * *` | 3:00 AM |

Vercel Cron (`vercel.json`): `GET /api/cron/notifications` at `5 10 * * *` (6:05 PM, right after
the reminders) sends waiting phone pushes / SMS. Other notices are sent right after the action
that made them.

---

## 14. Decisions (all defaults in **bold** were accepted on 2026-12-12)

Q15 had no default: the GCash account is **not** shown in the app (not in the spec).

1. **Login mechanism:** **hidden synthetic email + PIN as password** (no SMS provider needed). Do
   admin and staff also log in with mobile + PIN? **Yes, same login for everyone.**
2. **PIN lockout:** **5 wrong PINs → locked 15 minutes** (6-digit PIN is guessable without it).
3. **Ledger corrections:** ledger is append-only, so a mistake (wrong amount, GCash verified by
   mistake) can only be fixed with a **reversal entry by admin with a required reason.** OK?
4. **Failed delivery / cancel after dispatch:** can admin cancel an order that is Confirmed,
   Packed or Out for delivery? **Yes (admin only, with reason); if stock was already deducted it is
   returned with an `order_return` movement.**
5. **Editing orders:** can admin change quantities/remove items before packing (e.g. out of stock)?
   **Yes, while Pending or Confirmed only.**
6. **Not enough stock at dispatch:** **block "Out for delivery"** (no negative stock).
7. **Cones by box and by piece:** **two separate products with separate stock** (no unit conversion).
8. **Premix batches:** **record batch no. + expiry on stock-in only** (stock counted per product,
   not per batch). Or do you need per-batch remaining qty / first-expiry-first-out?
9. **Collection tasks:** include **paused and pulled-out partners if they still owe**? **Yes.**
   Subtract pending (unverified) GCash from the amount due so the collector doesn't collect twice?
   **Yes — skip the task if pending GCash covers the balance.**
10. **Promised date:** when "Not collected — promised date" is chosen, **auto-create a task on that
    date** even if it isn't a scheduled day?
11. **Overpayment:** allow paying more than the balance (shows as credit "advance")? **Yes.**
12. **Remittance:** **admin records it when receiving the cash** (system shows expected amount,
    admin enters counted amount). Collector sees their "cash on hand" all day.
13. **Statement of account "shareable":** **a clean page the partner/admin can save as image/PDF
    and send via Messenger**, or a public secret link that works without login?
14. **Receivables aging buckets:** age = **days since delivery (charge date)**, paid oldest-first;
    "current" = 0 days (delivered today). Or should "current" mean "not yet past its scheduled
    collection date"?
15. **GCash account to pay into:** not in the spec — should partners see your GCash name/number in
    the app (one setting), or do they already know it?
