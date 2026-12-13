-- Phase 7: collection schedules → daily collection tasks (pg_cron 06:00 PHT), collector results
-- (collected / partial / not collected), cash on hand, and remittance to admin.
--   private.is_collection_due      — does a store's schedule fall on a date?
--   generate_collection_tasks      — tasks for stores due today (or promised today) that still owe
--   complete_collection_task       — collector's result + payment (cash / GCash) in one transaction
--   record_remittance              — admin counts a staff member's cash: expected vs remitted

---------------------------------------------------------------------------------------------------
-- Schedule
---------------------------------------------------------------------------------------------------
create or replace function private.is_collection_due(p public.partners, p_date date)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_date >= p.collection_anchor_date and case p.collection_frequency
    when 'daily' then true
    when 'every_2_days' then (p_date - p.collection_anchor_date) % 2 = 0
    when 'custom_interval' then (p_date - p.collection_anchor_date) % greatest(p.collection_interval_days, 1) = 0
    when 'weekly' then extract(isodow from p_date)::int = p.collection_weekday
  end;
$$;

-- What a store still owes for collection: ledger balance minus GCash waiting for check (Q9).
create or replace function private.amount_to_collect(p_partner_id uuid)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select sum(amount_centavos) from public.ledger_entries where partner_id = p_partner_id), 0)
       - coalesce((select sum(amount_centavos) from public.payments
                    where partner_id = p_partner_id and status = 'pending_verification'), 0);
$$;
revoke all on function private.is_collection_due(public.partners, date), private.amount_to_collect(uuid) from public;

---------------------------------------------------------------------------------------------------
-- generate_collection_tasks: run by pg_cron every morning; admin may run it again (idempotent).
-- Every store (also paused / pulled out, Q9) whose schedule is due on p_date, or who promised to
-- pay on p_date (Q10), gets one task if it still owes after GCash waiting for check.
---------------------------------------------------------------------------------------------------
create or replace function public.generate_collection_tasks(p_date date default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_date date := coalesce(p_date, public.today_ph());
  v_count integer;
begin
  -- pg_cron has no logged-in user; people must be admin.
  if auth.uid() is not null then
    perform private.require_role('admin');
  end if;

  insert into public.collection_tasks (partner_id, collector_id, task_date, due_amount_centavos)
  select p.id, p.assigned_collector_id, v_date, d.due
  from public.partners p
  cross join lateral (select private.amount_to_collect(p.id) as due) d
  where d.due > 0
    and (
      private.is_collection_due(p, v_date)
      or exists (select 1 from public.collection_tasks t
                  where t.partner_id = p.id and t.promised_date = v_date)
    )
  on conflict (partner_id, task_date) do nothing;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

---------------------------------------------------------------------------------------------------
-- complete_collection_task
--   p_result 'paid':          p_payment {method cash|gcash, amount_centavos, gcash_ref_no, proof_photo_path}
--                             → 'collected' if it covers the amount due, else 'partial'.
--                             If nothing is owed any more, no payment is needed (closes the task).
--   p_result 'not_collected': reason required; 'promised_date' needs a date (a task is made then).
---------------------------------------------------------------------------------------------------
create or replace function public.complete_collection_task(
  p_task_id uuid,
  p_result text,
  p_payment jsonb,
  p_reason public.not_collected_reason,
  p_promised_date date,
  p_notes text,
  p_captured_at timestamptz,
  p_idempotency_key uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role public.user_role := private.require_role('admin', 'staff');
  v_prior jsonb;
  v_task public.collection_tasks;
  v_at timestamptz;
  v_method text := coalesce(p_payment ->> 'method', '');
  v_amount bigint;
  v_ref text;
  v_proof text;
  v_payment public.payments;
  v_status public.collection_task_status;
  v_notes text := nullif(left(trim(coalesce(p_notes, '')), 500), '');
begin
  v_prior := private.idem_claim(p_idempotency_key, 'complete_collection_task');
  if v_prior is not null then return v_prior; end if;

  select * into v_task from public.collection_tasks where id = p_task_id for update;
  if v_task.id is null or (v_role = 'staff' and v_task.collector_id is distinct from auth.uid()) then
    raise exception 'Collection not found' using errcode = 'P0002';
  end if;
  if v_task.status <> 'pending' then
    raise exception 'This collection is already done' using errcode = '22023';
  end if;
  -- Phone time (it matters when the phone was offline), but never in the future.
  v_at := least(coalesce(p_captured_at, now()), now());

  if p_result = 'not_collected' then
    if p_reason is null then
      raise exception 'Choose why it was not collected' using errcode = '22023';
    end if;
    if p_reason = 'promised_date' then
      if p_promised_date is null then
        raise exception 'Choose the date the store promised to pay' using errcode = '22023';
      end if;
      if p_promised_date <= greatest(v_task.task_date, public.today_ph()) or p_promised_date > public.today_ph() + 60 then
        raise exception 'The promised date must be after today and within 60 days' using errcode = '22023';
      end if;
    end if;
    update public.collection_tasks
       set status = 'not_collected', not_collected_reason = p_reason,
           promised_date = case when p_reason = 'promised_date' then p_promised_date end,
           notes = v_notes, completed_at = v_at, completed_by = auth.uid()
     where id = p_task_id;
    v_status := 'not_collected';

  elsif p_result = 'paid' then
    if v_method = '' and private.amount_to_collect(v_task.partner_id) <= 0 then
      -- Already paid some other way (e.g. at delivery or at the office): nothing to collect.
      v_status := 'collected';
    else
      if v_method not in ('cash', 'gcash') then
        raise exception 'Choose cash or GCash' using errcode = '22023';
      end if;
      v_amount := case when (p_payment ->> 'amount_centavos') ~ '^\d{1,12}$'
                       then (p_payment ->> 'amount_centavos')::bigint end;
      if v_amount is null or v_amount <= 0 then
        raise exception 'Enter the amount collected' using errcode = '22023';
      end if;

      if v_method = 'cash' then
        insert into public.payments
          (partner_id, amount_centavos, method, status, source, collection_task_id, collected_by, recorded_by, paid_at, notes)
        values
          (v_task.partner_id, v_amount, 'cash', 'verified', 'collection', p_task_id,
           coalesce(v_task.collector_id, auth.uid()), auth.uid(), v_at, v_notes)
        returning * into v_payment;
        perform private.post_payment(v_payment);
      else
        v_proof := nullif(trim(coalesce(p_payment ->> 'proof_photo_path', '')), '');
        v_ref := private.check_gcash(p_payment ->> 'gcash_ref_no', v_proof, v_task.partner_id, true);
        insert into public.payments
          (partner_id, amount_centavos, method, status, gcash_ref_no, proof_photo_path, source,
           collection_task_id, recorded_by, paid_at, notes)
        values
          (v_task.partner_id, v_amount, 'gcash', 'pending_verification', v_ref, v_proof, 'collection',
           p_task_id, auth.uid(), v_at, v_notes)
        returning * into v_payment;
      end if;
      v_status := case when v_amount >= v_task.due_amount_centavos then 'collected' else 'partial' end;
    end if;

    update public.collection_tasks
       set status = v_status, notes = v_notes, completed_at = v_at, completed_by = auth.uid()
     where id = p_task_id;
  else
    raise exception 'Choose what happened' using errcode = '22023';
  end if;

  return private.idem_save(p_idempotency_key, jsonb_build_object(
    'task_id', p_task_id,
    'status', v_status,
    'payment_id', v_payment.id,
    'receipt_no', v_payment.receipt_no,
    'payment_status', v_payment.status));
end;
$$;

---------------------------------------------------------------------------------------------------
-- record_remittance (Q12): admin counts the cash a staff member hands over. Expected = all their
-- cash payments not yet remitted (deliveries + collections). p_expected_centavos is what the admin
-- saw on screen; if more cash came in meanwhile, the admin must look again. Shortages are kept on
-- the remittance (difference < 0); they never touch a store's balance (the store did pay).
---------------------------------------------------------------------------------------------------
create or replace function public.record_remittance(
  p_staff_id uuid,
  p_expected_centavos bigint,
  p_remitted_centavos bigint,
  p_notes text,
  p_idempotency_key uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role public.user_role := private.require_role('admin');
  v_prior jsonb;
  v_expected bigint;
  v_count integer;
  v_notes text := nullif(left(trim(coalesce(p_notes, '')), 500), '');
  v_remittance public.remittances;
begin
  v_prior := private.idem_claim(p_idempotency_key, 'record_remittance');
  if v_prior is not null then return v_prior; end if;

  if not exists (select 1 from public.profiles where id = p_staff_id) then
    raise exception 'Staff not found' using errcode = 'P0002';
  end if;
  if p_remitted_centavos is null or p_remitted_centavos < 0 then
    raise exception 'Enter the cash you counted' using errcode = '22023';
  end if;
  if p_remitted_centavos > 100000000000 then
    raise exception 'The amount is too big' using errcode = '22023';
  end if;

  -- Lock this person's unremitted cash so a payment saved right now is either in or out.
  perform 1 from public.payments
   where collected_by = p_staff_id and method = 'cash' and remittance_id is null
   for update;
  select coalesce(sum(amount_centavos), 0), count(*) into v_expected, v_count
    from public.payments
   where collected_by = p_staff_id and method = 'cash' and remittance_id is null;

  if v_count = 0 then
    raise exception 'There is no cash to remit' using errcode = '22023';
  end if;
  if p_expected_centavos is distinct from v_expected then
    raise exception 'New cash came in while this page was open. Look at the amount again and save.'
      using errcode = '22023';
  end if;

  insert into public.remittances (staff_id, expected_cash_centavos, remitted_cash_centavos, received_by, notes)
  values (p_staff_id, v_expected, p_remitted_centavos, auth.uid(), v_notes)
  returning * into v_remittance;

  update public.payments set remittance_id = v_remittance.id
   where collected_by = p_staff_id and method = 'cash' and remittance_id is null;

  return private.idem_save(p_idempotency_key, jsonb_build_object(
    'remittance_id', v_remittance.id,
    'expected_cash_centavos', v_expected,
    'remitted_cash_centavos', p_remitted_centavos,
    'difference_centavos', v_remittance.difference_centavos,
    'payment_count', v_count));
end;
$$;

grant execute on function
  public.generate_collection_tasks(date),
  public.complete_collection_task(uuid, text, jsonb, public.not_collected_reason, date, text, timestamptz, uuid),
  public.record_remittance(uuid, bigint, bigint, text, uuid)
to authenticated;

---------------------------------------------------------------------------------------------------
-- 22:00 UTC = 06:00 PHT: today's collection list.
---------------------------------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('lofrost-collection-tasks', '0 22 * * *',
                          'select public.generate_collection_tasks(public.today_ph())');
  else
    raise notice 'pg_cron not available: collection task job not scheduled';
  end if;
end;
$$;
