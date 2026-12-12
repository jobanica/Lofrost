# LOFROST — Progress

## Current status
**Phase 2 — done, waiting for owner review.** Next: Phase 3 (partner ordering app) after approval.

## Phases
| # | Phase | Status |
|---|---|---|
| 1 | Project setup, Supabase schema + migrations, RLS, auth (phone + PIN) & roles, seed data | Done (approved) |
| 2 | Partners, machines, products/pricing (admin CRUD) | **Done — in review** |
| 3 | Partner ordering app (catalog, cart, order again, order status) | Not started |
| 4 | Inventory + movement log | Not started |
| 5 | Order confirmation, packing, rider delivery screen with payment capture | Not started |
| 6 | Ledger, payments, GCash verification, statement of account | Not started |
| 7 | Collection schedules, auto-generated tasks, collector screen, remittance | Not started |
| 8 | Dashboard + reports + CSV export | Not started |
| 9 | Notifications, PWA install, offline queue | Not started |
| 10 | Hardening: tests for money logic, RLS tests, performance, audit review | Not started |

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

## Open questions for the owner
_(none blocking Phase 3)_
- Removing/replacing a photo does not delete the old file from storage (small, harmless; can be
  cleaned up later if wanted).

## Next (Phase 3, after approval)
Partner ordering app: catalog with their prices (special price first), cart, place order (prices
computed in Postgres), "order again", order status list, cancel while pending.
