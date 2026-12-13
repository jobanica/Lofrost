# LOFROST — Project rules for Claude Code

LOFROST places soft-serve machines in partner stores in Davao (no deposit, no rental). Partners
order consumables through this app; LOFROST delivers and collects payment (cash or GCash).
Full spec lives in the original brief; schema in `docs/SCHEMA.md`; status in `PROGRESS.md`.

## Stack
- Next.js (App Router) + TypeScript + Tailwind, mobile-first installable PWA
- Supabase: Postgres, Auth, Storage, RLS, pg_cron. Deploy on Vercel.
- Timezone **Asia/Manila** for every business date (`public.today_ph()` in SQL). Currency **PHP**.

## Hard rules
1. **One phase at a time.** Finish the phase, update `PROGRESS.md`, then stop and wait for review.
2. **No features beyond the spec.** If something is unclear, ask first.
3. **All DB changes via migration files** in `supabase/migrations/` — never edit the DB by hand.
   Never edit a migration that has already been applied; add a new one.
4. **Money = integer centavos** (`bigint`, `_centavos` suffix; TS `number` integer). Never floats
   for money. Format only at the UI edge: `₱1,234.00`.
5. **Balances are derived, never stored.** Partner balance = sum of `ledger_entries`.
   Stock on hand = sum of `inventory_movements`. No editable balance/stock columns.
6. **Stock changes and ledger entries happen only inside Postgres functions** (`SECURITY DEFINER`,
   `set search_path = ''`, role check first, one transaction). Client code never inserts into
   money/stock tables. `ledger_entries`, `inventory_movements`, `audit_log` are append-only.
7. **Prices are computed server-side** (special price → selling price). Never trust client totals.
8. **Idempotent submits:** every mutating RPC takes a client-generated `p_idempotency_key`;
   buttons disable on submit.
9. **RLS on every table.** Partners see only their own data; staff only assigned partners/tasks.
   Cost prices live in admin-only tables (`product_costs`, `order_item_costs`).
10. **Audit:** every money/inventory table has the audit trigger (who, what, when, before/after).
11. GCash payments reduce the balance only after admin verification; GCash ref nos are unique.
12. `credit_limit_centavos` exists but is **never enforced** in v1.
13. Never expose the Supabase service-role key to the browser; admin-only Auth actions
    (create user, reset PIN) run in server routes.

## UI rules
- Mobile-first, big tap targets (≥ 48px), works on cheap Android phones and slow data.
- Simple English labels Filipino store owners understand ("Place order", "Balance", "Pay with GCash").
- Compress photos client-side before upload (max ~1200px, ~200KB).
- Rider/collector screens must work offline (queued actions, synced with idempotency keys).

## Conventions
- Mobile numbers stored E.164 `+639XXXXXXXXX`; accept `09XXXXXXXXX` in inputs.
- SQL: snake_case; enums for fixed states; `timestamptz` for instants, `date` for business days.
- Tests required for money logic and RLS (Phase 10 at the latest; add earlier where cheap).
- Commit messages: short imperative summary + body describing why.

## Commands
- `npm test` (unit) · `npm run test:db` (migrations + seed + pgTAP, throwaway Postgres) ·
  `npm run typecheck` · `npm run lint` · `npm run build`
- Run `npm run test:db` after every migration change; add pgTAP tests in `supabase/tests/database/`.
  It also runs `supabase/tests/concurrency/concurrency.sh` (two sessions racing on the same action).
- `npm run perf:db` — simulates a year (300 stores, 8 staff; `STORES`/`STAFF`/`DAYS` to change)
  and times every screen's queries as the real role; fails if one is over its budget. Run it
  after changing RLS, reports or a hot function.
- New SQL functions: Postgres lets PUBLIC run them by default. Always
  `revoke execute … from public, anon` and grant to `authenticated` / `service_role` explicitly
  (test 013 checks). New admin-editable columns need a column `grant update (…)`.

## Framework notes
- Next.js 16: middleware is `src/proxy.ts`; read `node_modules/next/dist/docs/` before using
  unfamiliar APIs (see `AGENTS.md`). Cache Components is off on purpose.
- Auth: password = HMAC(PIN_PEPPER, mobile:PIN) — see `src/lib/auth/credentials.ts`.
  Role checks: `requireRole()` in layouts/actions, and RLS in Postgres (the real boundary).
- Service-role client (`src/lib/supabase/admin.ts`) only for the Auth admin API, lockout
  functions and the notification dispatcher (`src/lib/notifications/dispatch.ts`: push / SMS);
  DB writes use the user's own client so RLS + audit see the real actor.
- Notifications are made by DB triggers (never by client code); push/SMS are sent after the
  action via `sendNotificationsSoon()` and by the daily cron route `/api/cron/notifications`.
- Offline (rider/collector): `src/lib/offline/*` keeps the action + photos in IndexedDB and
  sends them to `/api/staff/sync` (same idempotency key). Service worker: `public/sw.js`
  (bump the cache names when changing what it stores).
