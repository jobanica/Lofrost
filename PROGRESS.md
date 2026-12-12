# LOFROST — Progress

## Current status
**Phase 1 — done, waiting for owner review.** Next: Phase 2 (partners, machines, products/pricing
admin CRUD) after approval.

## Phases
| # | Phase | Status |
|---|---|---|
| 1 | Project setup, Supabase schema + migrations, RLS, auth (phone + PIN) & roles, seed data | **Done — in review** |
| 2 | Partners, machines, products/pricing (admin CRUD) | Not started |
| 3 | Partner ordering app (catalog, cart, order again, order status) | Not started |
| 4 | Inventory + movement log | Not started |
| 5 | Order confirmation, packing, rider delivery screen with payment capture | Not started |
| 6 | Ledger, payments, GCash verification, statement of account | Not started |
| 7 | Collection schedules, auto-generated tasks, collector screen, remittance | Not started |
| 8 | Dashboard + reports + CSV export | Not started |
| 9 | Notifications, PWA install, offline queue | Not started |
| 10 | Hardening: tests for money logic, RLS tests, performance, audit review | Not started |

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

## Open questions for the owner
_(none blocking Phase 2)_

## Next (Phase 2, after approval)
Admin screens for partners (incl. linking a partner login, collection schedule, collector, route,
GPS pin, store photo), routes, machines (assign / pull out / maintenance log), products (photo,
prices, cost, active toggle), per-partner special prices.
