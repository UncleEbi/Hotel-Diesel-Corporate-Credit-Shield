import initSqlJs, { type Database } from "sql.js";
import { SCHEMA_SQL } from "./schema";
import { seedEmpty, DEMO } from "./seed";
import type {
  AnomalyReview,
  AuditEntry,
  BookingStatus,
  CorporateDebtor,
  DieselDelivery,
  EventBooking,
  EventExtra,
  Generator,
  GeneratorLog,
  Payment,
  Property,
  ReviewOutcome,
  Role,
  UserProfile,
} from "./types";

/* ------------------------------------------------------------------ */
/* IndexedDB persistence                                              */
/* ------------------------------------------------------------------ */
const IDB_NAME = "leakage-shield";
const IDB_STORE = "state";
const IDB_KEY = "sqlite";

function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(IDB_STORE)) req.result.createObjectStore(IDB_STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGet(): Promise<Uint8Array | null> {
  try {
    const db = await openIdb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readonly");
      const req = tx.objectStore(IDB_STORE).get(IDB_KEY);
      req.onsuccess = () => resolve((req.result as Uint8Array | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

async function idbSet(bytes: Uint8Array): Promise<void> {
  try {
    const db = await openIdb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).put(bytes, IDB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (err) {
    console.warn("Could not persist demo database", err);
  }
}

/* ------------------------------------------------------------------ */
/* Permission matrix                                                  */
/* ------------------------------------------------------------------ */
export type Capability =
  | "dashboard.view"
  | "generator.log"
  | "delivery.log"
  | "delivery.manage"
  | "generator.manage"
  | "event.create"
  | "extra.log"
  | "extra.correct"
  | "payment.record"
  | "debtor.view"
  | "debtor.manage"
  | "audit.view"
  | "finance.export"
  | "anomaly.review";

const CAPABILITIES: Record<Role, Capability[]> = {
  owner_gm: [
    "dashboard.view",
    "generator.log",
    "delivery.log",
    "delivery.manage",
    "generator.manage",
    "event.create",
    "extra.log",
    "extra.correct",
    "payment.record",
    "debtor.view",
    "debtor.manage",
    "audit.view",
    "finance.export",
    "anomaly.review",
  ],
  accountant: [
    "dashboard.view",
    "delivery.log",
    "delivery.manage",
    "generator.manage",
    "event.create",
    "extra.log",
    "payment.record",
    "debtor.view",
    "debtor.manage",
    "audit.view",
    "finance.export",
    "anomaly.review",
  ],
  event_mgr: [
    "dashboard.view",
    "event.create",
    "extra.log",
    "debtor.view",
    "finance.export",
  ],
  gen_operator: ["dashboard.view", "generator.log", "delivery.log"],
};

export function can(role: Role, capability: Capability): boolean {
  return CAPABILITIES[role].includes(capability);
}

export function roleLabel(role: Role): string {
  return {
    owner_gm: "Owner / GM",
    accountant: "Chief Accountant",
    event_mgr: "Event Supervisor",
    gen_operator: "Gen. Operator",
  }[role];
}

export function roleScope(role: Role): string {
  return {
    owner_gm: "Full access to this property, exports and audit log",
    accountant: "Finance, debtors and payments. Shift logs are read-only",
    event_mgr: "Bookings, extras and client sign-off. No debtor balances",
    gen_operator: "Append-only shift and delivery logs. No edits",
  }[role];
}

/* ------------------------------------------------------------------ */
/* Store                                                              */
/* ------------------------------------------------------------------ */
function rows<T>(db: Database, sql: string, params: unknown[] = []): T[] {
  const stmt = db.prepare(sql);
  try {
    stmt.bind(params as never);
    const out: T[] = [];
    while (stmt.step()) out.push(stmt.getAsObject() as T);
    return out;
  } finally {
    stmt.free();
  }
}

function one<T>(db: Database, sql: string, params: unknown[] = []): T | null {
  return rows<T>(db, sql, params)[0] ?? null;
}

function uid(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return "id-" + Math.random().toString(36).slice(2) + Date.now().toString(36);
}

export interface ShiftLogInput {
  generatorId: string;
  shiftDate: string;
  startTime: string; // HH:MM
  endTime: string; // HH:MM, may be next day
  nextDay: boolean;
  hourMeterStart: string;
  hourMeterStop: string;
  dipstickStart: string;
  dipstickStop: string;
  refilled: string;
  photoUrl: string | null;
}

export interface DeliveryInput {
  generatorId: string | null;
  liters: string;
  costPerLiter: string;
  supplier: string;
  waybillUrl: string;
  deliveredAt: string; // HH:MM local today
}

export interface ExtraInput {
  bookingId: string;
  description: string;
  quantity: string;
  unitPrice: string;
  clientRep: string;
  signatureUrl: string | null;
}

export interface BookingInput {
  title: string;
  hall: string;
  eventDate: string;
  debtorId: string | null;
  baseFee: string;
  dueDate: string;
  lpoUrl: string | null;
}

export class Store {
  readonly db: Database;
  readonly propertyId: string;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(db: Database) {
    this.db = db;
    const prop = one<{ id: string }>(db, "SELECT id FROM properties LIMIT 1");
    this.propertyId = prop?.id ?? DEMO.propertyId;
    seedEmpty(db);
  }

  static async load(): Promise<Store> {
    // Served from public/ (copied by scripts/sync-wasm.mjs) so the bundler never
    // has to treat a .wasm file as a JS module.
    const SQL = await initSqlJs({ locateFile: () => `${import.meta.env.BASE_URL}sql-wasm.wasm` });
    const saved = await idbGet();
    let db: Database;
    if (saved && saved.byteLength > 0) {
      try {
        db = new SQL.Database(saved);
        rows(db, "SELECT 1 FROM properties LIMIT 1");
      } catch {
        db = new SQL.Database();
      }
    } else {
      db = new SQL.Database();
    }
    db.run(SCHEMA_SQL);
    const store = new Store(db);
    await store.saveNow();
    return store;
  }

  schedule(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => void this.saveNow(), 160);
  }

  async saveNow(): Promise<void> {
    await idbSet(this.db.export());
  }

  async reset(): Promise<void> {
    this.db.run("DROP VIEW IF EXISTS v_generator_logs; DROP VIEW IF EXISTS v_generator_log_metrics;");
    const tables = rows<{ name: string }>(
      this.db,
      "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'",
    );
    this.db.run("PRAGMA foreign_keys = OFF");
    for (const t of tables) this.db.run(`DROP TABLE IF EXISTS "${t.name}"`);
    this.db.run(SCHEMA_SQL);
    seedEmpty(this.db);
    await this.saveNow();
  }

  audit(actor: UserProfile, action: string, entity: string, entityId: string | null, detail: string): void {
    this.db.run(
      `INSERT INTO audit_log (property_id, actor_id, action, entity, entity_id, detail)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [this.propertyId, actor.id, action, entity, entityId, detail],
    );
  }

  /* ---------------------------- reads ---------------------------- */
  property(): Property {
    return one<Property>(this.db, "SELECT * FROM properties WHERE id = ?", [this.propertyId])!;
  }

  users(): UserProfile[] {
    return rows<UserProfile>(
      this.db,
      "SELECT * FROM user_profiles WHERE property_id = ? ORDER BY CASE role WHEN 'owner_gm' THEN 0 WHEN 'accountant' THEN 1 WHEN 'event_mgr' THEN 2 ELSE 3 END",
      [this.propertyId],
    );
  }

  user(id: string): UserProfile | null {
    return one<UserProfile>(this.db, "SELECT * FROM user_profiles WHERE id = ?", [id]);
  }

  generators(): (Generator & { leak_liters?: number; flagged_shifts?: number })[] {
    return rows<Generator & { leak_liters: number; flagged_shifts: number }>(
      this.db,
      `SELECT g.*,
        COALESCE((SELECT SUM(l.leaked_liters) FROM v_generator_logs l WHERE l.generator_id = g.id), 0) AS leak_liters,
        COALESCE((SELECT COUNT(*) FROM v_generator_logs l WHERE l.generator_id = g.id AND l.anomaly_flag = 1), 0) AS flagged_shifts
       FROM generators g WHERE g.property_id = ? ORDER BY g.kva_rating DESC`,
      [this.propertyId],
    );
  }

  logs(limit = 200): GeneratorLog[] {
    return rows<GeneratorLog>(
      this.db,
      `SELECT * FROM v_generator_logs WHERE property_id = ? ORDER BY start_time DESC LIMIT ?`,
      [this.propertyId, limit],
    );
  }

  lastLog(generatorId: string): GeneratorLog | null {
    return one<GeneratorLog>(
      this.db,
      `SELECT * FROM v_generator_logs WHERE property_id = ? AND generator_id = ? ORDER BY start_time DESC LIMIT 1`,
      [this.propertyId, generatorId],
    );
  }

  deliveries(limit = 200): DieselDelivery[] {
    return rows<DieselDelivery>(
      this.db,
      `SELECT d.*, g.name AS generator_name, u.full_name AS logged_by_name
       FROM diesel_deliveries d
       LEFT JOIN generators g ON g.id = d.generator_id
       LEFT JOIN user_profiles u ON u.id = d.logged_by
       WHERE d.property_id = ? ORDER BY d.delivered_at DESC LIMIT ?`,
      [this.propertyId, limit],
    );
  }

  debtors(): CorporateDebtor[] {
    return rows<CorporateDebtor>(
      this.db,
      `SELECT d.*,
        COALESCE(SUM(CASE WHEN b.balance_due_ngn > 0 THEN b.balance_due_ngn ELSE 0 END), 0) AS open_balance,
        COALESCE(SUM(CASE WHEN b.balance_due_ngn > 0 AND b.status = 'overdue' THEN b.balance_due_ngn ELSE 0 END), 0) AS overdue_balance,
        COUNT(b.id) AS booking_count
       FROM corporate_debtors d
       LEFT JOIN event_bookings b ON b.debtor_id = d.id
       WHERE d.property_id = ?
       GROUP BY d.id
       ORDER BY overdue_balance DESC, open_balance DESC`,
      [this.propertyId],
    );
  }

  bookings(): EventBooking[] {
    return rows<EventBooking>(
      this.db,
      `SELECT b.*, d.organization_name, d.contact_phone,
        (SELECT COUNT(*) FROM event_extras x WHERE x.booking_id = b.id) AS extras_count,
        CAST(julianday(date('now','+1 hour')) - julianday(b.due_date) AS INTEGER) AS days_overdue
       FROM event_bookings b
       LEFT JOIN corporate_debtors d ON d.id = b.debtor_id
       WHERE b.property_id = ?
       ORDER BY b.event_date DESC`,
      [this.propertyId],
    );
  }

  booking(id: string): EventBooking | null {
    return one<EventBooking>(
      this.db,
      `SELECT b.*, d.organization_name, d.contact_phone,
        CAST(julianday(date('now','+1 hour')) - julianday(b.due_date) AS INTEGER) AS days_overdue
       FROM event_bookings b LEFT JOIN corporate_debtors d ON d.id = b.debtor_id
       WHERE b.id = ?`,
      [id],
    );
  }

  extras(bookingId: string): EventExtra[] {
    return rows<EventExtra>(
      this.db,
      `SELECT x.*, u.full_name AS logged_by_name
       FROM event_extras x LEFT JOIN user_profiles u ON u.id = x.logged_by
       WHERE x.booking_id = ? ORDER BY x.created_at ASC`,
      [bookingId],
    );
  }

  recentExtras(limit = 8): EventExtra[] {
    return rows<EventExtra>(
      this.db,
      `SELECT x.*, u.full_name AS logged_by_name, b.event_title
       FROM event_extras x
       LEFT JOIN user_profiles u ON u.id = x.logged_by
       LEFT JOIN event_bookings b ON b.id = x.booking_id
       WHERE x.property_id = ? ORDER BY x.created_at DESC LIMIT ?`,
      [this.propertyId, limit],
    );
  }

  payments(bookingId?: string, limit = 100): Payment[] {
    if (bookingId) {
      return rows<Payment>(
        this.db,
        `SELECT p.*, u.full_name AS recorded_by_name FROM payments p
         LEFT JOIN user_profiles u ON u.id = p.recorded_by
         WHERE p.booking_id = ? ORDER BY p.received_at DESC`,
        [bookingId],
      );
    }
    return rows<Payment>(
      this.db,
      `SELECT p.*, u.full_name AS recorded_by_name, b.event_title FROM payments p
       LEFT JOIN user_profiles u ON u.id = p.recorded_by
       LEFT JOIN event_bookings b ON b.id = p.booking_id
       WHERE p.property_id = ? ORDER BY p.received_at DESC LIMIT ?`,
      [this.propertyId, limit],
    );
  }

  auditLog(limit = 60): AuditEntry[] {
    return rows<AuditEntry>(
      this.db,
      `SELECT a.*, u.full_name AS actor_name, u.role AS actor_role
       FROM audit_log a LEFT JOIN user_profiles u ON u.id = a.actor_id
       WHERE a.property_id = ? ORDER BY a.created_at DESC, a.id DESC LIMIT ?`,
      [this.propertyId, limit],
    );
  }

  reviews(logId: string): AnomalyReview[] {
    return rows<AnomalyReview>(
      this.db,
      `SELECT r.*, u.full_name AS reviewed_by_name
       FROM anomaly_reviews r LEFT JOIN user_profiles u ON u.id = r.reviewed_by
       WHERE r.log_id = ? ORDER BY r.created_at DESC, r.rowid DESC`,
      [logId],
    );
  }

  /* ---------------------------- writes --------------------------- */
  reviewAnomaly(
    input: { logId: string; outcome: ReviewOutcome; note: string; recoveredLiters: string },
    actor: UserProfile,
  ): AnomalyReview {
    if (!can(actor.role, "anomaly.review"))
      throw new Error("Only the owner, GM or accountant can review a flagged shift.");

    const log = one<{ id: string; anomaly_flag: number; generator_name: string; shift_date: string }>(
      this.db,
      "SELECT id, anomaly_flag, generator_name, shift_date FROM v_generator_logs WHERE id = ? AND property_id = ?",
      [input.logId, this.propertyId],
    );
    if (!log) throw new Error("That shift log does not exist on this property.");
    if (!log.anomaly_flag) throw new Error("That shift was within tolerance — there is nothing to review.");

    const note = input.note.trim();
    if (note.length < 4) throw new Error("Write a short note saying what you found.");

    const recovered = input.recoveredLiters.trim() === "" ? 0 : Number(input.recoveredLiters);
    if (!Number.isFinite(recovered) || recovered < 0)
      throw new Error("Recovered litres must be zero or more.");
    if (input.outcome !== "recovered" && recovered > 0)
      throw new Error("Only a 'recovered' review can carry litres back.");
    if (input.outcome === "recovered" && recovered <= 0)
      throw new Error("Enter how many litres were recovered, or choose a different outcome.");

    const id = uid();
    this.db.run(
      `INSERT INTO anomaly_reviews (id, property_id, log_id, outcome, note, recovered_liters, reviewed_by)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id, this.propertyId, input.logId, input.outcome, note, recovered, actor.id],
    );
    this.audit(
      actor,
      `anomaly.${input.outcome}`,
      "generator_log",
      input.logId,
      `${log.generator_name} shift ${log.shift_date}: ${input.outcome}${recovered > 0 ? `, ${recovered} L recovered` : ""} — ${note}`,
    );
    this.schedule();
    return one<AnomalyReview>(this.db, "SELECT * FROM anomaly_reviews WHERE id = ?", [id])!;
  }

  /** Flagged shifts still needing a judgement, newest first. */
  openAnomalies(limit = 200): GeneratorLog[] {
    return rows<GeneratorLog>(
      this.db,
      `SELECT * FROM v_generator_logs
        WHERE property_id = ? AND anomaly_flag = 1
          AND COALESCE(review_outcome, 'open') = 'open'
        ORDER BY start_time DESC LIMIT ?`,
      [this.propertyId, limit],
    );
  }

  /** Monthly review ledger: what was flagged, what closed, what came back. */
  anomalySummary(): {
    flagged: number;
    open: number;
    confirmed: number;
    recovered: number;
    explained: number;
    recoveredLiters: number;
    recoveredValue: number;
    openValue: number;
  } {
    const price = this.property().diesel_price_ngn;
    const all = rows<GeneratorLog>(
      this.db,
      "SELECT * FROM v_generator_logs WHERE property_id = ? AND anomaly_flag = 1",
      [this.propertyId],
    );
    let open = 0,
      confirmed = 0,
      recovered = 0,
      explained = 0,
      recoveredLiters = 0,
      openValue = 0;
    for (const l of all) {
      const outcome = l.review_outcome ?? "open";
      if (outcome === "open") {
        open += 1;
        openValue += (l.leaked_liters ?? 0) * price;
      } else if (outcome === "confirmed") confirmed += 1;
      else if (outcome === "explained") explained += 1;
      else if (outcome === "recovered") {
        recovered += 1;
        recoveredLiters += l.recovered_liters ?? 0;
      }
    }
    return {
      flagged: all.length,
      open,
      confirmed,
      recovered,
      explained,
      recoveredLiters,
      recoveredValue: recoveredLiters * price,
      openValue,
    };
  }

  submitShiftLog(input: ShiftLogInput, actor: UserProfile): GeneratorLog {
    if (!can(actor.role, "generator.log")) throw new Error("Your role cannot submit shift logs.");
    const gen = one<Generator>(this.db, "SELECT * FROM generators WHERE id = ? AND property_id = ?", [
      input.generatorId,
      this.propertyId,
    ]);
    if (!gen) throw new Error("Generator not found.");

    const dipStart = Number(input.dipstickStart);
    const dipStop = Number(input.dipstickStop);
    const refill = Number(input.refilled || 0);
    if (!Number.isFinite(dipStart) || !Number.isFinite(dipStop)) throw new Error("Enter both dipstick readings.");
    if (dipStart < 0 || dipStop < 0) throw new Error("Dipstick readings cannot be negative.");
    if (refill < 0) throw new Error("Refill quantity cannot be negative.");
    if (dipStart > gen.tank_capacity_liters + 1)
      throw new Error(`Dipstick start exceeds tank capacity (${gen.tank_capacity_liters} L).`);

    const hmStart = input.hourMeterStart.trim() === "" ? null : Number(input.hourMeterStart);
    const hmStop = input.hourMeterStop.trim() === "" ? null : Number(input.hourMeterStop);
    if (hmStart !== null && hmStop !== null && hmStop <= hmStart)
      throw new Error("Hour meter stop must be greater than start.");

    const start = new Date(`${input.shiftDate}T${input.startTime}:00+01:00`);
    const stop = new Date(`${input.shiftDate}T${input.endTime}:00+01:00`);
    if (input.nextDay || stop <= start) stop.setDate(stop.getDate() + 1);
    if (stop <= start) throw new Error("Stop time must be after start time.");

    // Same-generator overlap guard (applies to new entries only).
    const overlap = one<{ id: string }>(
      this.db,
      `SELECT id FROM generator_logs
       WHERE generator_id = ? AND start_time < ? AND stop_time > ?`,
      [input.generatorId, stop.toISOString(), start.toISOString()],
    );
    if (overlap) throw new Error("This shift overlaps an existing log for the same generator.");

    const id = uid();
    this.db.run(
      `INSERT INTO generator_logs
        (id, property_id, generator_id, shift_date, start_time, stop_time,
         hour_meter_start, hour_meter_stop, dipstick_start_liters, dipstick_stop_liters,
         refilled_during_shift_liters, dipstick_photo_url, logged_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        this.propertyId,
        input.generatorId,
        input.shiftDate,
        start.toISOString(),
        stop.toISOString(),
        hmStart,
        hmStop,
        dipStart,
        dipStop,
        refill,
        input.photoUrl,
        actor.id,
      ],
    );

    const log = one<GeneratorLog>(this.db, "SELECT * FROM v_generator_logs WHERE id = ?", [id])!;
    this.audit(
      actor,
      "shift.submitted",
      "generator_log",
      id,
      `${log.generator_name} shift logged: ${log.run_hours?.toFixed(1)}h, ${log.fuel_consumed_liters?.toFixed(1)} L consumed${log.anomaly_flag ? " — flagged" : ""}`,
    );
    if (log.anomaly_flag) {
      this.audit(actor, "anomaly.flagged", "generator_log", id, `${log.generator_name}: ${log.anomaly_reason}`);
    }
    this.schedule();
    return log;
  }

  logDelivery(input: DeliveryInput, actor: UserProfile): DieselDelivery {
    if (!can(actor.role, "delivery.log")) throw new Error("Your role cannot log deliveries.");
    const litersValue = Number(input.liters);
    const price = Number(input.costPerLiter);
    if (!Number.isFinite(litersValue) || litersValue <= 0) throw new Error("Enter the litres supplied.");
    if (!Number.isFinite(price) || price <= 0) throw new Error("Enter the cost per litre.");
    if (!input.supplier.trim()) throw new Error("Enter the supplier name.");
    if (!input.waybillUrl) throw new Error("A waybill photo is required for every delivery.");

    const id = uid();
    const deliveredAt = new Date(`${input.deliveredAt}:00+01:00`).toISOString();
    this.db.run(
      `INSERT INTO diesel_deliveries
        (id, property_id, generator_id, liters_supplied, cost_per_liter_ngn, supplier_name,
         waybill_photo_url, logged_by, delivered_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        this.propertyId,
        input.generatorId,
        litersValue,
        price,
        input.supplier.trim(),
        input.waybillUrl,
        actor.id,
        deliveredAt,
      ],
    );
    this.audit(
      actor,
      "delivery.logged",
      "diesel_delivery",
      id,
      `${litersValue} L AGO from ${input.supplier.trim()} at ₦${price.toLocaleString()}/L`,
    );
    this.schedule();
    return one<DieselDelivery>(this.db, "SELECT * FROM diesel_deliveries WHERE id = ?", [id])!;
  }

  createExtra(input: ExtraInput, actor: UserProfile): EventExtra {
    if (!can(actor.role, "extra.log")) throw new Error("Your role cannot log extras.");
    const booking = this.booking(input.bookingId);
    if (!booking) throw new Error("Booking not found.");
    if (booking.status === "paid" && actor.role === "event_mgr")
      throw new Error("This booking is settled. Ask an accountant to reopen it.");
    const qty = Number(input.quantity);
    const unit = Number(input.unitPrice);
    if (!input.description.trim()) throw new Error("Describe the extra item.");
    if (!Number.isInteger(qty) || qty <= 0) throw new Error("Quantity must be a whole number above zero.");
    if (!Number.isFinite(unit) || unit < 0) throw new Error("Enter a valid unit price.");
    if (!input.clientRep.trim()) throw new Error("Enter the client representative's name.");
    if (!input.signatureUrl) throw new Error("Capture the client's signature before saving.");

    const id = uid();
    this.db.run(
      `INSERT INTO event_extras
        (id, booking_id, property_id, item_description, quantity, unit_price_ngn,
         client_rep_name, client_signature_url, logged_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        input.bookingId,
        this.propertyId,
        input.description.trim(),
        qty,
        unit,
        input.clientRep.trim(),
        input.signatureUrl,
        actor.id,
      ],
    );
    const extra = one<EventExtra>(this.db, "SELECT * FROM event_extras WHERE id = ?", [id])!;
    this.audit(
      actor,
      "extra.logged",
      "event_extra",
      id,
      `${input.description.trim()} (${qty} × ₦${unit.toLocaleString()}) added to ${booking.event_title}. Signed by ${input.clientRep.trim()}`,
    );
    this.schedule();
    return extra;
  }

  attachSignature(extraId: string, clientRep: string, signatureUrl: string, actor: UserProfile): void {
    if (!can(actor.role, "extra.log")) throw new Error("Your role cannot attach a client signature.");
    if (!clientRep.trim()) throw new Error("Enter the representative's name.");
    if (!signatureUrl) throw new Error("Capture the signature first.");
    const extra = one<EventExtra>(this.db, "SELECT * FROM event_extras WHERE id = ?", [extraId]);
    if (!extra) throw new Error("Extra not found.");
    if (extra.client_signature_url) throw new Error("This extra already carries a signature.");
    this.db.run(
      "UPDATE event_extras SET client_rep_name = ?, client_signature_url = ? WHERE id = ?",
      [clientRep.trim(), signatureUrl, extraId],
    );
    this.audit(
      actor,
      "extra.signed",
      "event_extra",
      extraId,
      `${extra.item_description} signed by ${clientRep.trim()}`,
    );
    this.schedule();
  }

  createBooking(input: BookingInput, actor: UserProfile): EventBooking {
    if (!can(actor.role, "event.create")) throw new Error("Your role cannot create bookings.");
    if (!input.title.trim()) throw new Error("Enter the event title.");
    if (!input.hall.trim()) throw new Error("Choose a hall.");
    if (!input.eventDate) throw new Error("Pick the event date.");
    const base = Number(input.baseFee);
    if (!Number.isFinite(base) || base < 0) throw new Error("Enter a valid base fee.");

    const id = uid();
    this.db.run(
      `INSERT INTO event_bookings
        (id, property_id, debtor_id, event_title, hall_name, event_date, base_fee_ngn,
         extras_total_ngn, amount_paid_ngn, due_date, status, lpo_photo_url, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, ?, 'unpaid', ?, ?)`,
      [
        id,
        this.propertyId,
        input.debtorId,
        input.title.trim(),
        input.hall.trim(),
        input.eventDate,
        base,
        input.dueDate || null,
        input.lpoUrl,
        actor.id,
      ],
    );
    const booking = this.booking(id)!;
    this.audit(actor, "booking.created", "event_booking", id, `${booking.event_title} booked in ${booking.hall_name} at ₦${base.toLocaleString()}`);
    this.schedule();
    return booking;
  }

  recordPayment(bookingId: string, amount: string, method: string, reference: string, actor: UserProfile): Payment {
    if (!can(actor.role, "payment.record")) throw new Error("Only the owner or accountant can record payments.");
    const booking = this.booking(bookingId);
    if (!booking) throw new Error("Booking not found.");
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) throw new Error("Enter a payment amount above zero.");
    const id = uid();
    this.db.run(
      `INSERT INTO payments (id, property_id, booking_id, amount_ngn, method, reference, received_at, recorded_by)
       VALUES (?, ?, ?, ?, ?, ?, date('now','+1 hour'), ?)`,
      [id, this.propertyId, bookingId, value, method, reference.trim() || null, actor.id],
    );
    this.audit(
      actor,
      "payment.recorded",
      "payment",
      id,
      `₦${value.toLocaleString()} recorded for ${booking.event_title}${reference.trim() ? ` (${reference.trim()})` : ""}`,
    );
    this.schedule();
    return one<Payment>(this.db, "SELECT * FROM payments WHERE id = ?", [id])!;
  }

  saveDebtor(
    input: {
      id?: string;
      organizationName: string;
      contactPerson: string;
      contactPhone: string;
      contactEmail: string;
      creditLimit: string;
    },
    actor: UserProfile,
  ): CorporateDebtor {
    if (!can(actor.role, "debtor.manage")) throw new Error("Your role cannot change debtor accounts.");
    if (!input.organizationName.trim()) throw new Error("Enter the organisation name.");
    if (!input.contactPerson.trim()) throw new Error("Enter a contact person.");
    const phone = input.contactPhone.replace(/[^\d+ ]/g, "").trim();
    if (phone.replace(/\D/g, "").length < 10) throw new Error("Enter a valid Nigerian phone number.");
    const limit = Number(input.creditLimit);
    if (!Number.isFinite(limit) || limit < 0) throw new Error("Enter a valid credit limit.");

    if (input.id) {
      const existing = one<CorporateDebtor>(this.db, "SELECT * FROM corporate_debtors WHERE id = ?", [input.id]);
      if (!existing) throw new Error("Debtor not found.");
      this.db.run(
        `UPDATE corporate_debtors SET organization_name = ?, contact_person = ?, contact_phone = ?,
          contact_email = ?, credit_limit_ngn = ? WHERE id = ?`,
        [input.organizationName.trim(), input.contactPerson.trim(), phone, input.contactEmail.trim() || null, limit, input.id],
      );
      this.audit(actor, "credit.updated", "corporate_debtor", input.id, `Credit limit set to ₦${limit.toLocaleString()} for ${input.organizationName.trim()}`);
      this.schedule();
      return one<CorporateDebtor>(this.db, "SELECT * FROM corporate_debtors WHERE id = ?", [input.id])!;
    }
    const id = uid();
    this.db.run(
      `INSERT INTO corporate_debtors
        (id, property_id, organization_name, contact_person, contact_phone, contact_email, credit_limit_ngn)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id, this.propertyId, input.organizationName.trim(), input.contactPerson.trim(), phone, input.contactEmail.trim() || null, limit],
    );
    this.audit(actor, "debtor.created", "corporate_debtor", id, `${input.organizationName.trim()} added with a ₦${limit.toLocaleString()} credit limit`);
    this.schedule();
    return one<CorporateDebtor>(this.db, "SELECT * FROM corporate_debtors WHERE id = ?", [id])!;
  }

  updateBaseline(generatorId: string, expected: string, tolerance: string, actor: UserProfile): void {
    if (!can(actor.role, "generator.manage")) throw new Error("Your role cannot change generator baselines.");
    const exp = Number(expected);
    const tol = Number(tolerance);
    if (!Number.isFinite(exp) || exp <= 0) throw new Error("Baseline burn rate must be above zero.");
    if (!Number.isFinite(tol) || tol < 0 || tol > 100) throw new Error("Tolerance must be between 0 and 100%.");
    const gen = one<Generator>(this.db, "SELECT * FROM generators WHERE id = ?", [generatorId]);
    if (!gen) throw new Error("Generator not found.");
    this.db.run("UPDATE generators SET expected_burn_rate_lph = ?, tolerance_pct = ? WHERE id = ?", [exp, tol, generatorId]);
    this.audit(actor, "baseline.updated", "generator", generatorId, `${gen.name}: baseline ${exp} L/hr, tolerance ${tol}%`);
    this.schedule();
  }

  reflagAll(): void {
    this.db.run(
      `UPDATE generator_logs SET anomaly_flag = 0, anomaly_reason = NULL;
       UPDATE generator_logs SET anomaly_flag = 1 WHERE id IN (SELECT id FROM v_generator_log_metrics WHERE computed_flag = 1);`,
    );
    this.schedule();
  }

  totals() {
    const p = this.property();
    const diesel = one<{ liters: number; spend: number; deliveries: number }>(
      this.db,
      `SELECT COALESCE(SUM(liters_supplied),0) AS liters, COALESCE(SUM(total_cost_ngn),0) AS spend, COUNT(*) AS deliveries
       FROM diesel_deliveries WHERE property_id = ? AND delivered_at >= date('now','-30 days')`,
      [this.propertyId],
    )!;
    const leak = one<{ leak_liters: number; flagged: number; shifts: number; consumed: number }>(
      this.db,
      `SELECT COALESCE(SUM(leaked_liters),0) AS leak_liters,
        COALESCE(SUM(anomaly_flag),0) AS flagged, COUNT(*) AS shifts,
        COALESCE(SUM(fuel_consumed_liters),0) AS consumed
       FROM v_generator_logs WHERE property_id = ? AND start_time >= datetime('now','-30 days')`,
      [this.propertyId],
    )!;
    const receivables = one<{ open: number; overdue: number; paid: number; billing: number }>(
      this.db,
      `SELECT
        COALESCE(SUM(CASE WHEN balance_due_ngn > 0 THEN balance_due_ngn ELSE 0 END),0) AS open,
        COALESCE(SUM(CASE WHEN balance_due_ngn > 0 AND status = 'overdue' THEN balance_due_ngn ELSE 0 END),0) AS overdue,
        COALESCE(SUM(amount_paid_ngn),0) AS paid,
        COALESCE(SUM(base_fee_ngn + extras_total_ngn),0) AS billing
       FROM event_bookings WHERE property_id = ?`,
      [this.propertyId],
    )!;
    const extras = one<{ total: number; unsigned: number; count: number }>(
      this.db,
      `SELECT COALESCE(SUM(line_total_ngn),0) AS total,
        COALESCE(SUM(CASE WHEN client_signature_url IS NULL THEN line_total_ngn ELSE 0 END),0) AS unsigned,
        COUNT(*) AS count
       FROM event_extras WHERE property_id = ?`,
      [this.propertyId],
    )!;
    return {
      diesel,
      leak: { ...leak, leak_value: leak.leak_liters * p.diesel_price_ngn },
      receivables,
      extras,
      price: p.diesel_price_ngn,
    };
  }

  agingBuckets(): { label: string; amount: number; count: number }[] {
    const all = rows<{ bucket: string; amount: number }>(
      this.db,
      `SELECT CASE
          WHEN days <= 0 THEN 'current'
          WHEN days <= 30 THEN '1-30'
          WHEN days <= 60 THEN '31-60'
          ELSE '60+' END AS bucket,
        SUM(balance_due_ngn) AS amount
       FROM (
         SELECT balance_due_ngn,
           CAST(julianday(date('now','+1 hour')) - julianday(due_date) AS INTEGER) AS days
         FROM event_bookings
         WHERE property_id = ? AND balance_due_ngn > 0 AND due_date IS NOT NULL
       ) GROUP BY bucket`,
      [this.propertyId],
    );
    const labelMap: Record<string, string> = {
      current: "Not due",
      "1-30": "1–30 days",
      "31-60": "31–60 days",
      "60+": "60+ days",
    };
    const counts = rows<{ bucket: string; c: number }>(
      this.db,
      `SELECT CASE
          WHEN days <= 0 THEN 'current'
          WHEN days <= 30 THEN '1-30'
          WHEN days <= 60 THEN '31-60'
          ELSE '60+' END AS bucket, COUNT(*) AS c
       FROM (
         SELECT CAST(julianday(date('now','+1 hour')) - julianday(due_date) AS INTEGER) AS days
         FROM event_bookings
         WHERE property_id = ? AND balance_due_ngn > 0 AND due_date IS NOT NULL
       ) GROUP BY bucket`,
      [this.propertyId],
    );
    const order = ["current", "1-30", "31-60", "60+"];
    return order.map((key) => ({
      label: labelMap[key],
      amount: all.find((r) => r.bucket === key)?.amount ?? 0,
      count: counts.find((r) => r.bucket === key)?.c ?? 0,
    }));
  }

  statusCounts(): { status: BookingStatus; count: number; amount: number }[] {
    return rows<{ status: BookingStatus; count: number; amount: number }>(
      this.db,
      `SELECT status, COUNT(*) AS count, COALESCE(SUM(MAX(balance_due_ngn,0)),0) AS amount
       FROM event_bookings WHERE property_id = ? GROUP BY status`,
      [this.propertyId],
    );
  }
}
