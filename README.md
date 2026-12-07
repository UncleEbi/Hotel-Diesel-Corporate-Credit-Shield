# Leakage Shield

Diesel leakage detection and event credit control for Nigerian hotels and event centres.
Built for a 120-room property in Yenagoa running two generators and a busy hall business.

Two problems, one dashboard:

1. **Diesel disappears.** A generator that burns 32 L/h baseline quietly runs at 39 L/h, or the tank
   falls 40 L overnight while nothing was running. Shift readings, delivery waybills and a real anomaly
   engine in SQL turn that into a naira figure with evidence attached.
2. **Event money leaks.** Extra generator hours, damage charges and late catering get delivered at 11pm
   and never invoiced. Extras are priced, signed by the client's representative on a signature pad, and
   roll straight into the booking balance.

## Screens

**Command view** — the owner's morning read: leakage priced in naira, receivables aging, and the flagged
shifts underneath.

![Command view](artifacts/readme/02-dashboard.png)

**Leakage alerts** — every flag the database raised, with the readings that produced it.

![Leakage alerts](artifacts/readme/03-leakage-alerts.png)

**Shift log** — the operator's form. It previews what the database will compute *before* submitting.

![Shift log](artifacts/readme/04-shift-log.png)

**Events & extras** — balances, unsigned extras at risk, and one-click WhatsApp reminders.

![Events and extras](artifacts/readme/05-events.png)

**A booking ledger** — extras with their client signature, and the payment history behind the balance.

![Booking ledger](artifacts/readme/08-booking-ledger.png)

**Credit control** — aging buckets and credit-limit breaches across corporate accounts.

![Credit control](artifacts/readme/06-credit-control.png)

**Team & access** — the capability matrix, generated from the same list the app enforces.

![Team and access](artifacts/readme/07-team.png)

Mobile is the primary device — the operator logs a shift from a phone in the plant room:

<p>
  <img src="artifacts/readme/09-mobile-seats.png" width="300" alt="Seat picker on a phone" />
  <img src="artifacts/readme/10-mobile-shift-log.png" width="300" alt="Shift log on a phone" />
</p>

## Roles

| Role | Can do | Cannot do |
|---|---|---|
| Owner / GM | Everything, including baselines, credit limits, exports, audit | — |
| Chief Accountant | Deliveries, payments, debtors, exports, audit | Submit shift readings (read-only) |
| Event Supervisor | Bookings, extras, client signatures | See debtor balances, payments |
| Generator Operator | Append-only shift and delivery logs | Edit anything, see money |

The matrix lives in one place — `can(role, capability)` in `src/lib/db.ts` — and is repeated by Row
Level Security in Postgres. Hiding a button is never the only thing stopping an action.

## The anomaly engine

Rules are computed by the database and written back by triggers when a reading is inserted:

| Rule | Check | Why it catches theft |
|---|---|---|
| Abnormal burn rate | `(fuel ÷ run hours)` above baseline + tolerance | Siphoning shows up as extra litres burned |
| Zero / negative drop | `fuel ≤ 0` across a run longer than 15 minutes | The reading was invented, or fuel left the tank |
| Idle tank drop | `prev closing + deliveries − next opening > 5 L` | Fuel taken between shifts, invisible per-shift |

Deliveries between two shifts are added back, so a genuine refill is never mistaken for a leak.

Shift logs and deliveries are **append-only**: triggers reject `UPDATE` and `DELETE`. A correction is a new
entry, and the original stays in the record.

## Running it

```sh
bun install
bun run dev      # http://localhost:3000
```

You land on a seat picker with four demo users. Pick any of them — the UI changes to that role's
permissions.

Everything runs in the browser on **SQLite compiled to WASM** (`sql.js`), persisted to IndexedDB, seeded
with a Yenagoa property: two generators, nine deliveries, nine shifts (4 flagged, 193 L, ₦279,850), eight
bookings and six corporate accounts. No account, no server, no network required after first load.

`Team & access` → *Reset demo data* restores the seed at any time.

## Connecting real Supabase

The production schema is written and tested, not yet connected. See
[`supabase/README.md`](supabase/README.md).

- `supabase/migrations/20260101000000_schema.sql` — tables, anomaly views, triggers, RLS by
  `property_id`, append-only guards, private `documents` bucket.
- `supabase/migrations/20260101000100_seed.sql` — the same demo property.
- `./supabase/tests/run-local.sh` — runs both against a throwaway PostgreSQL 15 cluster and asserts
  the engine plus 29 permission checks. No Docker needed.

`Store` in `src/lib/db.ts` is the single data seam: every read and write goes through it, so swapping
SQLite for Supabase touches one file rather than every screen.

## Tests

```sh
bun run test     # 24 data-layer tests + test-results/junit.xml
bun run build    # tsc -b && vp build
bun run lint
```

The suite runs against the real schema, not mocks: seed invariants, permission denial for each role,
all three anomaly rules, append-only rejection, extras → signature → payment roll-ups, and `reset()`.

`scripts/check-ui.cjs` drives the running app in headless Chromium, visits every screen, fails on
console errors, and writes screenshots to `artifacts/`.

## Layout

```
src/lib/       schema, seed, Store, formatting (all SQL lives here)
src/screens/   command view, shift log, deliveries, events, debtors, alerts, reports, audit, team
src/components/ design-system pieces, signature pad, photo capture, reminders
supabase/      production SQL and its test harness
tests/         data-layer suite
```

Money is whole naira, formatted in `src/lib/format.ts`. Every timestamp, day boundary and report window
is West Africa Time (`Africa/Lagos`, UTC+1, no DST).
