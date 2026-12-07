# Connecting Leakage Shield to Supabase

The app currently runs on a local SQLite ledger (sql.js + IndexedDB) so the demo works with no
backend. The SQL in this folder is the production schema for when you connect a real project.
It was validated against PostgreSQL 15 with a Supabase-compatible auth/storage shim —
`./supabase/tests/run-local.sh` reproduces that run.

## What is in here

| File | Purpose |
| --- | --- |
| `migrations/20260101000000_schema.sql` | Tables, generated columns, anomaly engine, booking recalc, audit triggers, RLS policies, storage bucket |
| `migrations/20260101000100_seed.sql` | Yenagoa demo property, generators, leaks, bookings, extras, payments |
| `tests/auth-shim.sql` | Local-only stand-in for `auth.users`, `auth.uid()`, `storage.*` |
| `tests/verify.sql` | Engine, generated-column and append-only checks |
| `tests/rls.sql` | 29 role-permission checks across all four roles |
| `tests/run-local.sh` | Boots a throwaway Postgres and runs everything |

## 1. Create the project

1. Create a project at [supabase.com/dashboard](https://supabase.com/dashboard).
2. Note the **Project URL** and **anon public** key from *Project Settings → API*.
3. Never put the `service_role` key in the browser bundle. The anon key is safe because RLS
   decides what each signed-in user can touch.

## 2. Create the four staff logins

*Authentication → Users → Add user* (email + password, "Auto Confirm User"):

| Email | Role | Name |
| --- | --- | --- |
| `owner@yourhotel.ng` | `owner_gm` | Owner / GM |
| `accounts@yourhotel.ng` | `accountant` | Chief accountant |
| `events@yourhotel.ng` | `event_mgr` | Event supervisor |
| `ops@yourhotel.ng` | `gen_operator` | Generator operator |

Profiles are **not** created automatically — that is deliberate. `user_profiles` rows are the
gate for `property_id` and role, and letting a user self-assign a role would defeat RLS.

## 3. Run the migration

In the SQL editor:

1. Paste and run `migrations/20260101000000_schema.sql`.
2. Copy the four auth user UUIDs from the Users table.
3. Open `migrations/20260101000100_seed.sql`, replace the four UUIDs at the top of the `do` block
   (and the property id if you prefer your own), then run it.

The seed refuses to write transactional data without a valid profile, so a partial run cannot
leave half-linked rows behind.

## 4. Point the app at it

```bash
# .env.local  (Vite exposes only VITE_-prefixed vars to the browser)
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon public key>
```

Then swap the data layer: the `Store` class in `src/lib/db.ts` is the single seam. Every screen
reads through its methods (`logs()`, `bookings()`, `debtors()`, …) and writes through methods that
already check permissions and append audit rows. Two options:

- **Direct client queries** — map each `Store` method to `supabase.from(...).select/insert`,
  replace `signIn` with `supabase.auth.signInWithPassword`, and let RLS enforce the rules. Fastest.
- **Edge Functions** — keep the `Store` API and call functions for anything needing server-side
  checks. Slower to build, easier to certify for an auditor.

Keep the SQLite path as an offline demo/fallback; the seeded data and trigger results are identical
(4 flagged shifts, 193 L variance), which makes it a usable test oracle.

## What the database enforces

| Rule | Mechanism |
| --- | --- |
| Tenant isolation | RLS on every table via `current_property_id()` |
| Shift logs are append-only | `BEFORE UPDATE` guard + delete trigger; corrections are new rows with `correction_of` |
| Anomaly detection | `evaluate_generator_log()` computes run hours, consumption, variance, idle drop and Naira-relevant leakage |
| Idle drop ignores refills | Delivered litres between shifts are added back before comparing dipsticks |
| Booking totals | `event_extras` and `payments` triggers recompute `extras_total_ngn` and `amount_paid_ngn` |
| Status is derived | `refresh_booking_status()` — paid / partial / unpaid / overdue, never client-supplied |
| Event supervisors cannot move money | `guard_booking_write()` rejects fee, payment, debtor and status edits |
| Signed extras are protected | `guard_extra_write()` blocks deletes of signed extras and additions to settled bookings |
| Audit trail | Trigger-written, append-only, readable by owner and accountant only |
| Documents | Private `documents` bucket, one folder per property id, mime and size limited |

## Operational notes

- **Overdue sweep.** `select public.mark_overdue_bookings();` daily via `pg_cron` or a scheduled
  Edge Function. Status is also derived on every payment/extra write, so the sweep only catches
  invoices that quietly crossed their due date.
- **Baseline changes.** Editing `generators.expected_burn_rate_lph` does not rewrite history.
  Call `select public.recompute_generator_flags('<generator-id>');` to re-run the engine over past
  shifts (owner/accountant only).
- **Storage URLs.** The seed uses `demo://` placeholders. Real uploads go to
  `documents/<property_id>/<kind>/<uuid>.<ext>`; store the object path, not a public URL, then
  resolve it with `createSignedUrl()` on read.
- **Backups.** Supabase takes daily backups on paid plans. Before any schema change, export with
  `pg_dump` — the audit log is append-only and cannot be repaired after the fact.
