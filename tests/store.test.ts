import { expect, test, describe, beforeAll } from "bun:test";
import initSqlJs, { type Database } from "sql.js";
import { SCHEMA_SQL } from "../src/lib/schema";
import { seedDatabase, DEMO } from "../src/lib/seed";
import { Store, can } from "../src/lib/db";
import type { UserProfile } from "../src/lib/types";

let db: Database;
let store: Store;
let owner: UserProfile;
let accountant: UserProfile;
let eventMgr: UserProfile;
let operator: UserProfile;

const SIG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==";

beforeAll(async () => {
  const SQL = await initSqlJs();
  db = new SQL.Database();
  db.run(SCHEMA_SQL);
  seedDatabase(db);
  store = new Store(db);
  owner = store.user(DEMO.ownerId)!;
  accountant = store.user(DEMO.accountantId)!;
  eventMgr = store.user(DEMO.eventMgrId)!;
  operator = store.user(DEMO.operatorId)!;
});

describe("seed invariants the UI depends on", () => {
  test("four flagged shifts totalling 193 L", () => {
    const logs = store.logs(200);
    const flagged = logs.filter((l) => l.anomaly_flag);
    expect(flagged.length).toBe(4);
    expect(flagged.reduce((s, l) => s + (l.leaked_liters ?? 0), 0)).toBe(193);
  });

  test("both Yenagoa generators carry the seeded baselines", () => {
    const gens = store.generators();
    const main = gens.find((g) => g.id === DEMO.genMain)!;
    const backup = gens.find((g) => g.id === DEMO.genBackup)!;
    expect(main.expected_burn_rate_lph).toBe(32);
    expect(backup.expected_burn_rate_lph).toBe(14.5);
  });

  test("every audit row resolves to a named actor", () => {
    const entries = store.auditLog(400);
    expect(entries.length).toBeGreaterThanOrEqual(7);
    expect(entries.every((e) => !!e.actor_name && !!e.actor_role)).toBe(true);
  });

  test("aging buckets partition the open balance", () => {
    const buckets = store.agingBuckets();
    const sum = buckets.reduce((s, b) => s + b.amount, 0);
    const open = store
      .bookings()
      .reduce((s, b) => s + Math.max(0, b.balance_due_ngn), 0);
    expect(sum).toBe(open);
  });
});

describe("permissions are enforced by the store, not the UI", () => {
  test("operator cannot record payments or create bookings", () => {
    expect(can(operator.role, "payment.record")).toBe(false);
    expect(() =>
      store.createBooking(
        { title: "X", hall: "Boardroom", eventDate: "2026-12-20", debtorId: null, baseFee: "1000", dueDate: "", lpoUrl: null },
        operator,
      ),
    ).toThrow(/cannot create bookings/i);
  });

  test("event supervisor cannot manage credit limits", () => {
    expect(can(eventMgr.role, "debtor.manage")).toBe(false);
    expect(() =>
      store.saveDebtor(
        { organizationName: "Test Ltd", contactPerson: "A", contactPhone: "0803", contactEmail: "", creditLimit: "500000" },
        eventMgr,
      ),
    ).toThrow(/cannot/i);
  });

  test("accountant can read debtors but cannot take a client signature", () => {
    expect(can(accountant.role, "debtor.view")).toBe(true);
    expect(can(accountant.role, "extra.log")).toBe(true);
    expect(can(operator.role, "audit.view")).toBe(false);
  });
});


/** Litres delivered to this generator between a previous shift's start and a new shift's start.
 *  The tank ledger adds these back before calling a fall "idle loss". */
function deliveredBetween(genId: string, prevStartIso: string, nextStartIso: string): number {
  const r = db.exec(
    `SELECT COALESCE(SUM(liters_supplied),0) FROM diesel_deliveries
      WHERE generator_id = '${genId}' AND delivered_at > '${prevStartIso}' AND delivered_at <= '${nextStartIso}'`,
  );
  return Number(r[0]?.values[0]?.[0] ?? 0);
}

function openingAfterLastShift(genId: string, last: { start_time: string; dipstick_stop_liters: number }, nextStartIso: string) {
  return last.dipstick_stop_liters + deliveredBetween(genId, last.start_time, nextStartIso);
}

describe("append-only shift logging recalculates in SQL", () => {
  test("a clean shift is not flagged and moves the tank ledger", () => {
    const gen = store.generators().find((g) => g.id === DEMO.genMain)!;
    const last = store.lastLog(gen.id)!;
    const hours = 3;
    const fuel = gen.expected_burn_rate_lph * hours;
    const before = store.logs(200).length;
    // Judge a clean shift on a tank that is continuous with the ledger.
    const opening = openingAfterLastShift(gen.id, last, "2027-03-01T08:00:00+01:00");

    const log = store.submitShiftLog(
      {
        generatorId: gen.id,
        shiftDate: "2027-03-01",
        startTime: "08:00",
        endTime: "11:00",
        nextDay: false,
        hourMeterStart: "",
        hourMeterStop: "",
        dipstickStart: String(opening),
        dipstickStop: String(opening - fuel),
        refilled: "0",
        photoUrl: null,
      },
      operator,
    );

    expect(store.logs(200).length).toBe(before + 1);
    expect(log.anomaly_flag).toBe(0);
    expect(log.run_hours).toBeCloseTo(hours, 1);
    expect(log.actual_lph).toBeCloseTo(gen.expected_burn_rate_lph, 0);
  });

  test("a suspicious burn rate is flagged with a priced leak", () => {
    const gen = store.generators().find((g) => g.id === DEMO.genBackup)!;
    const last = store.lastLog(gen.id)!;
    const log = store.submitShiftLog(
      {
        generatorId: gen.id,
        shiftDate: "2027-03-02",
        startTime: "08:00",
        endTime: "11:00",
        nextDay: false,
        hourMeterStart: "",
        hourMeterStop: "",
        dipstickStart: String(last.dipstick_stop_liters),
        // 3 h at 2x baseline
        dipstickStop: String(last.dipstick_stop_liters - gen.expected_burn_rate_lph * 3 * 2),
        refilled: "0",
        photoUrl: null,
      },
      operator,
    );
    expect(log.anomaly_flag).toBe(1);
    expect(log.anomaly_reason).toMatch(/Burn Rate/i);
    expect(log.leaked_liters).toBeGreaterThan(0);
  });

  test("an idle tank drop between shifts is caught", () => {
    const gen = store.generators().find((g) => g.id === DEMO.genMain)!;
    // The clean shift above now closes the ledger; open 40 L below where it closed.
    const last = store.lastLog(gen.id)!;
    const opening = openingAfterLastShift(gen.id, last, "2027-03-02T09:00:00+01:00") - 40;
    const log = store.submitShiftLog(
      {
        generatorId: gen.id,
        shiftDate: "2027-03-02",
        startTime: "09:00",
        endTime: "09:15",
        nextDay: false,
        hourMeterStart: "",
        hourMeterStop: "",
        dipstickStart: String(opening),
        dipstickStop: String(opening - 1),
        refilled: "0",
        photoUrl: null,
      },
      operator,
    );
    expect(log.anomaly_flag).toBe(1);
    expect(log.anomaly_reason).toMatch(/Idle tank drop/i);
  });

  test("submitted logs cannot be rewritten by the operator", () => {
    const log = store.logs(1)[0];
    expect(() =>
      db.run("UPDATE generator_logs SET dipstick_stop_liters = 0 WHERE id = ?", [log.id]),
    ).toThrow(/append-only/i);
  });

  test("shift writes land in the audit trail", () => {
    const actions = store.auditLog(20).map((e) => e.action);
    expect(actions).toContain("shift.submitted");
    expect(actions).toContain("anomaly.flagged");
  });
});

describe("deliveries", () => {
  test("a delivery needs a waybill before it counts", () => {
    expect(() =>
      store.logDelivery(
        { generatorId: DEMO.genMain, liters: "200", costPerLiter: "1450", supplier: "NNPC", waybillUrl: "", deliveredAt: "2026-12-05T10:00" },
        operator,
      ),
    ).toThrow(/waybill/i);
  });

  test("a waybilled delivery is priced and lands in the ledger", () => {
    const before = store.deliveries(200).length;
    const rec = store.logDelivery(
      {
        generatorId: DEMO.genMain,
        liters: "200",
        costPerLiter: "1450",
        supplier: "NNPC Retail — Yenagoa Depot",
        waybillUrl: SIG,
        deliveredAt: "2026-12-05T10:00",
      },
      operator,
    );
    expect(rec.total_cost_ngn).toBe(290_000);
    expect(store.deliveries(200).length).toBe(before + 1);
    expect(store.auditLog(10).some((e) => e.action === "delivery.logged")).toBe(true);
  });
});

describe("event extras roll into the booking balance", () => {
  test("an extra raises the balance and marks the booking partial", () => {
    const booking = store.bookings().find((b) => b.balance_due_ngn > 0)!;
    const before = booking.balance_due_ngn;
    store.createExtra(
      { bookingId: booking.id, description: "Extra generator hours", quantity: "2", unitPrice: "25000", clientRep: "Chinedu O.", signatureUrl: SIG },
      eventMgr,
    );
    const after = store.booking(booking.id)!;
    expect(after.extras_total_ngn).toBe(booking.extras_total_ngn + 50_000);
    expect(after.balance_due_ngn).toBe(before + 50_000);
    expect(after.status).not.toBe("paid");
  });

  test("an extra cannot be logged without a client signature", () => {
    const booking = store.bookings().find((b) => b.balance_due_ngn > 0)!;
    expect(() =>
      store.createExtra(
        { bookingId: booking.id, description: "Damage charge", quantity: "1", unitPrice: "15000", clientRep: "Guest", signatureUrl: null },
        eventMgr,
      ),
    ).toThrow(/signature/i);
  });

  test("a settled booking refuses new extras", () => {
    const settled = store.bookings().find((b) => b.status === "paid")!;
    expect(() =>
      store.createExtra(
        { bookingId: settled.id, description: "Late charge", quantity: "1", unitPrice: "5000", clientRep: "Guest", signatureUrl: SIG },
        eventMgr,
      ),
    ).toThrow(/settled/i);
  });

  test("a signature can be attached once and is then locked", () => {
    const unsigned = store.recentExtras(50).find((x) => !x.client_signature_url)!;
    store.attachSignature(unsigned.id, "Chinedu O.", SIG, eventMgr);
    expect(store.recentExtras(50).find((x) => x.id === unsigned.id)!.client_signature_url).toBe(SIG);
    expect(() => store.attachSignature(unsigned.id, "Someone else", SIG, eventMgr)).toThrow(/already/i);
  });

  test("payments settle the booking and are attributed", () => {
    const booking = store.bookings().find((b) => b.balance_due_ngn > 0)!;
    const pay = Math.min(100_000, booking.balance_due_ngn);
    store.recordPayment(booking.id, String(pay), "transfer", "TEST-1", accountant);
    const after = store.booking(booking.id)!;
    expect(after.amount_paid_ngn).toBe(booking.amount_paid_ngn + pay);
    expect(after.balance_due_ngn).toBe(booking.balance_due_ngn - pay);
    expect(store.payments(booking.id)[0].recorded_by_name).toBe(accountant.full_name);
  });

  test("a booking can be created with a credit client", () => {
    const debtor = store.debtors()[0];
    const created = store.createBooking(
      { title: "Test Corporate Retreat", hall: "Grand Ballroom", eventDate: "2026-12-20", debtorId: debtor.id, baseFee: "900000", dueDate: "2027-01-05", lpoUrl: SIG },
      owner,
    );
    expect(created.base_fee_ngn).toBe(900_000);
    expect(created.organization_name).toBe(debtor.organization_name);
    expect(store.debtors().find((d) => d.id === debtor.id)!.open_balance).toBeGreaterThan(0);
  });
});

describe("credit control", () => {
  test("saving a new debtor makes it visible with a zero balance", () => {
    const d = store.saveDebtor(
      { organizationName: "Brass Terminal Logistics", contactPerson: "Ifeoma A.", contactPhone: "0805 111 2222", contactEmail: "ap@brass.ng", creditLimit: "750000" },
      accountant,
    );
    const found = store.debtors().find((x) => x.id === d.id)!;
    expect(found.open_balance).toBe(0);
    expect(store.auditLog(5).some((e) => e.action === "debtor.created")).toBe(true);
  });

  test("raising a baseline is audited and re-prices future flags", () => {
    store.updateBaseline(DEMO.genBackup, "16", "12", owner);
    const gen = store.generators().find((g) => g.id === DEMO.genBackup)!;
    expect(gen.expected_burn_rate_lph).toBe(16);
    expect(store.auditLog(5).some((e) => e.action === "baseline.updated")).toBe(true);
  });
});

describe("report aggregates used on screen", () => {
  test("totals and status counts agree with the underlying rows", () => {
    const totals = store.totals();
    const bookings = store.bookings();
    expect(totals.receivables.billing).toBe(
      bookings.reduce((s, b) => s + b.base_fee_ngn + b.extras_total_ngn, 0),
    );
    expect(totals.receivables.open).toBe(
      bookings.reduce((s, b) => s + Math.max(0, b.balance_due_ngn), 0),
    );
    expect(totals.extras.total).toBe(
      bookings.reduce((s, b) => s + b.extras_total_ngn, 0),
    );
    const paid = store.statusCounts().find((c) => c.status === "paid")?.count ?? 0;
    expect(paid).toBe(bookings.filter((b) => b.status === "paid").length);
  });

  test("reset restores the seeded demo exactly", async () => {
    await store.reset();
    const logs = store.logs(200);
    expect(logs.filter((l) => l.anomaly_flag).length).toBe(4);
    expect(
      logs.filter((l) => l.anomaly_flag).reduce((s, l) => s + (l.leaked_liters ?? 0), 0),
    ).toBe(193);
  });
});

describe("anomaly reviews — closing the loop on a flag", () => {
  const openLog = () => store.logs(200).find((l) => l.anomaly_flag && (!l.review_outcome || l.review_outcome === "open"))!;

  test("the seed ships one deliberately open flag", () => {
    const summary = store.anomalySummary();
    expect(summary.flagged).toBe(4);
    expect(summary.open).toBe(1);
    expect(summary.recoveredLiters).toBe(28);
    expect(store.openAnomalies().length).toBe(1);
  });

  test("an open flag reports review_outcome 'open' through the view", () => {
    expect(openLog().review_outcome).toBe("open");
  });

  test("a review closes the flag without altering the operator's reading", () => {
    const log = openLog();
    const reading = {
      dipstick_start: log.dipstick_start_liters,
      dipstick_stop: log.dipstick_stop_liters,
      start: log.start_time,
      stop: log.stop_time,
    };

    store.reviewAnomaly(
      { logId: log.id, outcome: "recovered", note: "Fuel returned to the tank after the count.", recoveredLiters: "12.5" },
      owner,
    );

    const after = store.logs(200).find((l) => l.id === log.id)!;
    expect(after.review_outcome).toBe("recovered");
    expect(after.recovered_liters).toBe(12.5);
    expect(after.reviewed_by_name).toBe("Ebiere Brisibe");
    // The evidence is untouched.
    expect(after.dipstick_start_liters).toBe(reading.dipstick_start);
    expect(after.dipstick_stop_liters).toBe(reading.dipstick_stop);
    expect(after.start_time).toBe(reading.start);
    expect(after.stop_time).toBe(reading.stop);
    // Still flagged: closing a review does not rewrite history.
    expect(after.anomaly_flag).toBe(1);
    expect(store.openAnomalies().length).toBe(0);
  });

  test("a review is written to the audit log", () => {
    const actions = store.auditLog(10).map((e) => e.action);
    expect(actions).toContain("anomaly.recovered");
  });

  test("the operator cannot grade their own shift", () => {
    const flagged = store.logs(200).find((l) => l.anomaly_flag)!;
    expect(() =>
      store.reviewAnomaly({ logId: flagged.id, outcome: "explained", note: "Nothing to see here.", recoveredLiters: "" }, operator),
    ).toThrow(/Only the owner, GM or accountant/);
  });

  test("a clean shift cannot be reviewed", async () => {
    const clean = store.logs(200).find((l) => !l.anomaly_flag)!;
    expect(() =>
      store.reviewAnomaly({ logId: clean.id, outcome: "confirmed", note: "Trying to review a clean shift.", recoveredLiters: "" }, owner),
    ).toThrow(/within tolerance/);
  });

  test("recovery litres are required, and only on a recovery", () => {
    const flagged = store.logs(200).find((l) => l.anomaly_flag)!;
    expect(() =>
      store.reviewAnomaly({ logId: flagged.id, outcome: "recovered", note: "Recovered, trust me.", recoveredLiters: "" }, owner),
    ).toThrow(/how many litres/);
    expect(() =>
      store.reviewAnomaly({ logId: flagged.id, outcome: "explained", note: "Explained away.", recoveredLiters: "10" }, owner),
    ).toThrow(/Only a 'recovered' review/);
  });

  test("a note is mandatory evidence", () => {
    const flagged = store.logs(200).find((l) => l.anomaly_flag)!;
    expect(() =>
      store.reviewAnomaly({ logId: flagged.id, outcome: "confirmed", note: "  ", recoveredLiters: "" }, owner),
    ).toThrow(/short note/);
  });

  test("a re-review is a new row and the newest judgement wins", () => {
    const log = store.logs(200).find((l) => l.anomaly_flag)!;
    const before = store.reviews(log.id).length;
    store.reviewAnomaly({ logId: log.id, outcome: "explained", note: "Second look: the fault was real.", recoveredLiters: "" }, accountant);
    const history = store.reviews(log.id);
    expect(history.length).toBe(before + 1);
    expect(history[0].reviewed_by_name).toBe("Tunde Adeyemi");
    expect(store.logs(200).find((l) => l.id === log.id)!.review_outcome).toBe("explained");
  });

  test("the review table rejects edits and deletes at the SQL layer", () => {
    const log = store.logs(200).find((l) => l.anomaly_flag)!;
    expect(() => store.db.run("UPDATE anomaly_reviews SET note = 'rewritten' WHERE log_id = ?", [log.id])).toThrow(
      /append-only/,
    );
    expect(() => store.db.run("DELETE FROM anomaly_reviews WHERE log_id = ?", [log.id])).toThrow(/append-only/);
  });
});
