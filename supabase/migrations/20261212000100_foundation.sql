-- LOFROST — foundation: extensions, private schema, enums, generic helpers.
-- Money is integer centavos (bigint). Business dates are Asia/Manila.

create extension if not exists pgcrypto with schema extensions;

-- Internal helpers live in `private`, which is NOT exposed through the Data API.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

-- Functions are executable by PUBLIC by default in Postgres. Turn that off for everything we
-- create from now on; each function gets explicit grants.
alter default privileges in schema public revoke execute on functions from public;
alter default privileges in schema private revoke execute on functions from public;

---------------------------------------------------------------------------------------------------
-- Enums
---------------------------------------------------------------------------------------------------
create type public.user_role as enum ('admin', 'staff', 'partner');
create type public.partner_status as enum ('active', 'paused', 'pulled_out');
create type public.payment_preference as enum ('cash_on_delivery', 'gcash');
create type public.collection_frequency as enum ('daily', 'every_2_days', 'weekly', 'custom_interval');
create type public.machine_status as enum ('in_warehouse', 'deployed', 'under_repair', 'retired');
create type public.product_category as enum ('premix', 'cones', 'cups', 'toppings', 'other_supplies');
create type public.order_status as enum
  ('pending', 'confirmed', 'packed', 'out_for_delivery', 'delivered', 'cancelled');
create type public.order_source as enum ('partner_app', 'admin_encoded');
create type public.inventory_movement_type as enum ('stock_in', 'order_out', 'order_return', 'adjustment');
create type public.adjustment_reason as enum ('damaged', 'expired', 'count_correction');
create type public.ledger_entry_type as enum ('order_charge', 'payment', 'reversal');
create type public.payment_method as enum ('cash', 'gcash');
create type public.payment_status as enum ('pending_verification', 'verified', 'rejected');
create type public.payment_source as enum ('delivery', 'collection', 'partner_upload', 'office');
create type public.collection_task_status as enum ('pending', 'collected', 'partial', 'not_collected');
create type public.not_collected_reason as enum ('store_closed', 'no_cash', 'promised_date');
create type public.notification_type as enum (
  'order_placed', 'order_confirmed', 'order_out_for_delivery', 'payment_received',
  'balance_reminder', 'gcash_proof_uploaded', 'low_stock', 'remittance_shortage'
);
create type public.sms_status as enum ('queued', 'sent', 'failed');

---------------------------------------------------------------------------------------------------
-- Generic helpers
---------------------------------------------------------------------------------------------------

-- Today's business date in the Philippines.
create or replace function public.today_ph()
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone 'Asia/Manila')::date;
$$;
grant execute on function public.today_ph() to authenticated, service_role;

-- Safe text -> uuid cast (null when malformed). Used by storage path policies.
create or replace function private.try_uuid(p text)
returns uuid
language plpgsql
immutable
set search_path = ''
as $$
begin
  return p::uuid;
exception when invalid_text_representation then
  return null;
end;
$$;
grant execute on function private.try_uuid(text) to authenticated, service_role;

-- Keeps updated_at current on every UPDATE.
create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Blocks UPDATE / DELETE / TRUNCATE on append-only tables (ledger, inventory log, audit log).
create or replace function private.forbid_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception '% is append-only: % is not allowed', tg_table_name, tg_op
    using errcode = 'P0001';
end;
$$;
