# LOFROST

Supply ordering, delivery and collections for LOFROST soft-serve partner stores (Davao, PH).
Next.js (App Router) + Supabase. Project rules: `CLAUDE.md`. Schema: `docs/SCHEMA.md`.
Status: `PROGRESS.md`.

## Local development
Requires Node 20.9+ and Docker (for the local Supabase stack).

```bash
npm install
```

```bash
npx supabase start
```

```bash
npx supabase db reset
```

Copy `.env.example` to `.env.local` and fill it in: the URL and keys come from `npx supabase status`;
generate `PIN_PEPPER` with `openssl rand -hex 32`. Then create sample logins (all PINs `123456`):

```bash
npm run seed:users
```

```bash
npm run dev
```

Sample logins: admin `0917 000 0001`, staff `0917 000 0002` / `0917 000 0003`,
partners `0917 111 0001` / `0917 111 0002`.

## Tests
```bash
npm test
```

```bash
npm run test:db
```

`test:db` runs all migrations, the seed and the pgTAP tests on a throwaway Postgres (needs the
`pg_cron` and `pgtap` extensions installed; no Docker). With the Supabase stack running you can
instead use `npx supabase test db`.

## Production setup (Supabase + Vercel)
1. Create the Supabase project, then link it and push migrations: `npx supabase link`, then `npx supabase db push`.
2. In Supabase Auth settings: turn **off** "Allow new users to sign up"; keep the Email provider on
   with "Confirm email" **off**; turn **off** leaked-password protection (passwords are derived).
3. Enable the `pg_cron` extension (the cron migration schedules jobs when it is available).
4. In Vercel set the env vars from `.env.example` (`PIN_PEPPER` must never change afterwards).
   New Supabase projects give the server key no table access by default; migration `…001600`
   grants it the `profiles` read/insert that `user:create` needs. Do not load `seed.sql` (test data).
5. Create the first admin: `npm run user:create -- --role admin --name "Owner" --mobile 09XXXXXXXXX --pin 123456`.
