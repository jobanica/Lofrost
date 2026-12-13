-- Minimal stand-in for the Supabase platform objects our migrations depend on.
-- ONLY for `scripts/test-db-local.sh` (plain Postgres, no Docker). Never apply to a real project.

create role anon nologin noinherit;
create role authenticated nologin noinherit;
create role service_role nologin noinherit bypassrls;
create role supabase_storage_admin nologin;

create schema extensions;
create schema auth;
create schema storage;
grant usage on schema extensions, auth, storage, public to anon, authenticated, service_role;

-- What a new Supabase project gives on objects its migrations create in public (checked on the
-- live project, Dec 2026): service_role only REFERENCES / TRIGGER / TRUNCATE on tables; anon and
-- authenticated nothing; functions only the global PUBLIC execute. So every grant the app needs
-- must be written in a migration. (Older projects granted everything to all three roles; the
-- migrations revoke what they don't want, so they work there too.)
alter default privileges in schema public grant references, trigger, truncate on tables to service_role;

create table auth.users (
  id          uuid primary key,
  email       text unique,
  created_at  timestamptz not null default now()
);

create function auth.uid() returns uuid language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'
  )::uuid;
$$;

create function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb;
$$;

grant execute on function auth.uid(), auth.jwt() to anon, authenticated, service_role;

create table storage.buckets (
  id                  text primary key,
  name                text not null unique,
  public              boolean default false,
  file_size_limit     bigint,
  allowed_mime_types  text[],
  created_at          timestamptz default now()
);

create table storage.objects (
  id          uuid primary key default gen_random_uuid(),
  bucket_id   text references storage.buckets (id),
  name        text not null,
  owner       uuid,
  created_at  timestamptz default now(),
  unique (bucket_id, name)
);
alter table storage.objects enable row level security;
grant select, insert, update, delete on storage.objects to authenticated, service_role;
grant select on storage.buckets to authenticated, service_role;

create function storage.foldername(name text) returns text[] language plpgsql immutable as $$
declare
  _parts text[];
begin
  select string_to_array(name, '/') into _parts;
  return _parts[1:array_length(_parts, 1) - 1];
end;
$$;
grant execute on function storage.foldername(text) to anon, authenticated, service_role;
