-- Phase 6: payments outside deliveries, GCash verification, ledger reversals, statement of account.
--   record_payment        — admin records cash / GCash received at the office; partner sends GCash
--   verify_gcash_payment  — admin: pending → verified, posts the ledger credit
--   reject_gcash_payment  — admin: pending → rejected (reason), nothing posted
--   reverse_ledger_entry  — admin: fixes a mistake with an opposite entry (Q3), reason required
--   get_statement         — opening balance, entries with running balance, closing balance
-- Balances stay derived: partner balance = sum(ledger_entries.amount_centavos).

---------------------------------------------------------------------------------------------------
-- Helpers
---------------------------------------------------------------------------------------------------

-- Cleans + checks a GCash reference (and screenshot folder); returns the normalised reference.
create or replace function private.check_gcash(
  p_ref text,
  p_proof_path text,
  p_partner_id uuid,
  p_proof_required boolean
)
returns text
language plpgsql
stable
set search_path = ''
as $$
declare
  v_ref text := upper(regexp_replace(coalesce(p_ref, ''), '[\s-]', '', 'g'));
begin
  if v_ref !~ '^[0-9A-Z]{6,30}$' then
    raise exception 'Enter the GCash reference number' using errcode = '22023';
  end if;
  if p_proof_path is null then
    if p_proof_required then
      raise exception 'Add the GCash screenshot' using errcode = '22023';
    end if;
  elsif split_part(p_proof_path, '/', 1) <> p_partner_id::text then
    raise exception 'The GCash screenshot is not for this store' using errcode = '22023';
  end if;
  if exists (select 1 from public.payments where gcash_ref_no = v_ref and status <> 'rejected') then
    raise exception 'This GCash reference number was already used' using errcode = '22023';
  end if;
  return v_ref;
end;
$$;

-- Posts the ledger credit for a verified payment, dated the day it was paid (Manila).
create or replace function private.post_payment(p_payment public.payments)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id bigint;
begin
  insert into public.ledger_entries (partner_id, entry_type, amount_centavos, entry_date, payment_id, description, created_by)
  values (
    p_payment.partner_id, 'payment', -p_payment.amount_centavos,
    (p_payment.paid_at at time zone 'Asia/Manila')::date, p_payment.id,
    case p_payment.method
      when 'cash' then 'Cash payment ' || p_payment.receipt_no
      else 'GCash payment ' || p_payment.receipt_no || ' (ref ' || p_payment.gcash_ref_no || ')'
    end,
    auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function private.check_gcash(text, text, uuid, boolean), private.post_payment(public.payments) from public;

---------------------------------------------------------------------------------------------------
-- record_payment
--   Partner: GCash only, for their own store, screenshot required → waits for admin check.
--   Admin:   cash or GCash received at the office, on the day given (default today). Admin is the
--            one who checks GCash, so what admin records counts at once (screenshot optional).
---------------------------------------------------------------------------------------------------
create or replace function public.record_payment(
  p_partner_id uuid,
  p_method public.payment_method,
  p_amount_centavos bigint,
  p_gcash_ref_no text,
  p_proof_photo_path text,
  p_paid_on date,
  p_notes text,
  p_idempotency_key uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role public.user_role := private.require_role('admin', 'partner');
  v_prior jsonb;
  v_partner uuid;
  v_ref text;
  v_proof text := nullif(trim(coalesce(p_proof_photo_path, '')), '');
  v_notes text := nullif(left(trim(coalesce(p_notes, '')), 500), '');
  v_paid_at timestamptz;
  v_payment public.payments;
begin
  v_prior := private.idem_claim(p_idempotency_key, 'record_payment');
  if v_prior is not null then return v_prior; end if;

  if v_role = 'partner' then
    v_partner := private.my_partner_id();
    if v_partner is null or (p_partner_id is not null and p_partner_id <> v_partner) then
      raise exception 'Store not found' using errcode = 'P0002';
    end if;
    if p_method is distinct from 'gcash' then
      raise exception 'Only GCash payments can be sent from the app' using errcode = '22023';
    end if;
  else
    select id into v_partner from public.partners where id = p_partner_id;
    if v_partner is null then
      raise exception 'Store not found' using errcode = 'P0002';
    end if;
    if p_method is null then
      raise exception 'Choose cash or GCash' using errcode = '22023';
    end if;
  end if;

  if p_amount_centavos is null or p_amount_centavos <= 0 then
    raise exception 'Enter the amount paid' using errcode = '22023';
  end if;
  if p_amount_centavos > 100000000000 then
    raise exception 'The amount is too big' using errcode = '22023';
  end if;

  -- When: partner = now. Admin = the day picked (today → now; earlier day → noon of that day).
  if v_role = 'partner' or p_paid_on is null or p_paid_on = public.today_ph() then
    v_paid_at := now();
  elsif p_paid_on > public.today_ph() then
    raise exception 'The payment date cannot be in the future' using errcode = '22023';
  else
    v_paid_at := (p_paid_on + time '12:00') at time zone 'Asia/Manila';
  end if;

  if p_method = 'gcash' then
    v_ref := private.check_gcash(p_gcash_ref_no, v_proof, v_partner, v_role = 'partner');
  end if;

  insert into public.payments
    (partner_id, amount_centavos, method, status, gcash_ref_no, proof_photo_path, source,
     collected_by, recorded_by, paid_at, verified_by, verified_at, notes)
  values (
    v_partner, p_amount_centavos, p_method,
    case when v_role = 'admin' then 'verified' else 'pending_verification' end::public.payment_status,
    v_ref, case when p_method = 'gcash' then v_proof end,
    case when v_role = 'admin' then 'office' else 'partner_upload' end::public.payment_source,
    null,               -- office cash is already with the office: nothing for a collector to remit
    auth.uid(), v_paid_at,
    case when v_role = 'admin' and p_method = 'gcash' then auth.uid() end,
    case when v_role = 'admin' and p_method = 'gcash' then now() end,
    v_notes)
  returning * into v_payment;

  if v_payment.status = 'verified' then
    perform private.post_payment(v_payment);
  end if;

  return private.idem_save(p_idempotency_key, jsonb_build_object(
    'payment_id', v_payment.id,
    'receipt_no', v_payment.receipt_no,
    'status', v_payment.status));
end;
$$;

---------------------------------------------------------------------------------------------------
-- GCash check by admin
---------------------------------------------------------------------------------------------------
create or replace function private.lock_pending_gcash(p_payment_id uuid)
returns public.payments
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.payments;
begin
  select * into v from public.payments where id = p_payment_id for update;
  if v.id is null then
    raise exception 'Payment not found' using errcode = 'P0002';
  end if;
  if v.method <> 'gcash' or v.status <> 'pending_verification' then
    raise exception 'Payment % is already %, so this cannot be done.', v.receipt_no,
      case v.status when 'verified' then 'received' else v.status::text end
      using errcode = '22023';
  end if;
  return v;
end;
$$;
revoke all on function private.lock_pending_gcash(uuid) from public;

create or replace function public.verify_gcash_payment(p_payment_id uuid, p_idempotency_key uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role public.user_role := private.require_role('admin');
  v_prior jsonb;
  v public.payments;
begin
  v_prior := private.idem_claim(p_idempotency_key, 'verify_gcash_payment');
  if v_prior is not null then return v_prior; end if;

  v := private.lock_pending_gcash(p_payment_id);
  update public.payments
     set status = 'verified', verified_by = auth.uid(), verified_at = now()
   where id = p_payment_id
  returning * into v;
  perform private.post_payment(v);

  return private.idem_save(p_idempotency_key, jsonb_build_object(
    'payment_id', v.id, 'receipt_no', v.receipt_no, 'status', v.status));
end;
$$;

create or replace function public.reject_gcash_payment(p_payment_id uuid, p_reason text, p_idempotency_key uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role public.user_role := private.require_role('admin');
  v_prior jsonb;
  v_reason text := left(trim(coalesce(p_reason, '')), 300);
  v public.payments;
begin
  v_prior := private.idem_claim(p_idempotency_key, 'reject_gcash_payment');
  if v_prior is not null then return v_prior; end if;

  if v_reason = '' then
    raise exception 'Enter the reason, so the store knows what to fix' using errcode = '22023';
  end if;
  v := private.lock_pending_gcash(p_payment_id);
  update public.payments
     set status = 'rejected', rejection_reason = v_reason
   where id = p_payment_id
  returning * into v;

  return private.idem_save(p_idempotency_key, jsonb_build_object(
    'payment_id', v.id, 'receipt_no', v.receipt_no, 'status', v.status));
end;
$$;

---------------------------------------------------------------------------------------------------
-- reverse_ledger_entry (Q3): the ledger is append-only, so a mistake is cancelled by an equal and
-- opposite entry dated today. Each entry can be reversed once; a reversal cannot be reversed.
---------------------------------------------------------------------------------------------------
create or replace function public.reverse_ledger_entry(p_entry_id bigint, p_reason text, p_idempotency_key uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role public.user_role := private.require_role('admin');
  v_prior jsonb;
  v_reason text := left(trim(coalesce(p_reason, '')), 300);
  v public.ledger_entries;
  v_id bigint;
begin
  v_prior := private.idem_claim(p_idempotency_key, 'reverse_ledger_entry');
  if v_prior is not null then return v_prior; end if;

  if v_reason = '' then
    raise exception 'Enter the reason for the correction' using errcode = '22023';
  end if;
  -- Serialise reversals of one partner's ledger (the entry itself is never updated).
  select * into v from public.ledger_entries where id = p_entry_id;
  if v.id is null then
    raise exception 'Entry not found' using errcode = 'P0002';
  end if;
  perform 1 from public.partners where id = v.partner_id for update;
  if v.entry_type = 'reversal' then
    raise exception 'A correction cannot be reversed' using errcode = '22023';
  end if;
  if exists (select 1 from public.ledger_entries where reverses_entry_id = v.id) then
    raise exception 'This entry was already reversed' using errcode = '22023';
  end if;

  insert into public.ledger_entries (partner_id, entry_type, amount_centavos, entry_date, reverses_entry_id, description, created_by)
  values (v.partner_id, 'reversal', -v.amount_centavos, public.today_ph(), v.id,
          'Correction of ' || v.description || ': ' || v_reason, auth.uid())
  returning id into v_id;

  return private.idem_save(p_idempotency_key, jsonb_build_object(
    'entry_id', v_id, 'reverses_entry_id', v.id, 'amount_centavos', -v.amount_centavos));
end;
$$;

---------------------------------------------------------------------------------------------------
-- get_statement: admin any store, partner own store. Opening balance = everything before p_from.
---------------------------------------------------------------------------------------------------
create or replace function public.get_statement(p_partner_id uuid, p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_role public.user_role := private.require_role('admin', 'partner');
  v_partner public.partners;
  v_opening bigint;
  v_entries jsonb;
begin
  select * into v_partner from public.partners where id = p_partner_id;
  if v_partner.id is null or (v_role = 'partner' and v_partner.id is distinct from private.my_partner_id()) then
    raise exception 'Store not found' using errcode = 'P0002';
  end if;
  if p_from is null or p_to is null or p_from > p_to then
    raise exception 'Choose a start date on or before the end date' using errcode = '22023';
  end if;

  select coalesce(sum(amount_centavos), 0) into v_opening
    from public.ledger_entries where partner_id = p_partner_id and entry_date < p_from;

  select coalesce(jsonb_agg(row_to_json(e) order by e.entry_date, e.id), '[]'::jsonb) into v_entries
  from (
    select
      l.id, l.entry_date, l.entry_type, l.description, l.amount_centavos,
      v_opening + sum(l.amount_centavos) over (order by l.entry_date, l.id) as balance_centavos,
      l.order_id, o.order_no, l.payment_id, py.receipt_no, l.reverses_entry_id,
      exists (select 1 from public.ledger_entries r where r.reverses_entry_id = l.id) as reversed
    from public.ledger_entries l
    left join public.orders o on o.id = l.order_id
    left join public.payments py on py.id = l.payment_id
    where l.partner_id = p_partner_id and l.entry_date between p_from and p_to
  ) e;

  return jsonb_build_object(
    'partner_id', v_partner.id,
    'store_name', v_partner.store_name,
    'owner_name', v_partner.owner_name,
    'address', v_partner.address,
    'barangay', v_partner.barangay,
    'mobile', v_partner.mobile,
    'from', p_from,
    'to', p_to,
    'opening_centavos', v_opening,
    'charges_centavos', coalesce((select sum((x ->> 'amount_centavos')::bigint) from jsonb_array_elements(v_entries) x
                                  where (x ->> 'amount_centavos')::bigint > 0), 0),
    'credits_centavos', coalesce((select -sum((x ->> 'amount_centavos')::bigint) from jsonb_array_elements(v_entries) x
                                  where (x ->> 'amount_centavos')::bigint < 0), 0),
    'closing_centavos', v_opening + coalesce((select sum((x ->> 'amount_centavos')::bigint) from jsonb_array_elements(v_entries) x), 0),
    'pending_gcash_centavos', coalesce((select sum(amount_centavos) from public.payments
                                        where partner_id = p_partner_id and status = 'pending_verification'), 0),
    'entries', v_entries,
    'generated_at', now());
end;
$$;

grant execute on function
  public.record_payment(uuid, public.payment_method, bigint, text, text, date, text, uuid),
  public.verify_gcash_payment(uuid, uuid),
  public.reject_gcash_payment(uuid, text, uuid),
  public.reverse_ledger_entry(bigint, text, uuid),
  public.get_statement(uuid, date, date)
to authenticated;
