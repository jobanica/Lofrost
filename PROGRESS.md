# LOFROST — Progress

## Current status
**Phase 4 — done, waiting for owner review.** Next: Phase 5 (order confirmation, packing, rider delivery) after approval.

## Phases
| # | Phase | Status |
|---|---|---|
| 1 | Project setup, Supabase schema + migrations, RLS, auth (phone + PIN) & roles, seed data | Done (approved) |
| 2 | Partners, machines, products/pricing (admin CRUD) | Done (approved) |
| 3 | Partner ordering app (catalog, cart, order again, order status) | Done (approved) |
| 4 | Inventory + movement log | **Done — in review** |
| 5 | Order confirmation, packing, rider delivery screen with payment capture | Not started |
| 6 | Ledger, payments, GCash verification, statement of account | Not started |
| 7 | Collection schedules, auto-generated tasks, collector screen, remittance | Not started |
| 8 | Dashboard + reports + CSV export | Not started |
| 9 | Notifications, PWA install, offline queue | Not started |
| 10 | Hardening: tests for money logic, RLS tests, performance, audit review | Not started |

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

## Open questions for the owner
_(none blocking Phase 5)_
- Removing/replacing a photo does not delete the old file from storage (small, harmless; can be
  cleaned up later if wanted).

## Next (Phase 5, after approval)
Admin confirms and packs orders and assigns a rider + delivery date; "Out for delivery" deducts
stock (blocked if not enough) and snapshots cost; rider's daily list grouped by route/barangay;
delivery proof (photo, receiver, time, GPS) with payment capture (cash full/partial, GCash ref +
screenshot, or unpaid); admin edits/cancels per §14 Q4–Q5.
