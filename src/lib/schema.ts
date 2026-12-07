/**
 * Local demo schema. Mirrors the production Postgres model in
 * supabase/migrations/ (which adds RLS + storage policies and is the
 * source of truth for the server-side rules).
 *
 * The anomaly engine and booking recalculations live in real SQLite
 * triggers so the demo exercises the same "database is the source of
 * truth" behaviour as the production deployment.
 */
export const SCHEMA_SQL = /* sql */ `
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS properties (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  city TEXT NOT NULL DEFAULT 'Yenagoa',
  subscription_status TEXT NOT NULL DEFAULT 'pilot'
    CHECK (subscription_status IN ('pilot','active','past_due')),
  diesel_price_ngn REAL NOT NULL DEFAULT 1450,
  bank_name TEXT NOT NULL DEFAULT '',
  account_name TEXT NOT NULL DEFAULT '',
  account_number TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS user_profiles (
  id TEXT PRIMARY KEY,
  property_id TEXT NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('owner_gm','accountant','event_mgr','gen_operator')),
  phone TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS generators (
  id TEXT PRIMARY KEY,
  property_id TEXT NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  kva_rating INTEGER NOT NULL,
  tank_capacity_liters REAL NOT NULL,
  expected_burn_rate_lph REAL NOT NULL,
  tolerance_pct REAL NOT NULL DEFAULT 15.0,
  is_active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS diesel_deliveries (
  id TEXT PRIMARY KEY,
  property_id TEXT NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  generator_id TEXT REFERENCES generators(id),
  liters_supplied REAL NOT NULL CHECK (liters_supplied > 0),
  cost_per_liter_ngn REAL NOT NULL CHECK (cost_per_liter_ngn > 0),
  total_cost_ngn REAL GENERATED ALWAYS AS (liters_supplied * cost_per_liter_ngn) STORED,
  supplier_name TEXT NOT NULL,
  waybill_photo_url TEXT NOT NULL,
  logged_by TEXT NOT NULL REFERENCES user_profiles(id),
  delivered_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS generator_logs (
  id TEXT PRIMARY KEY,
  property_id TEXT NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  generator_id TEXT NOT NULL REFERENCES generators(id),
  shift_date TEXT NOT NULL,
  start_time TEXT NOT NULL,
  stop_time TEXT NOT NULL,
  hour_meter_start REAL,
  hour_meter_stop REAL,
  dipstick_start_liters REAL NOT NULL CHECK (dipstick_start_liters >= 0),
  dipstick_stop_liters REAL NOT NULL CHECK (dipstick_stop_liters >= 0),
  refilled_during_shift_liters REAL NOT NULL DEFAULT 0 CHECK (refilled_during_shift_liters >= 0),
  dipstick_photo_url TEXT,
  anomaly_flag INTEGER NOT NULL DEFAULT 0,
  anomaly_reason TEXT,
  logged_by TEXT NOT NULL REFERENCES user_profiles(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CONSTRAINT stop_after_start CHECK (stop_time > start_time)
);

CREATE TABLE IF NOT EXISTS corporate_debtors (
  id TEXT PRIMARY KEY,
  property_id TEXT NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  organization_name TEXT NOT NULL,
  contact_person TEXT NOT NULL,
  contact_phone TEXT NOT NULL,
  contact_email TEXT,
  credit_limit_ngn REAL NOT NULL DEFAULT 0,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS event_bookings (
  id TEXT PRIMARY KEY,
  property_id TEXT NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  debtor_id TEXT REFERENCES corporate_debtors(id) ON DELETE SET NULL,
  event_title TEXT NOT NULL,
  hall_name TEXT NOT NULL,
  event_date TEXT NOT NULL,
  base_fee_ngn REAL NOT NULL CHECK (base_fee_ngn >= 0),
  extras_total_ngn REAL NOT NULL DEFAULT 0,
  amount_paid_ngn REAL NOT NULL DEFAULT 0,
  balance_due_ngn REAL GENERATED ALWAYS AS ((base_fee_ngn + extras_total_ngn) - amount_paid_ngn) STORED,
  due_date TEXT,
  status TEXT NOT NULL DEFAULT 'unpaid'
    CHECK (status IN ('paid','partial','unpaid','overdue')),
  lpo_photo_url TEXT,
  created_by TEXT NOT NULL REFERENCES user_profiles(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS event_extras (
  id TEXT PRIMARY KEY,
  booking_id TEXT NOT NULL REFERENCES event_bookings(id) ON DELETE CASCADE,
  property_id TEXT NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  item_description TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0),
  unit_price_ngn REAL NOT NULL CHECK (unit_price_ngn >= 0),
  line_total_ngn REAL GENERATED ALWAYS AS (quantity * unit_price_ngn) STORED,
  client_rep_name TEXT,
  client_signature_url TEXT,
  logged_by TEXT NOT NULL REFERENCES user_profiles(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  property_id TEXT NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  booking_id TEXT NOT NULL REFERENCES event_bookings(id) ON DELETE CASCADE,
  amount_ngn REAL NOT NULL CHECK (amount_ngn > 0),
  method TEXT NOT NULL DEFAULT 'transfer',
  reference TEXT,
  received_at TEXT NOT NULL,
  recorded_by TEXT NOT NULL REFERENCES user_profiles(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

/* An anomaly review is a judgement on a flagged shift: was it a real loss we
   recovered, a real loss we accept, or a legitimately heavy shift? Reviews are
   append-only and the newest one per log wins, so a flag can be re-examined
   later without erasing the first answer. */
CREATE TABLE IF NOT EXISTS anomaly_reviews (
  id TEXT PRIMARY KEY,
  property_id TEXT NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  log_id TEXT NOT NULL REFERENCES generator_logs(id) ON DELETE CASCADE,
  outcome TEXT NOT NULL
    CHECK (outcome IN ('open','confirmed','recovered','explained')),
  note TEXT NOT NULL,
  recovered_liters REAL NOT NULL DEFAULT 0 CHECK (recovered_liters >= 0),
  reviewed_by TEXT NOT NULL REFERENCES user_profiles(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  property_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id TEXT,
  detail TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_genlogs_generator ON generator_logs(generator_id, start_time);
CREATE INDEX IF NOT EXISTS idx_genlogs_property ON generator_logs(property_id, shift_date);
CREATE INDEX IF NOT EXISTS idx_extras_booking ON event_extras(booking_id);
CREATE INDEX IF NOT EXISTS idx_bookings_debtor ON event_bookings(debtor_id);
CREATE INDEX IF NOT EXISTS idx_payments_booking ON payments(booking_id);
CREATE INDEX IF NOT EXISTS idx_audit_property ON audit_log(property_id, created_at);
CREATE INDEX IF NOT EXISTS idx_reviews_log ON anomaly_reviews(log_id, created_at);

/* ------------------------------------------------------------------ */
/* Diesel anomaly engine: run-hours, consumption, variance, idle drop  */
/* ------------------------------------------------------------------ */
DROP VIEW IF EXISTS v_generator_logs;
DROP VIEW IF EXISTS v_generator_log_metrics;
CREATE VIEW IF NOT EXISTS v_generator_log_metrics AS
WITH base AS (
  SELECT
    l.id, l.property_id, l.generator_id, l.shift_date, l.start_time, l.stop_time,
    l.hour_meter_start, l.hour_meter_stop,
    l.dipstick_start_liters, l.dipstick_stop_liters, l.refilled_during_shift_liters,
    l.dipstick_photo_url, l.logged_by, l.created_at,
    l.anomaly_flag, l.anomaly_reason,
    g.name AS generator_name,
    g.expected_burn_rate_lph,
    g.tolerance_pct,
    g.kva_rating,
    CASE
      WHEN l.hour_meter_start IS NOT NULL AND l.hour_meter_stop IS NOT NULL
           AND l.hour_meter_stop > l.hour_meter_start
        THEN ROUND(l.hour_meter_stop - l.hour_meter_start, 4)
      ELSE ROUND((julianday(l.stop_time) - julianday(l.start_time)) * 24.0, 4)
    END AS run_hours,
    ROUND((l.dipstick_start_liters + l.refilled_during_shift_liters) - l.dipstick_stop_liters, 2)
      AS fuel_consumed_liters,
    (SELECT p.dipstick_stop_liters
       FROM generator_logs p
      WHERE p.generator_id = l.generator_id
        AND (p.start_time < l.start_time
             OR (p.start_time = l.start_time AND p.rowid < l.rowid))
      ORDER BY p.start_time DESC, p.rowid DESC
      LIMIT 1) AS prev_stop,
    (SELECT p.start_time
       FROM generator_logs p
      WHERE p.generator_id = l.generator_id
        AND (p.start_time < l.start_time
             OR (p.start_time = l.start_time AND p.rowid < l.rowid))
      ORDER BY p.start_time DESC, p.rowid DESC
      LIMIT 1) AS prev_start,
    COALESCE((SELECT SUM(d.liters_supplied)
       FROM diesel_deliveries d
      WHERE d.generator_id = l.generator_id
        AND d.delivered_at > COALESCE((
              SELECT p.start_time FROM generator_logs p
               WHERE p.generator_id = l.generator_id
                 AND (p.start_time < l.start_time
                      OR (p.start_time = l.start_time AND p.rowid < l.rowid))
               ORDER BY p.start_time DESC, p.rowid DESC LIMIT 1), '0000')
        AND d.delivered_at <= l.start_time), 0) AS delivered_between
  FROM generator_logs l
  JOIN generators g ON g.id = l.generator_id
),
metrics AS (
  SELECT
    b.*,
    CASE WHEN b.run_hours > 0
      THEN ROUND(b.fuel_consumed_liters / b.run_hours, 2) END AS actual_lph,
    CASE WHEN b.run_hours > 0 AND b.expected_burn_rate_lph > 0
      THEN ROUND(((b.fuel_consumed_liters / b.run_hours) - b.expected_burn_rate_lph)
                 / b.expected_burn_rate_lph * 100, 2) END AS variance_pct,
    CASE WHEN b.prev_stop IS NOT NULL
      THEN ROUND(b.prev_stop + b.delivered_between - b.dipstick_start_liters, 2) END AS idle_drop_liters
  FROM base b
),
flags AS (
  SELECT
    m.*,
    CASE WHEN m.variance_pct IS NOT NULL AND m.variance_pct > m.tolerance_pct
      THEN 1 ELSE 0 END AS c_burn,
    CASE WHEN m.fuel_consumed_liters <= 0 AND m.run_hours > 0.25
      THEN 1 ELSE 0 END AS c_zero,
    CASE WHEN m.idle_drop_liters IS NOT NULL AND m.idle_drop_liters > 5
      THEN 1 ELSE 0 END AS c_idle
  FROM metrics m
)
SELECT
  f.*,
  CASE WHEN f.c_burn = 1 OR f.c_zero = 1 OR f.c_idle = 1 THEN 1 ELSE 0 END AS computed_flag,
  CASE WHEN f.c_burn = 1 OR f.c_zero = 1 OR f.c_idle = 1 THEN
    NULLIF(TRIM(
      CASE WHEN f.c_burn = 1
        THEN 'Abnormal Burn Rate (' || printf('%+.1f', f.variance_pct) || '% vs baseline)'
        ELSE '' END
      || CASE WHEN f.c_zero = 1
        THEN CASE WHEN f.c_burn = 1 THEN '; ' ELSE '' END
             || 'Zero or negative fuel drop during active run'
        ELSE '' END
      || CASE WHEN f.c_idle = 1
        THEN CASE WHEN f.c_burn = 1 OR f.c_zero = 1 THEN '; ' ELSE '' END
             || 'Idle tank drop of ' || printf('%.1f', f.idle_drop_liters) || ' L between shifts'
        ELSE '' END
    ), '')
  END AS computed_reason,
  ROUND(
    CASE
      WHEN f.variance_pct IS NOT NULL AND f.variance_pct > f.tolerance_pct
        THEN MAX(0, f.fuel_consumed_liters - (f.expected_burn_rate_lph * f.run_hours))
      WHEN f.fuel_consumed_liters <= 0 AND f.run_hours > 0.25
        THEN f.expected_burn_rate_lph * f.run_hours
      ELSE 0
    END
    + MAX(0, COALESCE(f.idle_drop_liters, 0)), 2) AS leaked_liters
FROM flags f;

CREATE VIEW IF NOT EXISTS v_generator_logs AS
SELECT m.*, u.full_name AS logged_by_name,
  COALESCE(r.outcome, CASE WHEN m.anomaly_flag = 1 THEN 'open' END) AS review_outcome,
  r.note AS review_note,
  r.recovered_liters AS recovered_liters,
  r.reviewed_by AS reviewed_by,
  ru.full_name AS reviewed_by_name,
  r.created_at AS reviewed_at
FROM v_generator_log_metrics m
LEFT JOIN user_profiles u ON u.id = m.logged_by
LEFT JOIN anomaly_reviews r ON r.id = (
  SELECT r2.id FROM anomaly_reviews r2
   WHERE r2.log_id = m.id
   ORDER BY r2.created_at DESC, r2.rowid DESC LIMIT 1
)
LEFT JOIN user_profiles ru ON ru.id = r.reviewed_by;

/* The review table is evidence too: no edits, no deletions. Re-reviewing means
   a new row, and the newest row is what the view reads. */
CREATE TRIGGER IF NOT EXISTS trg_review_no_update
BEFORE UPDATE ON anomaly_reviews
BEGIN
  SELECT RAISE(ABORT, 'Anomaly reviews are append-only. Record a new review instead.');
END;

CREATE TRIGGER IF NOT EXISTS trg_review_no_delete
BEFORE DELETE ON anomaly_reviews
BEGIN
  SELECT RAISE(ABORT, 'Anomaly reviews are append-only.');
END;

/* A review may only point at a flagged log on its own property. */
CREATE TRIGGER IF NOT EXISTS trg_review_shape
BEFORE INSERT ON anomaly_reviews
BEGIN
  SELECT CASE
    WHEN (SELECT anomaly_flag FROM generator_logs WHERE id = NEW.log_id) IS NOT 1
      THEN RAISE(ABORT, 'Only a flagged shift can be reviewed.')
    WHEN (SELECT property_id FROM generator_logs WHERE id = NEW.log_id) <> NEW.property_id
      THEN RAISE(ABORT, 'Review does not belong to this property.')
    WHEN NEW.outcome = 'open' THEN
      RAISE(ABORT, 'A review must resolve the flag: confirmed, recovered or explained.')
  END;
END;

CREATE TRIGGER IF NOT EXISTS trg_genlog_eval_insert
AFTER INSERT ON generator_logs
BEGIN
  UPDATE generator_logs
     SET anomaly_flag = COALESCE((SELECT computed_flag FROM v_generator_log_metrics WHERE id = NEW.id), 0),
         anomaly_reason = (SELECT computed_reason FROM v_generator_log_metrics WHERE id = NEW.id)
   WHERE id = NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS trg_genlog_eval_update
AFTER UPDATE OF start_time, stop_time, hour_meter_start, hour_meter_stop,
                dipstick_start_liters, dipstick_stop_liters,
                refilled_during_shift_liters, generator_id
ON generator_logs
BEGIN
  UPDATE generator_logs
     SET anomaly_flag = COALESCE((SELECT computed_flag FROM v_generator_log_metrics WHERE id = NEW.id), 0),
         anomaly_reason = (SELECT computed_reason FROM v_generator_log_metrics WHERE id = NEW.id)
   WHERE id = NEW.id;
END;

/* Submitted shift logs are append-only: corrections are new entries. */
CREATE TRIGGER IF NOT EXISTS trg_genlog_no_delete
BEFORE DELETE ON generator_logs
BEGIN
  SELECT RAISE(ABORT, 'Shift logs are append-only. Submit a correction instead.');
END;

CREATE TRIGGER IF NOT EXISTS trg_genlog_no_edit
BEFORE UPDATE OF generator_id, shift_date, start_time, stop_time, hour_meter_start,
                 hour_meter_stop, dipstick_start_liters, dipstick_stop_liters,
                 refilled_during_shift_liters, dipstick_photo_url, logged_by
ON generator_logs
BEGIN
  SELECT RAISE(ABORT, 'Shift logs are append-only. Submit a correction instead.');
END;

/* ------------------------------------------------------------------ */
/* Event extras -> booking totals + status                             */
/* ------------------------------------------------------------------ */
CREATE TRIGGER IF NOT EXISTS trg_booking_status_insert
AFTER INSERT ON event_bookings
BEGIN
  UPDATE event_bookings
     SET status = CASE
       WHEN ((base_fee_ngn + extras_total_ngn) - amount_paid_ngn) <= 0 THEN 'paid'
       WHEN due_date IS NOT NULL AND due_date < date('now', '+1 hour') THEN 'overdue'
       WHEN amount_paid_ngn > 0 THEN 'partial'
       ELSE 'unpaid' END
   WHERE id = NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS trg_extras_ins
AFTER INSERT ON event_extras
BEGIN
  UPDATE event_bookings
     SET extras_total_ngn = (SELECT COALESCE(SUM(line_total_ngn), 0)
                               FROM event_extras WHERE booking_id = NEW.booking_id)
   WHERE id = NEW.booking_id;
  UPDATE event_bookings
     SET status = CASE
       WHEN ((base_fee_ngn + extras_total_ngn) - amount_paid_ngn) <= 0 THEN 'paid'
       WHEN due_date IS NOT NULL AND due_date < date('now', '+1 hour') THEN 'overdue'
       WHEN amount_paid_ngn > 0 THEN 'partial'
       ELSE 'unpaid' END
   WHERE id = NEW.booking_id;
END;

CREATE TRIGGER IF NOT EXISTS trg_extras_upd
AFTER UPDATE OF quantity, unit_price_ngn, booking_id ON event_extras
BEGIN
  UPDATE event_bookings
     SET extras_total_ngn = (SELECT COALESCE(SUM(line_total_ngn), 0)
                               FROM event_extras WHERE booking_id = NEW.booking_id)
   WHERE id = NEW.booking_id;
  UPDATE event_bookings
     SET extras_total_ngn = (SELECT COALESCE(SUM(line_total_ngn), 0)
                               FROM event_extras WHERE booking_id = OLD.booking_id)
   WHERE id = OLD.booking_id;
  UPDATE event_bookings
     SET status = CASE
       WHEN ((base_fee_ngn + extras_total_ngn) - amount_paid_ngn) <= 0 THEN 'paid'
       WHEN due_date IS NOT NULL AND due_date < date('now', '+1 hour') THEN 'overdue'
       WHEN amount_paid_ngn > 0 THEN 'partial'
       ELSE 'unpaid' END
   WHERE id IN (NEW.booking_id, OLD.booking_id);
END;

CREATE TRIGGER IF NOT EXISTS trg_extras_del
AFTER DELETE ON event_extras
BEGIN
  UPDATE event_bookings
     SET extras_total_ngn = (SELECT COALESCE(SUM(line_total_ngn), 0)
                               FROM event_extras WHERE booking_id = OLD.booking_id)
   WHERE id = OLD.booking_id;
  UPDATE event_bookings
     SET status = CASE
       WHEN ((base_fee_ngn + extras_total_ngn) - amount_paid_ngn) <= 0 THEN 'paid'
       WHEN due_date IS NOT NULL AND due_date < date('now', '+1 hour') THEN 'overdue'
       WHEN amount_paid_ngn > 0 THEN 'partial'
       ELSE 'unpaid' END
   WHERE id = OLD.booking_id;
END;

CREATE TRIGGER IF NOT EXISTS trg_booking_status_update
AFTER UPDATE OF base_fee_ngn, amount_paid_ngn, due_date, extras_total_ngn ON event_bookings
BEGIN
  UPDATE event_bookings
     SET status = CASE
       WHEN ((base_fee_ngn + extras_total_ngn) - amount_paid_ngn) <= 0 THEN 'paid'
       WHEN due_date IS NOT NULL AND due_date < date('now', '+1 hour') THEN 'overdue'
       WHEN amount_paid_ngn > 0 THEN 'partial'
       ELSE 'unpaid' END
   WHERE id = NEW.id;
END;

/* Payments keep amount_paid_ngn in step automatically. */
CREATE TRIGGER IF NOT EXISTS trg_payment_insert
AFTER INSERT ON payments
BEGIN
  UPDATE event_bookings
     SET amount_paid_ngn = amount_paid_ngn + NEW.amount_ngn
   WHERE id = NEW.booking_id;
END;

CREATE TRIGGER IF NOT EXISTS trg_payment_delete
AFTER DELETE ON payments
BEGIN
  UPDATE event_bookings
     SET amount_paid_ngn = MAX(0, amount_paid_ngn - OLD.amount_ngn)
   WHERE id = OLD.booking_id;
END;

/* Audit trail is append-only. */
CREATE TRIGGER IF NOT EXISTS trg_audit_no_update
BEFORE UPDATE ON audit_log
BEGIN
  SELECT RAISE(ABORT, 'Audit log is append-only');
END;

CREATE TRIGGER IF NOT EXISTS trg_audit_no_delete
BEFORE DELETE ON audit_log
BEGIN
  SELECT RAISE(ABORT, 'Audit log is append-only');
END;
`;
