import type { Database } from "sql.js";

const WAT_OFFSET = "+01:00";

function dateOnly(offsetDays: number, base = new Date()): string {
  const d = new Date(base.getTime() + offsetDays * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Lagos",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

function at(offsetDays: number, time: string): string {
  return `${dateOnly(offsetDays)}T${time}:00${WAT_OFFSET}`;
}

function stamp(offsetDays: number, time: string): string {
  return at(offsetDays, time).replace(WAT_OFFSET, ".000Z");
}

function esc(value: string): string {
  return value.replace(/'/g, "''");
}

/** Small deterministic SVG pen signature, stored as a data URL. */
export function signatureDataUrl(seed: string): string {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const rand = () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h >>> 0) % 1000) / 1000;
  };
  const pts: string[] = [];
  let x = 30;
  let y = 62;
  pts.push(`M ${x} ${y}`);
  for (let i = 0; i < 9; i++) {
    const nx = 30 + i * 26 + rand() * 14;
    const ny = 28 + rand() * 46;
    const cx = x + 16 + rand() * 10;
    const cy = 18 + rand() * 54;
    pts.push(`Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${nx.toFixed(1)} ${ny.toFixed(1)}`);
    x = nx;
    y = ny;
  }
  const underline = `M 34 ${(y + 14).toFixed(1)} C 90 ${(y + 6).toFixed(1)}, 200 ${(y + 20).toFixed(1)}, 276 ${(y - 2).toFixed(1)}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="110" viewBox="0 0 320 110"><rect width="320" height="110" fill="none"/><path d="${pts.join(" ")}" fill="none" stroke="#12333b" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" opacity="0.9"/><path d="${underline}" fill="none" stroke="#12333b" stroke-width="2" stroke-linecap="round" opacity="0.8"/></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function waybillDataUrl(supplier: string, litersValue: number, day: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="480" viewBox="0 0 720 480">
  <rect width="720" height="480" fill="#f7f5ee"/>
  <rect x="24" y="24" width="672" height="432" fill="none" stroke="#c9c1ad" stroke-width="2" stroke-dasharray="8 6"/>
  <text x="60" y="88" font-family="Georgia, serif" font-size="30" fill="#243c34">Waybill / Delivery Note</text>
  <text x="60" y="118" font-family="monospace" font-size="14" fill="#8a8371">DIESEL (AGO) — BULK SUPPLY</text>
  <line x1="60" y1="140" x2="660" y2="140" stroke="#c9c1ad" stroke-width="2"/>
  <text x="60" y="186" font-family="monospace" font-size="16" fill="#243c34">SUPPLIER</text>
  <text x="220" y="186" font-family="monospace" font-size="16" fill="#111">${esc(supplier)}</text>
  <text x="60" y="226" font-family="monospace" font-size="16" fill="#243c34">QUANTITY</text>
  <text x="220" y="226" font-family="monospace" font-size="16" fill="#111">${litersValue.toLocaleString()} LITRES</text>
  <text x="60" y="266" font-family="monospace" font-size="16" fill="#243c34">DATE</text>
  <text x="220" y="266" font-family="monospace" font-size="16" fill="#111">${esc(day)}</text>
  <text x="60" y="306" font-family="monospace" font-size="16" fill="#243c34">TRUCK</text>
  <text x="220" y="306" font-family="monospace" font-size="16" fill="#111">BDL 428 XA</text>
  <text x="60" y="392" font-family="monospace" font-size="13" fill="#8a8371">Received in good order</text>
  <path d="M 420 384 C 470 356, 520 404, 580 368" fill="none" stroke="#2b4a5e" stroke-width="2.4"/>
  <text x="420" y="426" font-family="monospace" font-size="12" fill="#8a8371">Store keeper signature</text>
  <text x="560" y="426" font-family="monospace" font-size="22" fill="#b3452f" transform="rotate(-8 560 426)" opacity="0.75">PAID</text>
</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function logPhotoDataUrl(generator: string, reading: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400" viewBox="0 0 600 400">
  <rect width="600" height="400" fill="#26302c"/>
  <rect x="20" y="20" width="560" height="360" fill="#3a453f"/>
  <circle cx="300" cy="196" r="118" fill="#e9e4d3"/>
  <circle cx="300" cy="196" r="100" fill="#f7f4e9"/>
  <text x="300" y="188" text-anchor="middle" font-family="monospace" font-size="44" fill="#1b2a24">${esc(reading)}</text>
  <text x="300" y="222" text-anchor="middle" font-family="monospace" font-size="14" fill="#5b665e">DIPSTICK READING</text>
  <text x="300" y="330" text-anchor="middle" font-family="sans-serif" font-size="15" fill="#cfd6cd">${esc(generator)}</text>
  <text x="530" y="62" text-anchor="end" font-family="monospace" font-size="12" fill="#9aa79d">FIELD PHOTO</text>
</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const PROPERTY_ID = "9f1d6a40-1d0e-4f5a-9a1b-1f3c7a5e2b10";
const OWNER_ID = "11111111-1111-4111-8111-111111111111";
const ACCOUNTANT_ID = "22222222-2222-4222-8222-222222222222";
const EVENT_MGR_ID = "33333333-3333-4333-8333-333333333333";
const OPERATOR_ID = "44444444-4444-4444-8444-444444444444";
const GEN_MAIN = "a1000000-0000-4000-8000-000000000001";
const GEN_BACKUP = "a1000000-0000-4000-8000-000000000002";

export const DEMO = {
  propertyId: PROPERTY_ID,
  ownerId: OWNER_ID,
  accountantId: ACCOUNTANT_ID,
  eventMgrId: EVENT_MGR_ID,
  operatorId: OPERATOR_ID,
  genMain: GEN_MAIN,
  genBackup: GEN_BACKUP,
};

export function seedDatabase(db: Database): void {
  const propertyName = "Riverside Court Hotel & Event Centre";

  db.run(
    `INSERT INTO properties (id, name, city, subscription_status, diesel_price_ngn, bank_name, account_name, account_number, created_at)
     VALUES (?, ?, 'Yenagoa', 'pilot', 1450, 'Zenith Bank', 'Riverside Court Hospitality Ltd', '1014728833', ?)`,
    [PROPERTY_ID, propertyName, stamp(-120, "09:00")],
  );

  const users: [string, string, string, string][] = [
    [OWNER_ID, "Ebiere Brisibe", "owner_gm", "0803 411 9082"],
    [ACCOUNTANT_ID, "Tunde Adeyemi", "accountant", "0806 552 7719"],
    [EVENT_MGR_ID, "Ngozi Eze", "event_mgr", "0705 338 4420"],
    [OPERATOR_ID, "Samuel Idowu", "gen_operator", "0814 220 6653"],
  ];
  for (const [id, name, role, phone] of users) {
    db.run(
      `INSERT INTO user_profiles (id, property_id, full_name, role, phone, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [id, PROPERTY_ID, name, role, phone, stamp(-110, "09:00")],
    );
  }

  db.run(
    `INSERT INTO generators (id, property_id, name, kva_rating, tank_capacity_liters, expected_burn_rate_lph, tolerance_pct, is_active)
     VALUES (?, ?, '250kVA Mikano Main', 250, 600, 32.0, 15.0, 1),
            (?, ?, '100kVA Perkins Backup', 100, 250, 14.5, 15.0, 1)`,
    [GEN_MAIN, PROPERTY_ID, GEN_BACKUP, PROPERTY_ID],
  );

  /* Deliveries ------------------------------------------------------- */
  const deliveries: [number, string, number, number, string, string | null, string][] = [
    [-12, "NNPC Retail — Yenagoa Depot", 500, 1445, "NNPC Retail Ltd", GEN_MAIN, "11:20"],
    [-11, "Aiteo Energy Services", 290, 1462, "Aiteo Energy Services", GEN_MAIN, "11:00"],
    [-7, "Bayelsa Petro Link", 300, 1472, "Bayelsa Petro Link", GEN_MAIN, "11:00"],
    [-4, "NNPC Retail — Yenagoa Depot", 250, 1486, "NNPC Retail Ltd", GEN_MAIN, "11:00"],
    [-2, "Aiteo Energy Services", 200, 1490, "Aiteo Energy Services", GEN_MAIN, "11:00"],
    [-12, "NNPC Retail — Yenagoa Depot", 210, 1460, "NNPC Retail Ltd", GEN_BACKUP, "05:30"],
    [-6, "Aiteo Energy Services", 80, 1478, "Aiteo Energy Services", GEN_BACKUP, "05:30"],
    [-3, "Bayelsa Petro Link", 30, 1495, "Bayelsa Petro Link", GEN_BACKUP, "05:30"],
    [0, "NNPC Retail — Yenagoa Depot", 200, 1510, "NNPC Retail Ltd", GEN_MAIN, "09:00"],
  ];
  deliveries.forEach(([offset, supplier, litersValue, price, , gen, time], i) => {
    const id = `d1000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`;
    const day = dateOnly(offset);
    db.run(
      `INSERT INTO diesel_deliveries
        (id, property_id, generator_id, liters_supplied, cost_per_liter_ngn, supplier_name, waybill_photo_url, logged_by, delivered_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        PROPERTY_ID,
        gen,
        litersValue,
        price,
        supplier,
        waybillDataUrl(supplier, litersValue, day),
        OPERATOR_ID,
        at(offset, time),
        stamp(offset, time),
      ],
    );
  });

  /* Generator shift logs -------------------------------------------- */
  type LogSeed = {
    gen: string;
    day: number;
    start: string;
    stop: string;
    hmStart: number | null;
    hmStop: number | null;
    dipStart: number;
    dipStop: number;
    refill?: number;
    photo?: boolean;
    who?: string;
  };
  const logs: LogSeed[] = [
    // Main generator — continuous tank ledger, with deliberate leaks.
    { gen: GEN_MAIN, day: -12, start: "18:00", stop: "23:30", hmStart: 1240.0, hmStop: 1245.5, dipStart: 256, dipStop: 80, photo: true },
    { gen: GEN_MAIN, day: -11, start: "18:00", stop: "23:00", hmStart: 1245.5, hmStop: 1250.5, dipStart: 342, dipStop: 182, photo: true }, // 28 L missing while idle
    { gen: GEN_MAIN, day: -7, start: "18:00", stop: "23:00", hmStart: 1256.0, hmStop: 1261.0, dipStart: 482, dipStop: 322, photo: true },
    { gen: GEN_MAIN, day: -4, start: "18:00", stop: "01:00", hmStart: 1268.0, hmStop: 1275.0, dipStart: 572, dipStop: 300, photo: true }, // abnormal burn
    { gen: GEN_MAIN, day: -2, start: "19:00", stop: "22:00", hmStart: 1281.0, hmStop: 1284.0, dipStart: 500, dipStop: 500, photo: true }, // zero drop
    { gen: GEN_MAIN, day: -1, start: "18:00", stop: "23:00", hmStart: 1290.0, hmStop: 1295.0, dipStart: 500, dipStop: 340, photo: true },
    // Backup generator
    { gen: GEN_BACKUP, day: -12, start: "07:00", stop: "10:00", hmStart: 860.0, hmStop: 863.0, dipStart: 210, dipStop: 166.5, photo: true },
    { gen: GEN_BACKUP, day: -6, start: "06:30", stop: "09:30", hmStart: 880.0, hmStop: 883.0, dipStart: 246.5, dipStop: 203, photo: true },
    { gen: GEN_BACKUP, day: -1, start: "07:00", stop: "10:30", hmStart: 890.0, hmStop: 893.5, dipStart: 233, dipStop: 161.25, photo: true }, // abnormal +41%
  ];

  logs.forEach((log, i) => {
    const id = `b1000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`;
    const genName = log.gen === GEN_MAIN ? "250kVA Mikano Main" : "100kVA Perkins Backup";
    let stopISO = at(log.day, log.stop);
    if (Date.parse(stopISO) <= Date.parse(at(log.day, log.start))) {
      stopISO = at(log.day + 1, log.stop);
    }
    db.run(
      `INSERT INTO generator_logs
        (id, property_id, generator_id, shift_date, start_time, stop_time,
         hour_meter_start, hour_meter_stop, dipstick_start_liters, dipstick_stop_liters,
         refilled_during_shift_liters, dipstick_photo_url, logged_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        PROPERTY_ID,
        log.gen,
        dateOnly(log.day),
        at(log.day, log.start),
        stopISO,
        log.hmStart,
        log.hmStop,
        log.dipStart,
        log.dipStop,
        log.refill ?? 0,
        log.photo ? logPhotoDataUrl(genName, `${log.dipStop.toFixed(1)} L`) : null,
        log.who ?? OPERATOR_ID,
        stamp(log.day, log.stop > log.start ? log.stop : "23:59"),
      ],
    );
  });

  /* Anomaly reviews ---------------------------------------------------
     The demo opens with a working review history, not four untouched
     flags: one recovered (cash back into the ledger), one confirmed as a
     real loss, one explained by a heavy event night. The newest flag —
     the zero-drop shift two nights ago — is deliberately left open so the
     review workflow has something to act on. */
  const reviewId = (n: number) => `f1000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const logId = (n: number) => `b1000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const reviews: [string, number, string, string, number, number, string][] = [
    // [who, createdAtDay, logId, outcome, recoveredL, noteDay, note]
    [
      ACCOUNTANT_ID,
      -9,
      logId(2),
      "recovered",
      28,
      -9,
      "Night porter admitted drawing 28 L for a private car. Fuel replaced and a written warning issued; cash equivalent recovered from his float.",
    ],
    [
      OWNER_ID,
      -3,
      logId(4),
      "confirmed",
      0,
      -3,
      "Burn spike is real: the AVR was hunting all night and the exhaust was black. Logged as a mechanical fault, not theft. Workshop booked.",
    ],
    [
      OWNER_ID,
      -1,
      logId(9),
      "explained",
      0,
      -1,
      "Backup ran a 3.5 h cold-room recovery after the utility outage, above its rated load. Reading is genuine, baseline needs revisiting.",
    ],
  ];
  reviews.forEach(([who, , id, outcome, recovered, noteDay, note], i) => {
    db.run(
      `INSERT INTO anomaly_reviews (id, property_id, log_id, outcome, note, recovered_liters, reviewed_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [reviewId(i + 1), PROPERTY_ID, id, outcome, note, recovered, who, stamp(noteDay, "17:20")],
    );
  });

  /* Debtors ---------------------------------------------------------- */
  const debtors: [string, string, string, string, string | null, number, string][] = [
    [
      "c1000000-0000-4000-8000-000000000001",
      "Bayelsa Rural Water Initiative",
      "Dr. Perekeme Agbe",
      "0803 456 7890",
      "p.agbe@brwi-ngo.org",
      1_500_000,
      "NGO. LPO signed by programme director. Pays 21 days after event, often late.",
    ],
    [
      "c1000000-0000-4000-8000-000000000002",
      "NCDMB Vendors Association",
      "Mrs. Ibifuro George",
      "0805 222 1188",
      "accounts@ncdmb-vendors.ng",
      2_000_000,
      "Corporate body. Requires LPO copy on every invoice.",
    ],
    [
      "c1000000-0000-4000-8000-000000000003",
      "SPDC Wellness Club",
      "Emeka Nwosu",
      "0807 990 1122",
      "e.nwosu@spdc-club.ng",
      3_000_000,
      "Settles by cheque within 7 days. Reliable.",
    ],
    [
      "c1000000-0000-4000-8000-000000000004",
      "Bayelsa State Ministry of Health",
      "Mrs. Blessing Odi",
      "0809 771 3344",
      null,
      2_500_000,
      "Government. Payment runs through the ministry's monthly warrant.",
    ],
    [
      "c1000000-0000-4000-8000-000000000005",
      "Zenith Energy Services Ltd",
      "Chinedu Obi",
      "0813 615 2200",
      "chinedu@zenithenergy.ng",
      1_000_000,
      "Local oil servicing firm. Credit terms 14 days.",
    ],
    [
      "c1000000-0000-4000-8000-000000000006",
      "Tombia Fisheries Cooperative",
      "Mrs. Ebi Angaye",
      "0703 448 9012",
      null,
      400_000,
      "Small cooperative. Two failed promises to pay.",
    ],
  ];
  for (const [id, org, contact, phone, email, limit, notes] of debtors) {
    db.run(
      `INSERT INTO corporate_debtors
        (id, property_id, organization_name, contact_person, contact_phone, contact_email, credit_limit_ngn, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, PROPERTY_ID, org, contact, phone, email, limit, notes, stamp(-95, "10:00")],
    );
  }

  /* Bookings --------------------------------------------------------- */
  type BookingSeed = {
    id: string;
    debtor: string | null;
    title: string;
    hall: string;
    day: number;
    base: number;
    paid: number;
    dueDay: number | null;
    lpo?: boolean;
    createdBy?: string;
  };
  const bookings: BookingSeed[] = [
    { id: "e1000000-0000-4000-8000-000000000001", debtor: "c1000000-0000-4000-8000-000000000001", title: "Rivers of Hope NGO Seminar", hall: "Okaka Hall", day: -38, base: 1_200_000, paid: 1_000_000, dueDay: -20, lpo: true },
    { id: "e1000000-0000-4000-8000-000000000002", debtor: "c1000000-0000-4000-8000-000000000002", title: "NCDMB Vendor Retreat", hall: "Grand Ballroom", day: -45, base: 2_500_000, paid: 1_000_000, dueDay: -30, lpo: true },
    { id: "e1000000-0000-4000-8000-000000000003", debtor: "c1000000-0000-4000-8000-000000000003", title: "SPDC Wellness Club Dinner", hall: "Riverside Terrace", day: -12, base: 850_000, paid: 850_000, dueDay: -5 },
    { id: "e1000000-0000-4000-8000-000000000004", debtor: "c1000000-0000-4000-8000-000000000004", title: "Ministry of Health Q4 Review", hall: "Okaka Hall", day: -2, base: 1_450_000, paid: 500_000, dueDay: 12, lpo: true },
    { id: "e1000000-0000-4000-8000-000000000005", debtor: null, title: "Ebi & Tare Wedding Reception", hall: "Grand Ballroom", day: -18, base: 1_800_000, paid: 2_110_000, dueDay: -10 },
    { id: "e1000000-0000-4000-8000-000000000006", debtor: "c1000000-0000-4000-8000-000000000002", title: "Bayelsa Oil & Gas Summit", hall: "Grand Ballroom", day: 9, base: 3_200_000, paid: 1_500_000, dueDay: 20, lpo: true },
    { id: "e1000000-0000-4000-8000-000000000007", debtor: "c1000000-0000-4000-8000-000000000006", title: "Fisheries Co-op AGM", hall: "Okaka Hall", day: -70, base: 320_000, paid: 0, dueDay: -60 },
    { id: "e1000000-0000-4000-8000-000000000008", debtor: "c1000000-0000-4000-8000-000000000005", title: "Zenith Energy Staff Party", hall: "Riverside Terrace", day: -100, base: 780_000, paid: 100_000, dueDay: -85 },
  ];

  for (const b of bookings) {
    db.run(
      `INSERT INTO event_bookings
        (id, property_id, debtor_id, event_title, hall_name, event_date, base_fee_ngn,
         extras_total_ngn, amount_paid_ngn, due_date, status, lpo_photo_url, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, ?, 'unpaid', ?, ?, ?)`,
      [
        b.id,
        PROPERTY_ID,
        b.debtor,
        b.title,
        b.hall,
        dateOnly(b.day),
        b.base,
        b.dueDay === null ? null : dateOnly(b.dueDay),
        b.lpo ? waybillDataUrl("LPO — " + (b.debtor === "c1000000-0000-4000-8000-000000000001" ? "Bayelsa Rural Water Initiative" : "NCDMB Vendors Association"), b.base, dateOnly(b.day)) : null,
        b.createdBy ?? EVENT_MGR_ID,
        stamp(b.day - 20, "12:00"),
      ],
    );
  }

  type ExtraSeed = [string, string, number, number, string | null, boolean];
  const extras: ExtraSeed[] = [
    ["e1000000-0000-4000-8000-000000000001", "Extra generator hours (evening extension)", 8, 25_000, "Dr. Perekeme Agbe", true],
    ["e1000000-0000-4000-8000-000000000001", "PA system & wireless microphones", 1, 85_000, "Dr. Perekeme Agbe", true],
    ["e1000000-0000-4000-8000-000000000001", "Catering add-on — jollof & small chops", 50, 4_500, "Dr. Perekeme Agbe", true],
    ["e1000000-0000-4000-8000-000000000004", "Extra generator hours (standby)", 6, 25_000, "Mrs. Blessing Odi", true],
    ["e1000000-0000-4000-8000-000000000004", "Projector & screen hire", 1, 75_000, "Mrs. Blessing Odi", false],
    ["e1000000-0000-4000-8000-000000000005", "Extra generator hours (late reception)", 10, 25_000, "Tare Douye", true],
    ["e1000000-0000-4000-8000-000000000005", "Chair damage — 4 pieces", 4, 15_000, "Tare Douye", true],
    ["e1000000-0000-4000-8000-000000000002", "Additional security for LPO guests", 1, 40_000, "Mrs. Ibifuro George", false],
    ["e1000000-0000-4000-8000-000000000008", "Generator hours beyond package", 3, 20_000, "Chinedu Obi", false],
  ];
  extras.forEach(([bookingId, item, qty, price, rep, signed], i) => {
    db.run(
      `INSERT INTO event_extras
        (id, booking_id, property_id, item_description, quantity, unit_price_ngn,
         client_rep_name, client_signature_url, logged_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        `f1000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`,
        bookingId,
        PROPERTY_ID,
        item,
        qty,
        price,
        rep,
        signed ? signatureDataUrl(rep ?? item) : null,
        EVENT_MGR_ID,
        stamp(-30 + i, "15:30"),
      ],
    );
  });

  /* Payments --------------------------------------------------------- */
  const payments: [string, number, number, string, string | null][] = [
    ["e1000000-0000-4000-8000-000000000001", 600_000, -36, "transfer", "ZEN-4471"],
    ["e1000000-0000-4000-8000-000000000001", 400_000, -25, "transfer", "ZEN-4610"],
    ["e1000000-0000-4000-8000-000000000002", 1_000_000, -41, "cheque", "CHQ-008812"],
    ["e1000000-0000-4000-8000-000000000003", 850_000, -8, "transfer", "GTB-90331"],
    ["e1000000-0000-4000-8000-000000000004", 500_000, -3, "transfer", "UBA-77420"],
    ["e1000000-0000-4000-8000-000000000005", 2_110_000, -16, "transfer", "ZEN-5120"],
    ["e1000000-0000-4000-8000-000000000006", 1_500_000, -4, "transfer", "ZEN-5218"],
    ["e1000000-0000-4000-8000-000000000008", 100_000, -90, "cash", "REC-0091"],
  ];
  payments.forEach(([bookingId, amount, day, method, reference], i) => {
    db.run(
      `INSERT INTO payments
        (id, property_id, booking_id, amount_ngn, method, reference, received_at, recorded_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        `a2000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`,
        PROPERTY_ID,
        bookingId,
        amount,
        method,
        reference,
        dateOnly(day),
        ACCOUNTANT_ID,
        stamp(day, "10:15"),
      ],
    );
  });

  /* Audit trail ------------------------------------------------------ */
  const audits: [number, string, string, string, string, string | null][] = [
    [-3, OPERATOR_ID, "anomaly.flagged", "generator_log", "Main generator shift flagged: idle tank drop of 22.0 L between shifts", "b1000000-0000-4000-8000-000000000006"],
    [-7, OPERATOR_ID, "anomaly.flagged", "generator_log", "Main generator shift flagged: abnormal burn rate (+21.4% vs baseline)", "b1000000-0000-4000-8000-000000000004"],
    [-3, ACCOUNTANT_ID, "payment.recorded", "payment", "₦500,000 received from Bayelsa State Ministry of Health (UBA-77420)", "a2000000-0000-4000-8000-000000000005"],
    [-4, ACCOUNTANT_ID, "payment.recorded", "payment", "₦1,500,000 received from NCDMB Vendors Association (ZEN-5218)", "a2000000-0000-4000-8000-000000000007"],
    [-2, EVENT_MGR_ID, "extra.logged", "event_extra", "Extra generator hours (standby) added to Ministry of Health Q4 Review", "f1000000-0000-4000-8000-000000000004"],
    [-2, OPERATOR_ID, "delivery.logged", "diesel_delivery", "450 L AGO delivered by Aiteo Energy Services at ₦1,510/L", "d1000000-0000-4000-8000-000000000008"],
    [-12, OWNER_ID, "credit.updated", "corporate_debtor", "Credit limit raised to ₦3,000,000 for SPDC Wellness Club", null],
  ];
  for (const [day, actor, action, entity, detail, entityId] of audits) {
    db.run(
      `INSERT INTO audit_log (property_id, actor_id, action, entity, entity_id, detail, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [PROPERTY_ID, actor, action, entity, entityId, detail, stamp(day, "16:45")],
    );
  }

}

export function seedEmpty(db: Database): void {
  const row = db.exec("SELECT COUNT(*) FROM properties");
  const count = row[0]?.values[0]?.[0] as number | undefined;
  if (!count) seedDatabase(db);
}
