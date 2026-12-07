# Leakage Shield — project notes

Hotel diesel + corporate credit tracker for Yenagoa / Port Harcourt. React 19 + TypeScript on Vite+ (Bun).

## Decisions
- Supabase was requested but no project/credentials exist in this workspace, so the demo runs on **sql.js
  (SQLite compiled to WASM)** persisted to IndexedDB. All schema, triggers, permissions and money logic are
  real SQL, not mocked objects.
- Supabase credentials are **not** available in this workspace, so the app still runs on browser-local
  SQLite. `src/lib/schema.ts` is what the demo executes.
- The production schema **is** written: `supabase/migrations/*.sql` (tables, anomaly engine, booking
  recalc, append-only guards, RLS by `property_id`, private `documents` bucket) plus a seed and a
  local test harness. Verified against PostgreSQL 15 via `./supabase/tests/run-local.sh`.
- When the model changes, update **both** `src/lib/schema.ts` and the Postgres migration.
- `Store` in `src/lib/db.ts` is the single data seam for swapping SQLite -> Supabase.
- Anomaly rules live in the `v_generator_log_metrics` view plus insert/update triggers, so flags are computed
  by the database, not the UI. Shift logs are append-only (delete/update blocked by triggers).
- Idle-drop check adds diesel delivered between the two shifts (`prev_stop + delivered_between - dipstart`) so a
  refill is never mistaken for theft.
- Booking `status` is derived from balance + due date by triggers, never written by the client.

## Conventions
- Money in kobo-free integer Naira, formatted via `src/lib/format.ts`; WAT (`Africa/Lagos`) everywhere.
- `can(role, capability)` in `src/lib/db.ts` is the single permission matrix — reuse it for new screens.
- Every write goes through a `Store` method that checks permissions and appends to `audit_log`.

## Screens
All nine are routed in `src/App.tsx`: command view, shift log, deliveries, events, debtors, alerts, reports,
audit trail, team & access. Unknown hashes render a real "not found" panel, not a placeholder.

## Tests
- `bun test tests` (or `vp run test`) covers the data layer end-to-end against the real SQLite schema:
  seed invariants, permission denial, all three anomaly rules, append-only guards, extras/signature/payment
  roll-ups, and `reset()`.
- Tests live in `tests/` with their own `tsconfig.test.json` (bun-types + vite/client).
  `tsc -b` type-checks them alongside the app.
- When judging a "clean shift" or "idle drop" in tests, remember the ledger adds deliveries between shifts:
  open on `prev_stop + delivered_between`, otherwise the check correctly flags a phantom loss.

## Gotchas found
- The `v_generator_logs` view must expose `anomaly_flag`/`anomaly_reason`; the triggers write them to the
  base table, so the view has to project them or every flagged count silently reads zero.
- Preview has to run with `--strictPort` (`.freecode/preview.sh`). A stale IPv6 listener on 3000 otherwise
  pushes Vite to 3001+ and the preview hostname shows an empty page.
- `vite.config.ts` must not declare the `vite-plus` JS lint plugin on this VM; it panics Oxlint. Native rules only.

## Verification in this workspace
- A Chromium headless shell is available at `$FREECODE_CHROMIUM_PATH`; Playwright lives at
  `/opt/freecode-tools/node_modules/playwright`. Use `scripts/check-ui.cjs` (all screens, fails on console
  errors) and `scripts/shoot.cjs` (README screenshots into `artifacts/readme/`).
- Verified state: 9/9 screens render, 0 console errors, 24/24 data tests, lint 0 errors.

## Git
- `origin` = https://github.com/UncleEbi/Hotel-Diesel-Corporate-Credit-Shield, branch `main`, history stacked
  on the repo's `dcb943e Initial commit` so a push is a fast-forward.
- This workspace has **no** GitHub credentials (no `gh`, SSH key, token, or credential helper), so pushing is
  the owner's step: download the source (which includes `.git`) and run `git push origin main` with their own
  login, or a PAT over HTTPS.
- `scripts/push-to-github.sh` does that in one step and rebuilds `.git` from `artifacts/leakage-shield.bundle`
  if the download arrived without it. Verified end-to-end against a bare repo seeded with the real
  `Initial commit`: detects the fast-forward, pushes 10 commits, remote ends at 11.
- `artifacts/*.bundle` is gitignored; `artifacts/leakage-shield.bundle` is a full-history bundle for transfers.

## PWA
- `vite-plugin-pwa` (generateSW) precaches the shell, fonts and the sql.js WASM so the ledger opens
  offline. `registerType: "prompt"` + `<UpdateBanner>`: never reload under an operator mid-shift.
- Dev mode serves no service worker by design. Verify offline with:
  `bun run build && node scripts/serve-dist.mjs dist 4173`, then load 4173 with Playwright and
  `setOffline(true)` — dashboard and /alerts must both render.
- `allowedHosts` reads `FREECODE_PREVIEW_HOST` from the preview process env; it is not set in an
  ordinary shell, which is expected (fallback `[]` keeps Vite's default host check).
