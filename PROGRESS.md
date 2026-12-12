# LOFROST — Progress

## Current status
**Phase 1 — waiting for schema approval.** Draft schema is in `docs/SCHEMA.md` (section 14 has
open questions). No migrations or app code written yet.

## Phases
| # | Phase | Status |
|---|---|---|
| 1 | Project setup, Supabase schema + migrations, RLS, auth (phone + PIN) & roles, seed data | Schema drafted — awaiting approval |
| 2 | Partners, machines, products/pricing (admin CRUD) | Not started |
| 3 | Partner ordering app (catalog, cart, order again, order status) | Not started |
| 4 | Inventory + movement log | Not started |
| 5 | Order confirmation, packing, rider delivery screen with payment capture | Not started |
| 6 | Ledger, payments, GCash verification, statement of account | Not started |
| 7 | Collection schedules, auto-generated tasks, collector screen, remittance | Not started |
| 8 | Dashboard + reports + CSV export | Not started |
| 9 | Notifications, PWA install, offline queue | Not started |
| 10 | Hardening: tests for money logic, RLS tests, performance, audit review | Not started |

## Done
- `docs/SCHEMA.md` — full proposed schema, functions plan, RLS matrix, storage, cron jobs
- `CLAUDE.md` — project rules

## Next (after approval)
1. Scaffold Next.js + TypeScript + Tailwind app; Supabase client setup (`@supabase/ssr`)
2. Supabase migrations: enums, tables, constraints, indexes, views, RLS helpers + policies,
   audit trigger, append-only guards, storage buckets, pg_cron jobs
3. Auth: mobile + PIN login route with lockout, admin create-user / reset-PIN routes, change PIN
4. Role-based routing shells (admin / staff / partner)
5. Seed data (admin, staff, sample partners, products, routes)

## Decisions log
_(filled in as open questions are answered)_
