#!/usr/bin/env bash
# Performance check on a throwaway local Postgres: migrations + seed, a simulated year of LOFROST
# (STORES stores, STAFF staff, DAYS days; defaults 300 / 8 / 365), then times every screen's and
# job's database work against a budget (supabase/tests/perf/timings.sql). Takes a few minutes.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
PORT="${PGPORT_TEST:-55441}"
STORES="${STORES:-300}"; STAFF="${STAFF:-8}"; DAYS="${DAYS:-365}"
WORK="$(mktemp -d)"
DATA="$WORK/data"

as_pg() { if [ "$(id -u)" = "0" ]; then runuser -u postgres -- "$@"; else "$@"; fi; }
cleanup() { as_pg "$PGBIN/pg_ctl" -D "$DATA" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$WORK"; }
trap cleanup EXIT

[ "$(id -u)" = "0" ] && chown postgres "$WORK"
as_pg "$PGBIN/initdb" -D "$DATA" -U postgres --auth=trust >/dev/null
cat >> "$DATA/postgresql.conf" <<CONF
port = $PORT
listen_addresses = ''
unix_socket_directories = '$WORK'
shared_preload_libraries = 'pg_cron'
cron.database_name = 'postgres'
timezone = 'UTC'
CONF
as_pg "$PGBIN/pg_ctl" -D "$DATA" -l "$WORK/postgres.log" -w start >/dev/null
PSQL=("$PGBIN/psql" -h "$WORK" -p "$PORT" -U postgres -d postgres -v ON_ERROR_STOP=1 -q -X)

echo "== Schema"
as_pg "${PSQL[@]}" -f "$ROOT/supabase/tests/local/supabase_stub.sql" >/dev/null
for f in "$ROOT"/supabase/migrations/*.sql; do as_pg "${PSQL[@]}" -f "$f" >/dev/null; done
as_pg "${PSQL[@]}" -f "$ROOT/supabase/seed.sql" >/dev/null

echo "== Simulating $DAYS days, $STORES stores, $STAFF staff"
SECONDS=0
as_pg "${PSQL[@]}" -v stores="$STORES" -v staff="$STAFF" -v days="$DAYS" -f "$ROOT/supabase/tests/perf/simulate_year.sql" >/dev/null
as_pg "${PSQL[@]}" -c "do \$\$ begin for d in reverse $DAYS..0 loop call public.perf_day(d); commit; end loop; end \$\$;"
as_pg "${PSQL[@]}" -c "vacuum analyze" >/dev/null
echo "   done in ${SECONDS}s"
as_pg "${PSQL[@]}" -A -F ' ' -t -c "select 'orders ' || (select count(*) from public.orders) || ', ledger ' || (select count(*) from public.ledger_entries)
  || ', payments ' || (select count(*) from public.payments) || ', stock moves ' || (select count(*) from public.inventory_movements)
  || ', collection tasks ' || (select count(*) from public.collection_tasks) || ', notifications ' || (select count(*) from public.notifications)
  || ', audit rows ' || (select count(*) from public.audit_log) || ', database ' || pg_size_pretty(pg_database_size('postgres'))"

echo "== Timings (best of 3, as the person who asks)"
as_pg "${PSQL[@]}" -f "$ROOT/supabase/tests/perf/timings.sql"
