import initSqlJs from "sql.js";
import { writeFileSync } from "node:fs";
import { SCHEMA_SQL } from "../src/lib/schema.ts";
import { seedDatabase } from "../src/lib/seed.ts";

const SQL = await initSqlJs();
const db = new SQL.Database();
db.run(SCHEMA_SQL);
seedDatabase(db);

function q(sql: string) {
  const r = db.exec(sql);
  if (!r[0]) return [];
  return r[0].values.map(v => Object.fromEntries(r[0].columns.map((c,i)=>[c,v[i]])));
}
console.log("--- FLAGS ---");
console.table(q(`SELECT generator_name, shift_date, ROUND(run_hours,2) hrs, fuel_consumed_liters fuel, actual_lph, variance_pct, idle_drop_liters idle, computed_flag, computed_reason, leaked_liters FROM v_generator_log_metrics ORDER BY start_time`));
console.log("--- BOOKINGS ---");
console.table(q(`SELECT event_title, base_fee_ngn base, extras_total_ngn extras, amount_paid_ngn paid, balance_due_ngn bal, status, due_date FROM event_bookings ORDER BY event_date`));
console.log("--- DEBTORS ---");
console.table(q(`SELECT d.organization_name, d.credit_limit_ngn lim FROM corporate_debtors d ORDER BY d.organization_name`));
console.log("--- TOTALS ---");
console.table(q(`SELECT COALESCE(SUM(leaked_liters),0) leak_l, COALESCE(SUM(fuel_consumed_liters),0) consumed, SUM(computed_flag) flagged FROM v_generator_log_metrics`));
console.table(q(`SELECT COALESCE(SUM(liters_supplied),0) l, COALESCE(SUM(total_cost_ngn),0) ngn FROM diesel_deliveries`));
writeFileSync("/tmp/sqltest/out.sqlite", db.export());
