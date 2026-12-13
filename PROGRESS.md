# LOFROST — Progress

## Current status
**All 10 phases done and approved (2026-12-13).** Go-live setup in progress (see "Go-live").

## Phases
| # | Phase | Status |
|---|---|---|
| 1 | Project setup, Supabase schema + migrations, RLS, auth (phone + PIN) & roles, seed data | Done (approved) |
| 2 | Partners, machines, products/pricing (admin CRUD) | Done (approved) |
| 3 | Partner ordering app (catalog, cart, order again, order status) | Done (approved) |
| 4 | Inventory + movement log | Done (approved) |
| 5 | Order confirmation, packing, rider delivery screen with payment capture | Done (approved) |
| 6 | Ledger, payments, GCash verification, statement of account | Done (approved) |
| 7 | Collection schedules, auto-generated tasks, collector screen, remittance | Done (approved) |
| 8 | Dashboard + reports + CSV export | Done (approved) |
| 9 | Notifications, PWA install, offline queue | Done (approved) |
| 10 | Hardening: tests for money logic, RLS tests, performance, audit review | Done (approved) |

## Phase 10 — what was built
**Audit review → fixes** — `supabase/migrations/20261212001500_hardening.sql`
- Postgres lets *everyone* (even someone not logged in) run a new function unless told
  otherwise. The functions still checked roles, but two daily jobs (make collection tasks,
  balance reminders) treated "no login" as the scheduler and would have run for a stranger.
  Now no function can be run without a login (except by the scheduler / server).
- Admin edits of stores, routes, special prices and repair logs can only change the fields
  the screens show; record ids, "created at / by" and the credit limit cannot be rewritten.
  A repair log's "created by" is always the admin who saved it.
- Checked and fine: RLS on every table; the audit trail on every money/stock table records the
  real person (also through functions) with before/after; ledger, stock log and audit log
  refuse edits and deletes; all money is whole centavos (no decimals anywhere).
- Basic browser safety headers on every page: other sites cannot show LOFROST inside a frame,
  and camera / location may be used only by LOFROST itself (`next.config.ts`).

**Tests** (all run by `npm run test:db`)
- `013_hardening` (33) — guards for the rules above, so a future change cannot quietly break
  them: no function open to strangers, every money/stock table audited and append-only,
  no decimal money columns, which columns admin may edit, a full delivery traced in the audit log
  with the right person on each step, and the list of data-changing functions without an
  idempotency key is fixed and reviewed.
- `014_rls_matrix` (42) — 7 logins (admin, rider/collector, collector, a turned-off staff, two
  stores, a login with no profile) × every table: each sees exactly the rows the rule says
  (computed independently), plus refused writes.
- `015_money_invariants` (30) — a busy scenario (part payments, GCash checked / rejected, office
  cash, overpayment, a corrected charge, cancellation on the road, order edit, damaged stock,
  collections, a ₱5-short hand-over). Balances are recomputed by hand and from the source rows
  and must agree with every screen (statement, unpaid-by-age, sales, dashboard, cash with staff,
  stock). Then all 45 actions are sent again with the same keys: same answers, nothing changes.
- `concurrency.sh` (17 checks) — two people at the same moment: double tap on "Place order",
  two dispatches for the last box, the same GCash ref twice, two admins checking one GCash,
  rider and admin finishing one delivery, a hand-over while cash is being collected. Each time
  exactly one wins and the numbers stay right.
- Unit: money parsing/formatting over 5,000+ amounts, float traps (0.1 + 0.2, 19.99, 1.005).
- Totals: 500 pgTAP assertions (105 new), 17 concurrency checks, 108 unit tests (5 new).

**Performance** — `npm run perf:db` (`supabase/tests/perf/`)
- Simulates a year: 300 stores, 8 staff, ~27k orders, ~58k ledger rows, ~32k payments,
  ~17k collection visits, ~530k audit rows (1.2 GB). Then times 39 screens / jobs as the real
  role (RLS on).
- Fixed: "Premix per week" took ~1 s → ~25 ms (same results). Three small indexes keep the
  rider/collector screens flat as history grows (62 → 42 ms).
- Slowest now: a full-year sales report ~160 ms; every phone screen under 50 ms; daily jobs
  under 80 ms. The script fails if any query goes over its budget.

**Browser runs** (phone-size): admin store and route edits under the new limits + headers 8/8;
earlier phase runs still pass (Phase 2 31/31, 5: 41/41, 6: 37/37, 7: 34/34, 8: 41/41, 9: 50/50).

## Phase 9 — what was built
**Database** — `supabase/migrations/20261212001400_notifications.sql`
- Notifications are made inside Postgres, in the same transaction as the action (triggers that
  run at commit, so amounts and balances are final):
  - **Store (partner)**: order confirmed · order on the way · payment received (cash at once,
    GCash once checked; with the balance after) · "Collection tomorrow" reminder.
  - **Admin**: new order from the app · GCash proof sent · low stock (when a product first falls
    to its alert level) · cash short at a hand-over.
- `send_balance_reminders` — every day at **6:00 PM Manila** (pg_cron `lofrost-balance-reminders`):
  stores that owe and are due (or promised to pay) tomorrow get "Our collector will visit
  tomorrow… Please prepare ₱X, or pay with GCash in the app." Once per store per day.
- `notifications.sent_at` (new) marks what was already pushed / texted; phone push and SMS go
  only to stores. Older than 24 h are never pushed (no stale messages after an outage).
- `save_push_subscription` (logged-in users), and service-role-only `claim_outgoing_notifications`,
  `remove_push_subscription`, `log_sms` for the server sender.

**In the app**
- **Bell** with the unread count in the top bar (admin and store). **Notifications** page:
  newest first, unread stand out, tap opens the order / payment / product (and marks it read),
  "Mark all as read".
- **Store → Notifications → "Turn on notifications"**: phone (web push) notifications on this
  phone; handles "blocked", iPhone ("add to Home Screen first") and phones that cannot.
- **Admin → Notifications → "Also send store notifications by SMS"** (off by default). SMS is
  behind a swappable provider; only the **console provider** exists for now (messages go to the
  server log and the `sms_messages` table — nothing is really sent).
- Sending: right after the action (confirm, dispatch, delivery, collection, payment, GCash
  check), plus a daily Vercel Cron call at 6:05 PM for the reminders
  (`/api/cron/notifications`, needs `CRON_SECRET`). Dead phones (push service says "gone") are
  removed.

**Install as an app (PWA)**
- App name + icon (soft-serve cone), opens full-screen from the home screen.
- "Add LOFROST to your home screen" card on the store and rider home pages (Android: Install
  button; iPhone: Share → Add to Home Screen steps; "Not now" hides it).

**Rider / collector without signal**
- The rider and collector lists save their open deliveries / collections on the phone (and the
  screens they need), so they open even with no signal.
- With no signal, **Save delivery** / **Save** (collection) and the photos are kept on the phone:
  "Saved on this phone — will be sent automatically". The list shows "No signal", how many are
  waiting, "Send now", and a mark on each saved store.
- When the signal comes back (and every 30 s) they are sent in order, with the same idempotency
  key (a retry can never save twice). If LOFROST refuses one (e.g. the office moved that visit),
  it shows **Not saved** with the reason and "Remove it and enter again".
- Log out asks first if something is still waiting (logging out would lose it), and clears the
  saved pages.

**Tests**
- `npm run test:db` — 395 pgTAP assertions (37 new: each notification and who gets it, amounts
  and balance in the text, GCash pending vs checked, low stock only when crossing, cash short,
  reminders (due / promised / once a day / no login / nothing owed), send-once claim, stale
  ones dropped, push subscription rules, service-role-only functions, cron job).
- `npm test` — 103 unit tests (5 new: safe notification links, SMS text, which errors are final
  for the offline queue).
- Browser run on a phone-size screen: 50/50 checks — bell + list + tap, real encrypted web push
  to a test push server (and dead phone removed), SMS log, cron secret, offline delivery with
  photo synced later, offline collections (one synced, one refused and shown), logout warning,
  manifest/icons. Phase 5–8 runs still pass (41/41, 37/37, 34/34, 41/41).

**Set up before going live** (Vercel → Settings → Environment Variables)
- `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` (make once with `npx web-push generate-vapid-keys`),
  `VAPID_SUBJECT` (e.g. `mailto:you@yourdomain`), `CRON_SECRET` (any long random text),
  `SMS_PROVIDER=console`. `SUPABASE_SECRET_KEY` is already needed for logins.

## Phase 8 — what was built
**Database** — `supabase/migrations/20261212001300_reports.sql` (read-only functions, admin only)
- `dashboard_today` — new orders to confirm / placed today, deliveries to do (and late) / delivered
  today, collections left of today's list + amount still to collect + collected, cash expected
  from staff (not yet handed over), GCash to check, stores not ordering.
- `report_receivables_aging` — each store that owes, split into Today / 1–7 / 8–14 / 15–30 /
  over 30 days since delivery (Q14). Payments pay the oldest delivery first; a corrected entry and
  its correction are left out. The parts add up to the ledger balance.
- `report_sales(from, to, by)` — by store, product, day, week (Mon–Sun) or month: orders, qty
  (per product), sales, cost (saved when the order went out), gross profit.
- `report_consumption_trend(8)` — premix packs per week per active store for the last 8 full
  weeks + this week so far; last 4 weeks vs the 4 before; slowest-down first.
- `report_inactive_partners` — active stores with no order in X days (setting, default 14;
  cancelled orders do not count; a store that never ordered counts from the day it was added).
- `report_collection_efficiency(from, to)` — per collector: stores to visit, visited, collected /
  partial / not collected (and why) / not visited / already paid, amount to collect vs collected.

**Admin screens**
- **Dashboard** — "Today" tiles (orders, deliveries, collections, cash expected from staff, GCash
  to check) and alerts (GCash to check, low stock, stores not ordering).
- **Reports** (new menu item) — Unpaid by age · Sales and profit · Premix per week (small bar per
  week) · Stores not ordering (with "Call" and the days setting) · Collector results. This month /
  last month / any dates where it applies.
- **Download CSV** on every report (opens in Excel / Google Sheets; amounts as plain numbers like
  1234.50; text that looks like a formula is made safe).

**Tests**
- `npm run test:db` — 358 pgTAP assertions (39 new: admin only, aging buckets + oldest-first +
  corrections, sales by every grouping incl. profit, weeks start Monday, premix trend, inactive
  stores + setting, collector results, dashboard counts).
- `npm test` — 98 unit tests (13 new: CSV format + formula safety, report options, CSV columns).
- Browser run on a phone-size screen: 41/41 checks (incl. CSV downloads and staff / partner
  blocked); Phase 5–7 runs still pass (41/41, 37/37, 34/34).

## Phase 7 — what was built
**Database** — `supabase/migrations/20261212001200_collections.sql`
- `is_collection_due(partner, date)` — daily / every 2 days / weekly / every N days, counted
  from the schedule start date.
- `generate_collection_tasks(date)` — runs every morning at **6:00 AM Manila** (pg_cron job
  `lofrost-collection-tasks`). Makes one task per store that is due today **and** still owes after
  GCash waiting for check (Q9; paused / pulled-out stores included if they owe), plus stores that
  promised to pay today (Q10). Amount = balance − GCash waiting. Assigned to the store's
  collector. Running it twice makes no duplicates; admin can also run it from the screen.
- `complete_collection_task` — the collector (or admin) marks a task:
  - **Got payment**: cash (counts at once, receipt made, cash is now "on hand") or GCash
    (ref no. + screenshot, waits for admin check). Full amount → *Collected*, less → *Partial*.
  - **Not collected**: Store closed / No cash / Promised a date (date required, within 60 days →
    a task is made on that date).
  - **Already paid**: if the store paid in between (balance now ₱0), the task is closed with no payment.
- `record_remittance` — admin counts the cash a staff member hands over: expected (all their cash
  from deliveries and collections not yet handed over) vs counted; shortage / over saved; those
  payments are marked as handed over. If new cash came in while the page was open, it refuses
  and asks to look again.

**Staff (collector) screens**
- **Home** — "Collections today" and "Cash on hand" tiles.
- **Collections** — today's stores grouped by route, amount to collect, "Done today" list,
  cash on hand.
- **Store collection page** — to collect now / owed this morning, Call / Directions, the form
  (Got payment / Not collected, Cash / GCash, "Everything owed" button, partial-payment note),
  then the result with the receipt link.
- **Cash on hand** — total, each cash payment not yet handed over, past hand-overs.

**Admin screens**
- **Collections** (new menu item) — any day; summary (stores, done, collected of expected);
  "No collector yet" list with "Assign"; per-collector lists; "Update today's list now".
- **Remittances** (new menu item) — "Cash with staff" per person with the payments behind it and
  "Cash you counted" → Short (red) / Over / Exact; past remittances with differences.
- **Dashboard** — Collections and Remittances tiles.

**Tests**
- `npm run test:db` — 319 pgTAP assertions (51 new: due rules for all schedules, generation
  incl. GCash waiting / paused stores / promised dates / no duplicates / no login (cron),
  collector sees only own tasks, cash + GCash collection, partial, not collected reasons,
  idempotency, already-paid close, audit actor, remittance shortage / stale amount / nothing left,
  ledger untouched by remittance).
- `npm test` — 85 unit tests (6 new: collection and remittance forms).
- Browser run on a phone-size screen: 34/34 checks; Phase 5 (41/41) and Phase 6 (37/37) runs still pass.

## Phase 6 — what was built
**Database** — `supabase/migrations/20261212001100_payments.sql`
- `record_payment` — partner: "Pay with GCash" for their own store (ref no. + screenshot), waits
  for checking. Admin: cash or GCash received at the office, on the date picked (not in the
  future); counts at once. Partial payments and overpayments allowed (Q11).
- `verify_gcash_payment` / `reject_gcash_payment` — admin checks a pending GCash: "Money received"
  posts the credit (dated the day it was paid); "Reject" needs a reason the store can see, posts
  nothing, and lets the store send the same ref no. again correctly.
- `reverse_ledger_entry` — fixes a mistake (Q3) with an equal and opposite entry dated today; the
  reason is kept; each entry once; corrections cannot be corrected.
- `get_statement` — opening balance, every order / payment / correction with the running balance,
  closing balance, GCash still waiting. Admin: any store; partner: own store only.
- GCash ref nos. are cleaned (spaces/dashes removed) and can never be used twice (unless rejected).

**Partner screens**
- **Home** — balance, GCash waiting note, "Pay with GCash" and "Statement" buttons.
- **Pay with GCash** — amount (starts at what is owed), ref no., screenshot; double tap sends once.
- **Payments** — balance + history (cash, GCash, waiting / received / rejected with reason).
- **Receipt** per payment (RC-…) — amount, date, how, where, who received it, when checked;
  "not yet received" while waiting; "cancelled" if corrected; "Save as PDF / Print" to send.
- **Statement** — this month / last month / any dates; printable / save as PDF (Q13).
- Delivery payments on the order page link to their receipts.

**Admin screens**
- **Payments** (new menu item) — "GCash to check" (oldest first) and all payments with filters.
- **Check GCash** page — amount + ref no. to look for, the screenshot, "Money received" or
  "Not in GCash — reject"; then "Next GCash to check".
- **Record a payment** — store (shows balance now), cash / GCash, amount, date, ref no.,
  optional screenshot, notes.
- **Partner page** — balance, "Record payment", "Statement". **Statement** has "Correct this" on
  each line (reason required, two steps).
- **Dashboard** — "N GCash payments to check" alert.

**Tests**
- `npm run test:db` — 268 pgTAP assertions (50 new: partner GCash rules, screenshot folder, ref
  cleaning + uniqueness, idempotency, verify / reject, office cash + GCash, future date refused,
  overpayment as advance, reversals, statement maths + running balance, role and store isolation,
  audit actor).
- `npm test` — 79 unit tests (8 new: statement periods, balance text, payment forms).
- Browser run on a phone-size screen: 37/37 checks; Phase 5 browser run still 41/41.

## Phase 5 — what was built
**Database** — `supabase/migrations/20261212001000_delivery.sql`
- `confirm_order`, `pack_order` — Pending → Confirmed → Packed (admin).
- `assign_rider` — active staff only, delivery date today or later; can be changed until delivered.
- `update_order_items` — change quantities / remove lines while Pending or Confirmed (Q5), at the
  prices the store ordered at; total recomputed; at least one line must stay.
- `dispatch_order` — Packed → Out for delivery; needs a rider + date; takes the stock out
  (`order_out` movements, refused as a whole if any product is short — Q6) and saves the cost of
  each line (admin-only `order_item_costs`).
- `cancel_order` (replaced) — partner: own orders while Pending (unchanged). Admin: also
  Confirmed / Packed / Out for delivery, reason required; out-for-delivery stock goes back to the
  warehouse (`order_return`). Delivered orders cannot be cancelled.
- `complete_delivery` — only the assigned rider (or admin). Saves photo, receiver, time and GPS,
  marks the order Delivered, charges the order to the store's balance (`order_charge`) and
  records the payment: cash (any amount, also more than the order to pay old balance — Q11;
  credited to the balance at once, "collected by" the rider), GCash (ref no. unique, screenshot
  required, waits for admin check in Phase 6 before it lowers the balance), or not paid.

**Admin screens**
- **Order page** — "Next step" button (Confirm order → Mark as packed → Send out for delivery),
  rider + delivery date form, "Change quantities", cancel with reason (warning that stock goes
  back when out for delivery), delivery proof + payment once delivered.
- **Deliveries** (new menu item) — "Needs a rider" list; any day's orders grouped by rider with
  "X of Y delivered".
- **Record delivery** — admin fallback for the rider's delivery form.

**Rider screens** (`/staff`)
- **Today's deliveries** — stops grouped by route, then barangay; late stops marked; amount
  unpaid from before; "Delivered today"; "Coming up".
- **Stop page** — store, Call and Directions buttons, store note, items. Delivery form: photo
  (compressed), "Received by", GPS captured automatically ("Try again" if it fails), payment
  choice with amount (quick buttons "This order" / "Everything owed") and "After this, the store
  owes ₱…", GCash ref no. + screenshot. Double tap saves once.

**Partner screens** — order page shows the delivery (photo, received by, time) and what was paid.

**Tests**
- `npm run test:db` — 218 pgTAP assertions (52 new: full flow, stock deduction + cost snapshot,
  short stock refused, edit rules, rider isolation, cash/GCash/unpaid ledger effects, GCash ref
  uniqueness, cancel with stock return, idempotency, audit actor).
- `npm test` — 71 unit tests (8 new: delivery input, GCash ref clean-up, quantity edits, route
  grouping).
- Browser run on a phone-size screen: 41/41 checks (admin flow, short stock, rider delivery with
  photo + GPS + partial cash, partner balance, GCash pending + duplicate ref refused, other rider
  blocked, cancel with stock return).

## Phase 4 — what was built
**Database** — `supabase/migrations/20261212000900_inventory.sql`
- `private.add_stock_movement` — the only code that writes the movement log. Locks the product
  row, computes stock on hand from the log, refuses to go below zero, stores `balance_after`.
  Phase 5 "Out for delivery" will use the same function.
- `record_stock_in` — supplier delivery (supplier, DR/invoice no., date received, notes) with
  any number of lines (qty, cost per unit, batch no. + expiry required for premix). Header, lines
  and movements in one transaction; idempotent.
- `adjust_stock` — reason required (damaged / expired / count correction); damaged and expired
  can only remove; notes optional; idempotent.

**Admin screens** (`/admin/inventory`)
- **Inventory** — stock on hand per product by category, "Low stock" list at the top (at or
  below each product's threshold), out-of-stock marked. Dashboard shows a low-stock alert.
- **Stock in** — delivery form with "+ Add another product"; cost per unit starts from the
  product's current cost; line totals and delivery total; premix lines ask for batch + expiry.
- **Deliveries** — list and detail of every stock-in.
- **Product stock page** — on hand, adjust form, batches received with expiry (expired marked),
  movement history.
- **Movement log** — every stock change newest first, filter by type, with who/when and where it
  came from (supplier + batch, order no., or adjustment reason + note). Entries cannot be edited.

**Tests**
- `npm run test:db` — 166 pgTAP assertions (30 new: stock-in totals, idempotency, batch/expiry
  rules, refused deliveries leave nothing, adjustments, no negative stock, balance_after = running
  sum, low-stock flag, no direct writes, staff/partner blocked, audit actor).
- `npm test` — 63 unit tests (4 new: stock-in and adjustment input checks).
- Browser run on a phone-size screen: 32/32 checks; Phase 2 and Phase 3 browser runs still pass.

## Phase 3 — what was built
**Database** — `supabase/migrations/20261212000800_ordering.sql`
- `get_order_catalog` — active products with the price this store pays (special price first,
  regular price alongside); never returns cost.
- `place_order` — takes only product ids + quantities; prices, line totals and the order total are
  computed in Postgres. Checks: store active, cart not empty, qty 1–9,999, no duplicate lines,
  products still sold. Idempotent (same key → same order). Admin may encode for a store
  (`admin_encoded`); a partner can only order for their own store.
- `cancel_order` — only while Pending; partners only their own orders; records who/when/why.

**Partner screens**
- **Home** — unpaid balance (from the ledger; ₱0.00 until Phase 6 records charges), big
  "Place order", "Order again" card with last order's items, 3 latest orders.
- **Order** — product cards with photo, price (special price shown), big − / + buttons (or type a
  number), running total and "Place order" bar at the bottom, then a "Check your order" step with
  an optional note and "Confirm order". Cart is kept on the phone until the order is placed.
- **Order again** — fills the cart with the last non-cancelled order (current prices; products no
  longer sold are left out and named), editable before placing.
- **My orders** + **order page** — status steps Pending → Confirmed → Packed → Out for delivery →
  Delivered (with times) or Cancelled (with reason); items and total; "Cancel this order" (two
  taps, optional reason) while Pending.

**Admin screens**
- **Orders** — all orders newest first with status filter; order page (store, source, items,
  status, cancel while Pending).
- **Encode an order** — choose an active store, then the same order screen with that store's prices.

**Tests**
- `npm run test:db` — 136 pgTAP assertions (31 new: special/regular price, cost hidden, server-side
  totals ignoring client prices, idempotency, every refusal, other-store isolation, staff blocked,
  admin encoding, paused store, cancel rules, audit actor).
- `npm test` — 59 unit tests (9 new: cart maths, order input check, ids, Manila time).
- Browser run on a phone-size screen against real Supabase Auth + PostgREST: 45/45 checks
  (double-tap on Confirm makes one order, cart survives reload, order again, cancel, hidden
  product refused with the cart kept, admin encoding, partner/staff isolation).

## Phase 2 — what was built
**Database** — `supabase/migrations/20261212000700_admin_master_data.sql`
- `assign_machine` / `end_machine_assignment` / `set_machine_status`: one transaction each, admin
  only, machine row locked; refuses double deployment, retired machines, pulled-out partners and
  overlapping dates. Machine `status` can no longer be edited directly (column grants).
- `admin_save_product` writes product + admin-only cost price together (idempotent by id);
  `admin_set_product_active` hides/shows. Direct writes to `products`/`product_costs` revoked.
- Trigger on `partners`: linked login must be a partner account; collector must be active staff.

**Admin screens** (`/admin/...`, mobile-first)
- **Partners** — list with search + status filter; add/edit (store, owner, mobile, address, GPS pin
  with "Use my current location", store photo, payment preference, collection schedule
  weekly/bi-weekly/monthly/custom days, collector, route, partner login, status, notes); detail
  page with Google Maps link, machines now/past, special prices (add/change/remove).
- **Routes** — add/rename.
- **Products** — grouped by category; add/edit (name, category, unit, selling price, cost price,
  low-stock level, premix batch tracking, photo); shows profit per unit; hide/show.
- **Machines** — list with counts by status; add/edit; assign to partner; pull out (to warehouse /
  repair / retired); status buttons when not deployed; full assignment history; maintenance log
  (issue, action, cost, photos) with total repair cost.
- Photos are resized on the phone before upload (≤1200px, ≤~200KB JPEG).
- Forms keep what was typed when there is an error; submit buttons disable while saving; new
  records use a pre-made id so a double tap cannot create two.

**Tests**
- `npm run test:db` — 105 pgTAP assertions (24 new: machine assign/pull-out rules, status grants,
  product + cost save, cost privacy, partner reference checks, staff/partner blocked).
- `npm test` — 50 unit tests (15 new: form validation, peso parsing, schedule rules).
- Verified in a phone-size browser against real Supabase Auth + PostgREST (31 checks, not
  committed): every screen above end to end, incl. a 16 MB photo compressed to ~200 KB, and staff
  being kept out of admin pages.

## Phase 1 — what was built
**Database (`supabase/migrations/`)**
- `…0100_foundation` — enums, `today_ph()`, `private` schema, updated_at + append-only guards
- `…0200_tables` — every table from `docs/SCHEMA.md`, with money/shape check constraints and indexes
- `…0300_security_helpers` — role helpers for RLS, audit trigger on all money/stock tables,
  idempotency helpers (`idem_claim` / `idem_save`), PIN lockout functions, admin profile functions,
  `get_partner_balances()`
- `…0400_rls` — grants from zero + RLS on every table (matrix in `docs/SCHEMA.md` §11), stock and
  cash-on-hand views
- `…0500_storage` — 5 photo buckets with per-partner / per-order folder policies
- `…0600_cron` — nightly housekeeping job (03:00 PHT)
- `supabase/seed.sql` — routes, 9 products with costs, 4 partners, a special price, 3 machines

**App (Next.js 16 + Tailwind, mobile-first)**
- Mobile + PIN login with lockout (5 wrong → 15 min), logout, change PIN
- Admin › Users: create admin/staff/partner accounts, reset PIN (also clears lockout),
  activate/deactivate (also blocks the account in Supabase Auth)
- Role routing: `/admin`, `/staff`, `/partner` (placeholder home screens for later phases)
- `src/proxy.ts` refreshes the session and sends logged-out visitors to `/login`
- Helpers: `formatPeso` / `parsePesoToCentavos` (integer centavos), PH mobile normalisation
- CLI: `npm run user:create` (first admin in production), `npm run seed:users` (dev logins)

**Tests**
- `npm test` — 35 unit tests (money, mobile numbers, PIN credentials)
- `npm run test:db` — 81 pgTAP assertions on a throwaway local Postgres: RLS isolation per role,
  cost-price privacy, append-only ledger/inventory, GCash ref uniqueness, money constraints,
  PIN lockout, idempotency, audit actor, storage folder policies, cron job
- Verified end to end (not committed; ran against real Supabase Auth + PostgREST): login, wrong
  PIN, lockout, PIN reset, change PIN, deactivate, role redirects, raw PIN cannot be used against
  Supabase Auth directly, public sign-up refused.

## Decisions log
- 2026-12-12 Schema approved with all suggested defaults (see `docs/SCHEMA.md` §14).
- Q15 (show GCash account in app): not added — not in spec.
- PIN is never the Supabase password: password = HMAC(PIN_PEPPER, mobile:PIN). Changing
  `PIN_PEPPER` later invalidates all PINs.
- Partner balance exposed as `get_partner_balances()` (function) rather than a view, so staff can
  see balances of partners they serve without reading raw ledger rows.
- Next.js Cache Components left off (every screen is per-user).
- 2026-12-12 Phase 1 approved.
- Phase 2: changing a machine's location always goes through pull-out → assign, so the history
  stays complete. A machine being repaired at the store stays "deployed" (log the repair in
  maintenance) — pull it out only if it leaves the store.
- Phase 2: `credit_limit_centavos` is not shown in the UI (never enforced in v1).
- 2026-12-12 Phase 2 approved.
- Phase 3: only **active** stores can order (paused / pulled-out stores see "please contact
  LOFROST"; admin encoding lists active stores only). Unpaid balance never blocks ordering.
- Phase 3: "Order again" uses the last order that was not cancelled.
- Phase 3: admin can also cancel a Pending order; cancelling later statuses (with stock return)
  comes with deliveries in Phase 5.
- 2026-12-12 Phase 3 approved.
- Phase 4: stock is counted per product, not per batch (§14 Q8); batch no. + expiry are kept
  on each delivery line and shown on the product's stock page.
- Phase 4: a stock-in does NOT change the product's cost price (that stays under Products).
- Phase 4: stock can never go below zero (adjustments are refused; dispatch will be too, Q6).
- 2026-12-12 Phase 4 approved (cost-price question below left open; current behaviour kept).
- Phase 5: only admin sends an order out for delivery (stock leaves the warehouse then); the
  rider can record the delivery only once it is out for delivery.
- Phase 5: cash taken at delivery may be more than the order (pays old balance too, Q11).
  GCash at delivery is saved as "waiting for check" and only lowers the balance after admin
  verification (Phase 6).
- Phase 5: admin can record a delivery on the rider's behalf (fallback when the rider's phone fails).
- Phase 5: delivered orders cannot be cancelled; mistakes are fixed with a reversal in Phase 6 (Q3).
- Phase 5: changing quantities keeps the price the store ordered at (no re-pricing).
- 2026-12-13 Phase 5 approved.
- Phase 6: a GCash payment recorded by admin counts at once (admin is the one who checks GCash);
  screenshot optional for admin, required for partners and riders.
- Phase 6: cash received at the office has no collector, so it is never part of a remittance.
- Phase 6: a verified payment is dated the day it was paid, even if checked a day later.
- Phase 6: a correction is dated the day it is made. Correcting a verified GCash does not free
  its ref no. Correcting an order charge removes the whole charge (fix quantities before delivery).
- Phase 6: riders record payments only at delivery for now; payments at collections come in Phase 7.
- Phase 6: receipts are LOFROST "payment receipts", not BIR official receipts.
- 2026-12-13 Phase 6 approved (admin-GCash question below left open; current behaviour kept).
- Phase 7: the amount to collect = balance − GCash waiting for check. *Collected* vs *Partial* is
  decided against the amount owed when the task was made that morning.
- Phase 7: the collector's screen shows today's tasks only. A task not done stays "To visit" on
  its day (admin sees it on that date); the next due day makes a new task.
- Phase 7: if the store paid in between (nothing left to collect), the collector closes the task
  as "already paid" with no payment.
- Phase 7: a promised date must be after today and within 60 days.
- Phase 7: a remittance covers all cash a staff member took (deliveries and collections). Office
  cash is never part of one. A shortage is saved and shown in red; the alert to admin comes with
  notifications in Phase 9.
- Phase 7: admin can change the collector only on tasks still "To visit".
- 2026-12-13 Phase 7 approved.
- Phase 8: a sale is a delivered order, dated the delivery day. If its charge was corrected away
  it is left out of sales and of unpaid-by-age (but its packs still count as premix delivered).
- Phase 8: "Cash expected" on the dashboard = cash staff took (deliveries + collections) not yet
  handed over.
- Phase 8: premix trend compares the last 4 full weeks with the 4 before, active stores only.
- Phase 8: collector results count GCash taken at a collection unless rejected; "already paid"
  tasks are not counted in the amount to collect.
- 2026-12-13 Phase 8 approved.
- Phase 9: phone push and SMS go to stores only; admin notices are in the app (bell) as the spec says.
- Phase 9: notices are made by the database at the moment of the action, so nothing is missed
  when an action happens offline and syncs later, or is done by the admin on someone's behalf.
- Phase 9: a notice not pushed within 24 h is not pushed later (it stays in the app).
- Phase 9: the low-stock notice fires once when stock falls to the alert level, not on every order after.
- Phase 9: offline saving is for the rider delivery and collector screens only (as the spec says);
  other screens need signal. Saved pages are removed at log out.
- 2026-12-13 Phase 9 approved.
- Phase 10: indexes were added only where the year simulation showed a need (no speculative ones).
- Phase 10: no new screens or behaviour; the only visible effect is a clear "not allowed" if
  someone tries to edit a locked field through the API.
- 2026-12-13 Phase 10 approved. Open questions below were not answered; current behaviour kept.

## Open questions for the owner
_(none blocking)_
- GCash recorded by admin counts at once (no second "check" step). OK, or should it also wait?
- Should a stock-in update the product's cost price? (Currently: no — cost is changed under Products.)
- Removing/replacing a photo does not delete the old file from storage (small, harmless; can be
  cleaned up later if wanted).
- Store **notes** (admin's notes on a store) are not shown on the store's screens, but a store
  owner's own login could read them through the API. Fine, or should notes be admin-only?
  (Then write notes as if the store can see them, or I move them to an admin-only table.)
- The audit log is complete but only readable in the database (Supabase dashboard). Do you want
  an admin screen to browse it? (Not in the spec, so not built.)

## Go-live (2026-12-13)
Done:
- Supabase project `Lofrost` (ref `urocsorujnupyalrxams`, Sydney, Postgres 17): all 16 migrations
  applied, recorded under the same version numbers as the files (so `supabase db push` sees nothing
  new). Test data (`seed.sql`) NOT loaded. pg_cron on, 3 jobs scheduled (collection tasks, balance
  reminders, housekeeping). Checked against a local build: every function, column, policy, index,
  enum, bucket, trigger and grant matches (apart from Supabase's own storage triggers).
- Found while checking: new Supabase projects give the server key (`service_role`) no read/write on
  tables the migrations create (older projects did, and so did our local test stub). The app does
  not need it, but `npm run user:create` does (it reads and inserts `profiles`). Fix: migration
  `20261212001600_service_role_profiles.sql` grants exactly that; the local stub now copies the new
  Supabase defaults, and test 013 checks the server key can read no other table.
- Vercel project `lofrost` (Next.js, Node 22, functions in `syd1` next to the database), all 10
  production env vars set (secrets as Sensitive). **Live at https://lofrost.vercel.app**
  (production build of `52b56f1`). Checked: login page, logged-out `/admin` goes to login,
  cron route refuses calls without the secret (401), app manifest, security headers, no runtime
  errors. (Requests from data-centre machines get Vercel's bot check page; phones pass it.)

Still to do (owner):
- Vercel → lofrost → Settings → Git: connect the `jobanica/lofrost` repo (production branch
  `claude/blissful-ptolemy-3x06l9`) so each push deploys by itself. Until then, deploys are started by hand.
- Supabase: delete the first (replaced) secret key; Auth settings (README "Production setup" step 2).
- Create the first admin (`npm run user:create`), then load stores, products and staff.
- Vercel Hobby is for non-commercial use only: move to Pro before running the business on it.

## Branding (2026-12-13)
- The owner's logos are in `assets/brand/` (originals). `scripts/make-brand-assets.py` cuts the
  white background off and writes the app's copies: `public/brand/logo-*.webp`, the app icons in
  `public/icons/` (normal, maskable, Apple) and `src/app/favicon.ico`. Rerun it if the logo changes
  (needs Python with Pillow, numpy, scipy).
- Colours taken from the logo: navy `#081c41` (header, phone status bar), ice blue `#9ad7f8`,
  snowflake blue `#78c2f4`. The Tailwind `brand-*` scale in `globals.css` is built from these;
  every text/background pair used passes contrast (WCAG AA).
- Logo shown on: login (stacked logo), the header of every screen (wide logo on navy), payment
  receipts and statements. Service worker cache bumped to `lofrost-static-v2` and now caches `/brand/`.

- Layout redesign (owner's reference picture, in LOFROST colours): on computers/tablets (1024px+) a
  navy menu on the left with icons, the open page shown as a white tab joined to a white page panel,
  and the bell + name at the top right. Phones keep the navy top bar, with the open page as a white
  pill. Filter rows are now underlined tabs, status pills have a coloured dot, and order lists
  become a table with column names on wide screens (1280px+; cards below that). Styling only: no new
  features, pages or data.

- Phone redesign (owner's second reference picture): white top bar (logo, bell, initials) and a
  tab bar at the bottom with icons: the first 4 menu items + "More", which opens a sheet with the
  rest of the menu, Change PIN and Log out. Home-screen numbers are tiles with a round icon; filter
  tabs are pills on phones (underlined on computers). Phone status bar is now white to match.
  The order screen's cart bar sits above the tab bar (`--tabbar-h` in globals.css). Styling only.

## Next
After go-live: answer the open questions above, then use it with a few stores first.
