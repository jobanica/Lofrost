#!/usr/bin/env bash
# Phase 10: two phones (or a phone and the office) doing the same thing at the same moment.
# Each case starts session A, which does its action and then holds its transaction open for a
# moment; session B starts while A is still open and does the competing action. Postgres must
# make B wait and then do the right thing. Uses real, committed data, so it runs on a throwaway
# database only (scripts/test-db-local.sh runs it after the pgTAP tests).
#
# Needs: PSQL (path to psql) and PGHOST / PGPORT / PGUSER / PGDATABASE in the environment.
set -uo pipefail

PSQL="${PSQL:-psql}"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
PASS=0
FAIL=0

q() { "$PSQL" -X -q -A -t -v ON_ERROR_STOP=1 -c "$1"; }
check() { # name, condition result ("t" = pass), detail
  if [ "$2" = "t" ]; then PASS=$((PASS + 1)); echo "ok   $1"; else FAIL=$((FAIL + 1)); echo "FAIL $1  ($3)"; fi
}
# as_user <uuid> <sql> <seconds to hold the transaction open>  → prints the result or the error
as_user() {
  "$PSQL" -X -q -A -t -v ON_ERROR_STOP=1 2>&1 <<SQL
begin;
set local role authenticated;
set local request.jwt.claims to '{"sub":"$1","role":"authenticated"}';
select $2;
select pg_sleep($3);
commit;
SQL
}
# race <sqlA> <userA> <sqlB> <userB> → A holds 1.5 s; B starts 0.4 s after A. Results in $WORK/a, $WORK/b.
race() {
  as_user "$2" "$1" 1.5 > "$WORK/a" &
  local pid=$!
  sleep 0.4
  local t0=$(date +%s%N)
  as_user "$4" "$3" 0 > "$WORK/b"
  WAITED_MS=$(( ($(date +%s%N) - t0) / 1000000 ))
  wait $pid
}

ADMIN=a1000000-0000-4000-8000-00000000000a
S1=b1000000-0000-4000-8000-000000000001
NENA=c1000000-0000-4000-8000-000000000001
JUN=c1000000-0000-4000-8000-000000000002
P_NENA=30000000-0000-4000-8000-000000000001
P_JUN=30000000-0000-4000-8000-000000000002
V=20000000-0000-4000-8000-000000000001
CONE=20000000-0000-4000-8000-000000000004

q "insert into auth.users (id, email) values ('$ADMIN','ca@test'), ('$S1','cs@test'), ('$NENA','cn@test'), ('$JUN','cj@test');
   insert into public.profiles (id, role, full_name, mobile) values
     ('$ADMIN','admin','C Admin','+639180000001'), ('$S1','staff','C Rider','+639180000002'),
     ('$NENA','partner','C Nena','+639180000003'), ('$JUN','partner','C Jun','+639180000004');
   update public.partners set profile_id = '$NENA', assigned_collector_id = '$S1' where id = '$P_NENA';
   update public.partners set profile_id = '$JUN' where id = '$P_JUN';" >/dev/null
# Exactly one cone box in the warehouse.
as_user "$ADMIN" "public.record_stock_in('S', null, public.today_ph(), null,
  '[{\"product_id\":\"$V\",\"qty\":20,\"unit_cost_centavos\":29000,\"batch_no\":\"C1\",\"expiry_date\":\"2027-06-30\"},
    {\"product_id\":\"$CONE\",\"qty\":1,\"unit_cost_centavos\":16500}]', gen_random_uuid())" 0 >/dev/null
extra=$(q "select coalesce(sum(qty_change),0) - 1 from public.inventory_movements where product_id = '$CONE'")
[ "$extra" -gt 0 ] && as_user "$ADMIN" "public.adjust_stock('$CONE', -$extra, 'count_correction', null, gen_random_uuid())" 0 >/dev/null
check "setup: exactly 1 cone box in stock" "$(q "select sum(qty_change) = 1 from public.inventory_movements where product_id = '$CONE'")" ""

order_ready() { # partner_uuid items → packed order with S1 as rider (prints order id)
  local o
  # (Read all the output: cutting it short would stop psql before it commits.)
  o=$(as_user "$ADMIN" "public.place_order('$2', null, '$1', gen_random_uuid()) ->> 'order_id'" 0)
  o=${o%%$'\n'*}
  as_user "$ADMIN" "public.confirm_order('$o', gen_random_uuid())" 0 >/dev/null
  as_user "$ADMIN" "public.pack_order('$o', gen_random_uuid())" 0 >/dev/null
  as_user "$ADMIN" "public.assign_rider('$o', '$S1', public.today_ph(), gen_random_uuid())" 0 >/dev/null
  echo "$o"
}

# 1. Double tap / retry with the same key from two connections: one order.
KEY=$(q "select gen_random_uuid()")
race "public.place_order('[{\"product_id\":\"$V\",\"qty\":1}]', null, null, '$KEY') ->> 'order_id'" "$NENA" \
     "public.place_order('[{\"product_id\":\"$V\",\"qty\":1}]', null, null, '$KEY') ->> 'order_id'" "$NENA"
A=$(head -1 "$WORK/a"); B=$(head -1 "$WORK/b")
check "same key at the same time: both get the same order" "$([ -n "$A" ] && [ "$A" = "$B" ] && echo t)" "A=$A B=$B"
check "same key at the same time: B really waited for A (${WAITED_MS} ms)" "$([ "$WAITED_MS" -ge 700 ] && echo t)" ""
check "same key at the same time: only one order saved" \
  "$(q "select count(*) = 1 from public.orders where partner_id = '$P_NENA' and status = 'pending'")" ""

# 2. Last cone box: two orders sent out at the same moment. One goes, one is refused; stock never < 0.
O1=$(order_ready "$P_NENA" "[{\"product_id\":\"$CONE\",\"qty\":1}]")
O2=$(order_ready "$P_JUN" "[{\"product_id\":\"$CONE\",\"qty\":1}]")
race "public.dispatch_order('$O1', gen_random_uuid()) ->> 'status'" "$ADMIN" \
     "public.dispatch_order('$O2', gen_random_uuid()) ->> 'status'" "$ADMIN"
check "last unit: the first dispatch goes out" "$(grep -q out_for_delivery "$WORK/a" && echo t)" "$(cat "$WORK/a")"
check "last unit: B really waited for A (${WAITED_MS} ms)" "$([ "$WAITED_MS" -ge 700 ] && echo t)" ""
check "last unit: the second is refused (not enough stock)" "$(grep -qi "stock" "$WORK/b" && echo t)" "$(cat "$WORK/b")"
check "last unit: stock is 0, never negative" \
  "$(q "select sum(qty_change) = 0 and min(balance_after) >= 0 from public.inventory_movements where product_id = '$CONE'")" ""

# 3. Same GCash reference sent by two stores at once: only one is kept.
race "public.record_payment(null, 'gcash', 5000, 'RACE-12345', '$P_NENA/r.jpg', null, null, gen_random_uuid()) ->> 'payment_id'" "$NENA" \
     "public.record_payment(null, 'gcash', 5000, 'RACE12345', '$P_JUN/r.jpg', null, null, gen_random_uuid()) ->> 'payment_id'" "$JUN"
check "same GCash ref at once: second store refused" "$(grep -qiE "already|used|23505" "$WORK/b" && echo t)" "$(cat "$WORK/b")"
check "same GCash ref at once: one payment saved" "$(q "select count(*) = 1 from public.payments where gcash_ref_no = 'RACE12345'")" ""

# 4. Two admins check the same GCash at once: one credit only.
PAY=$(head -1 "$WORK/a")
race "public.verify_gcash_payment('$PAY', gen_random_uuid()) ->> 'status'" "$ADMIN" \
     "public.verify_gcash_payment('$PAY', gen_random_uuid()) ->> 'status'" "$ADMIN"
check "GCash checked twice at once: second is refused" "$(grep -qi "error" "$WORK/b" && echo t)" "$(cat "$WORK/b")"
check "GCash checked twice at once: one credit in the ledger" \
  "$(q "select count(*) = 1 from public.ledger_entries where payment_id = '$PAY'")" ""

# 5. Rider (offline retry) and office record the same delivery at once, different keys: one charge.
race "public.complete_delivery('$O1', 'Nena', '$O1/a.jpg', null, null, null, now(), '{\"method\":\"cash\",\"amount_centavos\":22500}', gen_random_uuid()) ->> 'status'" "$S1" \
     "public.complete_delivery('$O1', 'Nena', '$O1/b.jpg', null, null, null, now(), '{\"method\":\"cash\",\"amount_centavos\":22500}', gen_random_uuid()) ->> 'status'" "$ADMIN"
check "delivery saved twice at once: second refused" "$(grep -qi "error" "$WORK/b" && echo t)" "$(cat "$WORK/b")"
check "delivery saved twice at once: one charge, one cash payment" \
  "$(q "select (select count(*) from public.ledger_entries where order_id = '$O1') = 1
         and (select count(*) from public.payments where order_id = '$O1') = 1")" ""

# 6. Hand-over counted while the rider takes more cash: nothing is lost or counted twice.
EXPECTED=$(q "select coalesce(sum(cash_on_hand_centavos),0) from public.v_staff_cash_on_hand where staff_id = '$S1'")
TASK=$(q "insert into public.collection_tasks (partner_id, collector_id, task_date, due_amount_centavos)
          values ('$P_NENA', '$S1', public.today_ph(), 1) returning id")
race "public.record_remittance('$S1', $EXPECTED, $EXPECTED, null, gen_random_uuid()) ->> 'remittance_id'" "$ADMIN" \
     "public.complete_collection_task('$TASK', 'paid', '{\"method\":\"cash\",\"amount_centavos\":7000}', null, null, null, now(), gen_random_uuid()) ->> 'status'" "$S1"
check "hand-over during a collection: both saved" "$(grep -qE '^[0-9a-f-]{36}$' "$WORK/a" && grep -qE 'collected|partial' "$WORK/b" && echo t)" \
  "$(cat "$WORK/a" "$WORK/b")"
check "hand-over during a collection: the new ₱70 is still on hand, the rest handed over" \
  "$(q "select (select cash_on_hand_centavos from public.v_staff_cash_on_hand where staff_id = '$S1') = 7000
         and (select expected_cash_centavos from public.remittances where staff_id = '$S1') = $EXPECTED
         and (select sum(amount_centavos) from public.payments p join public.remittances r on r.id = p.remittance_id
               where r.staff_id = '$S1') = $EXPECTED")" ""

# Ledger and stock still add up after all of it.
check "after the races: every balance_after is the running stock" \
  "$(q "select bool_and(balance_after = running) from (select balance_after,
          sum(qty_change) over (partition by product_id order by id) as running from public.inventory_movements) x")" ""

echo "concurrency: $PASS passed, $FAIL failed"
[ "$FAIL" = 0 ]
