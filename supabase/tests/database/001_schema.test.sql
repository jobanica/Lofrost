-- Schema guarantees: RLS everywhere, append-only logs, money constraints, privileges.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(27);

-- Every public table has RLS enabled.
select is(
  (select count(*) from pg_tables where schemaname = 'public' and not rowsecurity),
  0::bigint,
  'RLS is enabled on every public table'
);

-- anon has no privileges on any public table.
select is(
  (select count(*) from information_schema.role_table_grants
    where grantee = 'anon' and table_schema = 'public'),
  0::bigint,
  'anon has no table privileges in public'
);

-- authenticated can never write money/stock/audit tables directly.
select ok(not has_table_privilege('authenticated', 'public.ledger_entries', 'INSERT'), 'no direct INSERT on ledger_entries');
select ok(not has_table_privilege('authenticated', 'public.payments', 'INSERT'), 'no direct INSERT on payments');
select ok(not has_table_privilege('authenticated', 'public.payments', 'UPDATE'), 'no direct UPDATE on payments');
select ok(not has_table_privilege('authenticated', 'public.inventory_movements', 'INSERT'), 'no direct INSERT on inventory_movements');
select ok(not has_table_privilege('authenticated', 'public.orders', 'INSERT'), 'no direct INSERT on orders');
select ok(not has_table_privilege('authenticated', 'public.audit_log', 'INSERT'), 'no direct INSERT on audit_log');
select ok(not has_table_privilege('authenticated', 'public.idempotency_keys', 'SELECT'), 'no access to idempotency_keys');
select ok(not has_table_privilege('authenticated', 'public.auth_login_attempts', 'SELECT'), 'no access to auth_login_attempts');
select ok(not has_function_privilege('authenticated', 'public.auth_record_login_result(text, boolean)', 'EXECUTE'),
  'lockout functions are service-role only');
select ok(not has_function_privilege('anon', 'public.get_partner_balances(uuid)', 'EXECUTE'),
  'anon cannot call get_partner_balances');

-- Fixtures (run as postgres).
insert into auth.users (id, email) values ('a0000000-0000-4000-8000-00000000000a', 'admin@test');
insert into public.profiles (id, role, full_name, mobile)
values ('a0000000-0000-4000-8000-00000000000a', 'admin', 'Admin', '+639170000001');

insert into public.orders (id, partner_id, source, placed_by, total_centavos)
values ('50000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001',
        'admin_encoded', 'a0000000-0000-4000-8000-00000000000a', 38000);

-- Ledger: append-only + shape checks.
insert into public.ledger_entries (partner_id, entry_type, amount_centavos, entry_date, order_id, description)
values ('30000000-0000-4000-8000-000000000001', 'order_charge', 38000, '2026-12-12',
        '50000000-0000-4000-8000-000000000001', 'Order test');

select throws_ok(
  $$update public.ledger_entries set amount_centavos = 1$$,
  'P0001', null, 'ledger_entries cannot be updated'
);
select throws_ok(
  $$delete from public.ledger_entries$$,
  'P0001', null, 'ledger_entries cannot be deleted'
);
select throws_ok(
  $$truncate public.ledger_entries$$,
  'P0001', null, 'ledger_entries cannot be truncated'
);
select throws_ok(
  $$insert into public.ledger_entries (partner_id, entry_type, amount_centavos, entry_date, order_id, description)
    values ('30000000-0000-4000-8000-000000000001', 'order_charge', -100, '2026-12-12',
            '50000000-0000-4000-8000-000000000001', 'neg charge')$$,
  '23514', null, 'an order charge must be positive'
);
select throws_ok(
  $$insert into public.ledger_entries (partner_id, entry_type, amount_centavos, entry_date, order_id, description)
    values ('30000000-0000-4000-8000-000000000001', 'order_charge', 100, '2026-12-12',
            '50000000-0000-4000-8000-000000000001', 'second charge')$$,
  '23505', null, 'only one charge per order'
);

-- Inventory log: append-only, adjustment needs a reason.
select throws_ok(
  $$insert into public.inventory_movements (product_id, movement_type, qty_change, balance_after)
    values ('20000000-0000-4000-8000-000000000001', 'adjustment', -1, -1)$$,
  '23514', null, 'stock adjustment requires a reason'
);
insert into public.inventory_movements (product_id, movement_type, qty_change, balance_after, adjustment_reason)
values ('20000000-0000-4000-8000-000000000001', 'adjustment', 5, 5, 'count_correction');
select throws_ok(
  $$delete from public.inventory_movements$$,
  'P0001', null, 'inventory_movements cannot be deleted'
);

-- Payments: GCash ref unique (except rejected), cash is always verified.
insert into public.payments (partner_id, amount_centavos, method, status, gcash_ref_no, source, recorded_by, paid_at)
values ('30000000-0000-4000-8000-000000000001', 10000, 'gcash', 'pending_verification', '1234567890123',
        'partner_upload', 'a0000000-0000-4000-8000-00000000000a', now());
select throws_ok(
  $$insert into public.payments (partner_id, amount_centavos, method, status, gcash_ref_no, source, recorded_by, paid_at)
    values ('30000000-0000-4000-8000-000000000002', 5000, 'gcash', 'pending_verification', '1234567890123',
            'partner_upload', 'a0000000-0000-4000-8000-00000000000a', now())$$,
  '23505', null, 'the same GCash reference cannot be used twice'
);
update public.payments set status = 'rejected', rejection_reason = 'typo' where gcash_ref_no = '1234567890123';
select lives_ok(
  $$insert into public.payments (partner_id, amount_centavos, method, status, gcash_ref_no, source, recorded_by, paid_at)
    values ('30000000-0000-4000-8000-000000000001', 10000, 'gcash', 'pending_verification', '1234567890123',
            'partner_upload', 'a0000000-0000-4000-8000-00000000000a', now())$$,
  'a rejected GCash reference can be re-submitted'
);
select throws_ok(
  $$insert into public.payments (partner_id, amount_centavos, method, status, source, recorded_by, paid_at)
    values ('30000000-0000-4000-8000-000000000001', 5000, 'cash', 'pending_verification',
            'office', 'a0000000-0000-4000-8000-00000000000a', now())$$,
  '23514', null, 'cash payments are always verified'
);
select throws_ok(
  $$insert into public.payments (partner_id, amount_centavos, method, status, source, recorded_by, paid_at)
    values ('30000000-0000-4000-8000-000000000001', 0, 'cash', 'verified',
            'office', 'a0000000-0000-4000-8000-00000000000a', now())$$,
  '23514', null, 'payment amount must be positive'
);

-- Partner collection schedule shape.
select throws_ok(
  $$insert into public.partners (store_name, owner_name, collection_frequency)
    values ('X', 'Y', 'weekly')$$,
  '23514', null, 'weekly schedule requires a weekday'
);
select throws_ok(
  $$insert into public.partners (store_name, owner_name, collection_frequency)
    values ('X', 'Y', 'custom_interval')$$,
  '23514', null, 'custom schedule requires an interval'
);

-- Generated money columns.
insert into public.order_items (order_id, product_id, product_name, unit, qty, unit_price_centavos)
values ('50000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000004', 'Cone', 'box', 3, 22500);
select is(
  (select line_total_centavos from public.order_items where order_id = '50000000-0000-4000-8000-000000000001'),
  67500::bigint,
  'line total = qty x unit price, in centavos'
);

-- Audit trail captured the money changes above.
select ok(
  (select count(*) from public.audit_log where table_name = 'payments' and action = 'UPDATE') >= 1,
  'payment status change is in the audit log with before/after'
);

select * from finish();
rollback;
