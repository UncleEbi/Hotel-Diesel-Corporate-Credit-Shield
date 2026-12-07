#!/usr/bin/env bash
# Runs the Supabase migration against a throwaway local PostgreSQL 15 cluster.
# Requires PostgreSQL server binaries (initdb/pg_ctl/psql) — no Docker needed.
#
#   ./supabase/tests/run-local.sh
#
# The auth shim stands in for Supabase's auth/storage schemas so the real
# migration and RLS policies can be exercised unchanged.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PGBIN="${PGBIN:-/usr/lib/postgresql/15/bin}"
PGPORT="${PGPORT:-55432}"
PGDATA="${PGDATA:-/tmp/leakage-pgdata}"
PGHOST="${PGHOST:-/tmp}"
export PGHOST PGPORT PGUSER=postgres

if ! command -v "$PGBIN/initdb" >/dev/null 2>&1; then
  echo "PostgreSQL server binaries not found at $PGBIN." >&2
  echo "Install postgresql-15 or set PGBIN." >&2
  exit 1
fi

cleanup() {
  "$PGBIN/pg_ctl" -D "$PGDATA" stop -m fast >/dev/null 2>&1 || true
}
trap cleanup EXIT

rm -rf "$PGDATA"
"$PGBIN/initdb" -D "$PGDATA" -U postgres --auth=trust >/dev/null

"$PGBIN/pg_ctl" -D "$PGDATA" \
  -o "-p $PGPORT -k $PGHOST -c listen_addresses=''" \
  -l /tmp/leakage-pg.log start >/dev/null

for _ in $(seq 1 20); do
  if "$PGBIN/pg_isready" -q; then break; fi
  sleep 0.25
done

createdb leakage
psql -q -d leakage -f "$ROOT/supabase/tests/auth-shim.sql"

psql -q -d leakage <<'SQL'
insert into auth.users (id, email) values
  ('11111111-1111-4111-8111-111111111111', 'owner@demo.ng'),
  ('22222222-2222-4222-8222-222222222222', 'accountant@demo.ng'),
  ('33333333-3333-4333-8333-333333333333', 'events@demo.ng'),
  ('44444444-4444-4444-8444-444444444444', 'operator@demo.ng');
SQL

echo "== applying migration =="
psql -q -v ON_ERROR_STOP=1 -d leakage -f "$ROOT/supabase/migrations/20260101000000_schema.sql"

echo "== applying seed =="
psql -q -v ON_ERROR_STOP=1 -d leakage -f "$ROOT/supabase/migrations/20260101000100_seed.sql"

echo "== engine + constraint checks =="
psql -q -v ON_ERROR_STOP=1 -d leakage -f "$ROOT/supabase/tests/verify.sql"

echo "== RLS matrix =="
psql -q -v ON_ERROR_STOP=1 -d leakage -f "$ROOT/supabase/tests/rls.sql" 2>&1 | grep -cE "PASS" | xargs -I{} echo "{} RLS checks passed"

echo
echo "All Supabase SQL checks passed."
