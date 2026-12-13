#!/usr/bin/env bash
# Runs all migrations + seed + pgTAP tests against a throwaway local Postgres (no Docker needed).
# Requires: Postgres 15+ server binaries, pg_cron and pgTAP extensions installed.
# With Docker available, prefer the real stack: `npx supabase start && npx supabase test db`.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
PORT="${PGPORT_TEST:-55432}"
WORK="$(mktemp -d)"
DATA="$WORK/data"
LOG="$WORK/postgres.log"

as_pg() {
  if [ "$(id -u)" = "0" ]; then runuser -u postgres -- "$@"; else "$@"; fi
}

cleanup() {
  as_pg "$PGBIN/pg_ctl" -D "$DATA" -m immediate stop >/dev/null 2>&1 || true
  rm -rf "$WORK"
}
trap cleanup EXIT

[ "$(id -u)" = "0" ] && chown postgres "$WORK"
as_pg "$PGBIN/initdb" -D "$DATA" -U postgres --auth=trust >/dev/null
cat >> "$DATA/postgresql.conf" <<EOF
port = $PORT
listen_addresses = ''
unix_socket_directories = '$WORK'
shared_preload_libraries = 'pg_cron'
cron.database_name = 'postgres'
timezone = 'UTC'
EOF
as_pg "$PGBIN/pg_ctl" -D "$DATA" -l "$LOG" -w start >/dev/null || { cat "$LOG"; exit 1; }

PSQL=("$PGBIN/psql" -h "$WORK" -p "$PORT" -U postgres -d postgres -v ON_ERROR_STOP=1 -q -X)

echo "== Supabase stub"
as_pg "${PSQL[@]}" -f "$ROOT/supabase/tests/local/supabase_stub.sql" >/dev/null

echo "== Migrations"
for f in "$ROOT"/supabase/migrations/*.sql; do
  echo "   $(basename "$f")"
  as_pg "${PSQL[@]}" -f "$f" >/dev/null
done

echo "== Seed"
as_pg "${PSQL[@]}" -f "$ROOT/supabase/seed.sql" >/dev/null

echo "== Tests"
as_pg "${PSQL[@]}" -c "create extension if not exists pgtap with schema extensions" >/dev/null
FAILED=0
for t in "$ROOT"/supabase/tests/database/*.test.sql; do
  OUT="$(as_pg "${PSQL[@]}" -t -A -f "$t" 2>&1)" || true
  if echo "$OUT" | grep -qE '^not ok|ERROR|Looks like'; then
    FAILED=1
    echo "FAIL $(basename "$t")"
    echo "$OUT" | grep -vE '^ok ' | sed 's/^/     /'
  else
    echo "ok   $(basename "$t") ($(echo "$OUT" | grep -cE '^ok ') assertions)"
  fi
done

echo "== Concurrency (two sessions at once; uses committed data, so it runs last)"
if PSQL="$PGBIN/psql" PGHOST="$WORK" PGPORT="$PORT" PGUSER=postgres PGDATABASE=postgres \
     bash "$ROOT/supabase/tests/concurrency/concurrency.sh" > "$WORK/concurrency.out" 2>&1; then
  echo "ok   concurrency.sh ($(grep -c '^ok' "$WORK/concurrency.out") checks)"
else
  FAILED=1
  echo "FAIL concurrency.sh"
  grep -v '^ok' "$WORK/concurrency.out" | sed 's/^/     /'
fi

exit $FAILED
