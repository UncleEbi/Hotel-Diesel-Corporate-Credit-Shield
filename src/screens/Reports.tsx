import { useState } from "react";
import { useApp, useStore } from "../app/state";
import { formatDate, formatStamp, formatWeekday, liters, money, moneyCompact, pct, downloadCsv } from "../lib/format";
import { PageHead, SectionRule, StatusBadge } from "../components/ui";
import { IconDownload, IconFuel, IconReceipt, IconTrend } from "../components/icons";

export function Reports() {
  const { user } = useApp();
  const store = useStore();
  const property = store.property();
  const logs = store.logs(200);
  const deliveries = store.deliveries(200);
  const bookings = store.bookings();
  const debtors = store.debtors();
  const payments = store.payments(undefined, 200);
  const aging = store.agingBuckets();
  const gens = store.generators();
  const [period, setPeriod] = useState<7 | 30 | 90>(30);

  if (!user) return null;

  const since = Date.now() - period * 86_400_000;
  const periodLogs = logs.filter((l) => Date.parse(l.start_time) >= since);
  const periodDeliveries = deliveries.filter((d) => Date.parse(d.delivered_at) >= since);
  const periodPayments = payments.filter((p) => Date.parse(p.received_at) >= since);

  const consumed = periodLogs.reduce((s, l) => s + (l.fuel_consumed_liters ?? 0), 0);
  const purchased = periodDeliveries.reduce((s, d) => s + d.liters_supplied, 0);
  const leakLiters = periodLogs.reduce((s, l) => s + (l.leaked_liters ?? 0), 0);
  const leakValue = leakLiters * property.diesel_price_ngn;
  const dieselSpend = periodDeliveries.reduce((s, d) => s + d.total_cost_ngn, 0);
  const extras = bookings.reduce((s, b) => s + b.extras_total_ngn, 0);
  const collected = periodPayments.reduce((s, p) => s + p.amount_ngn, 0);
  const open = bookings.reduce((s, b) => s + Math.max(0, b.balance_due_ngn), 0);

  // 14-day burn-rate trend, weighted per generator.
  const days = Array.from({ length: 14 }).map((_, i) => {
    const d = new Date(Date.now() - (13 - i) * 86_400_000);
    const key = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
    const dayLogs = logs.filter((l) => l.shift_date === key);
    const hours = dayLogs.reduce((s, l) => s + (l.run_hours ?? 0), 0);
    const fuel = dayLogs.reduce((s, l) => s + Math.max(0, l.fuel_consumed_liters ?? 0), 0);
    return {
      key,
      label: new Intl.DateTimeFormat("en-NG", { day: "numeric", month: "short", timeZone: "Africa/Lagos" }).format(d),
      lph: hours > 0 ? fuel / hours : 0,
      leak: dayLogs.reduce((s, l) => s + (l.leaked_liters ?? 0), 0),
      flagged: dayLogs.some((l) => l.anomaly_flag),
    };
  });
  const maxLph = Math.max(...gens.map((g) => g.expected_burn_rate_lph * 1.6), ...days.map((d) => d.lph), 1);

  const exportDiesel = () => {
    downloadCsv(`diesel-${period}d-${new Date().toISOString().slice(0, 10)}.csv`, [
      ["Shift date", "Generator", "Runtime (h)", "Consumed (L)", "L/h", "Variance %", "Leakage (L)", "Flagged", "Reason"],
      ...periodLogs.map((l) => [
        l.shift_date, l.generator_name, l.run_hours?.toFixed(2), l.fuel_consumed_liters?.toFixed(2),
        l.actual_lph?.toFixed(2), l.variance_pct?.toFixed(1), l.leaked_liters?.toFixed(1),
        l.anomaly_flag ? "YES" : "no", l.anomaly_reason ?? "",
      ]),
      [],
      ["Deliveries"],
      ["Date", "Supplier", "Litres", "NGN/L", "Total NGN", "Generator"],
      ...periodDeliveries.map((d) => [d.delivered_at, d.supplier_name, d.liters_supplied, d.cost_per_liter_ngn, d.total_cost_ngn, d.generator_name ?? "Main tank"]),
    ]);
  };

  const exportReceivables = () => {
    downloadCsv(`receivables-${new Date().toISOString().slice(0, 10)}.csv`, [
      ["Client", "Event", "Hall", "Event date", "Due date", "Base fee", "Extras", "Paid", "Balance", "Status"],
      ...bookings.map((b) => [
        b.organization_name ?? "Walk-in", b.event_title, b.hall_name, b.event_date, b.due_date ?? "",
        b.base_fee_ngn, b.extras_total_ngn, b.amount_paid_ngn, b.balance_due_ngn, b.status,
      ]),
      [],
      ["Account", "Credit limit", "Outstanding", "Past due"],
      ...debtors.map((d) => [d.organization_name, d.credit_limit_ngn, d.open_balance ?? 0, d.overdue_balance ?? 0]),
    ]);
  };

  return (
    <>
      <PageHead
        title="Reports"
        lede={<>Numbers you can hand to an owner, an auditor or a bank. Exports are CSV, which opens in Excel and Google Sheets.</>}
        actions={
          <>
            <div className="seg" role="group" aria-label="Period">
              {[7, 30, 90].map((p) => (
                <button key={p} aria-pressed={period === p} onClick={() => setPeriod(p as 7 | 30 | 90)}>
                  {p} days
                </button>
              ))}
            </div>
            <button className="btn" onClick={exportDiesel}>
              <IconDownload size={15} /> Diesel CSV
            </button>
            <button className="btn" onClick={exportReceivables}>
              <IconDownload size={15} /> Receivables CSV
            </button>
          </>
        }
      />

      <div className="ledger-band" style={{ marginBottom: 22, gridTemplateColumns: "repeat(3, 1fr)" }}>
        <div className="ledger-cell">
          <div className="stat-label"><IconFuel size={14} /> Diesel spend</div>
          <div className="stat-figure">{moneyCompact(dieselSpend)}</div>
          <div className="stat-sub">{liters(purchased, 0)} purchased · {liters(consumed, 0)} burned</div>
        </div>
        <div className="ledger-cell">
          <div className="stat-label"><IconTrend size={14} /> Leakage</div>
          <div className="stat-figure negative">{moneyCompact(leakValue)}</div>
          <div className="stat-sub">
            {liters(leakLiters)} — {consumed > 0 ? ((leakLiters / consumed) * 100).toFixed(1) : 0}% of fuel burned
          </div>
        </div>
        <div className="ledger-cell">
          <div className="stat-label"><IconReceipt size={14} /> Cash collected</div>
          <div className="stat-figure">{moneyCompact(collected)}</div>
          <div className="stat-sub">{moneyCompact(open)} still owed</div>
        </div>
      </div>

      <SectionRule title="Burn rate, last 14 days" aside={<span className="tiny muted">Weighted across shifts</span>} />
      <div className="panel panel-body" style={{ marginBottom: 22 }}>
        <div className="bar-chart" style={{ height: 150 }}>
          {days.map((d) => {
            const h = (d.lph / maxLph) * 100;
            return (
              <div className="bar-col" key={d.key} title={`${d.label}: ${d.lph.toFixed(1)} L/h${d.leak > 0 ? `, ${liters(d.leak)} variance` : ""}`}>
                <div className="bar-stack">
                  <div
                    className="b"
                    style={{
                      height: `${Math.max(2, h)}%`,
                      background: d.flagged ? "var(--red)" : "var(--teal)",
                      backgroundImage: d.flagged ? "var(--hatch)" : undefined,
                    }}
                  />
                </div>
                <span className="lbl">{d.label.split(" ")[0]}</span>
              </div>
            );
          })}
        </div>
        <div className="legend" style={{ marginTop: 10 }}>
          <span><i style={{ background: "var(--teal)" }} /> Within tolerance</span>
          <span><i style={{ background: "var(--red)" }} /> Flagged shift</span>
          <span className="right">Peak {maxLph.toFixed(0)} L/h scale</span>
        </div>
      </div>

      <div className="grid-2" style={{ marginBottom: 22 }}>
        <section>
          <SectionRule title="Generator performance" count={gens.length} />
          <div className="panel panel-flush">
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Generator</th>
                    <th className="num">Baseline</th>
                    <th className="num">Actual</th>
                    <th className="num">Variance</th>
                    <th className="num">Leakage</th>
                  </tr>
                </thead>
                <tbody>
                  {gens.map((g) => {
                    const gl = periodLogs.filter((l) => l.generator_id === g.id);
                    const hours = gl.reduce((s, l) => s + (l.run_hours ?? 0), 0);
                    const fuel = gl.reduce((s, l) => s + Math.max(0, l.fuel_consumed_liters ?? 0), 0);
                    const actual = hours > 0 ? fuel / hours : null;
                    const variance = actual === null ? null : ((actual - g.expected_burn_rate_lph) / g.expected_burn_rate_lph) * 100;
                    return (
                      <tr key={g.id}>
                        <td>{g.name}</td>
                        <td className="num">{g.expected_burn_rate_lph.toFixed(1)}</td>
                        <td className="num">{actual?.toFixed(1) ?? "—"}</td>
                        <td className="num" style={{ color: variance && variance > g.tolerance_pct ? "var(--red)" : "inherit" }}>{pct(variance)}</td>
                        <td className="num" style={{ color: (g.leak_liters ?? 0) > 0 ? "var(--red)" : "inherit" }}>{liters(g.leak_liters ?? 0, 0)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <section>
          <SectionRule title="Receivables aging" />
          <div className="panel panel-body">
            <div className="aging">
              {aging.map((b) => (
                <div className="aging-row" key={b.label}>
                  <span className="lbl">{b.label}</span>
                  <div className="track">
                    <div
                      className={`fill ${b.label === "Not due" ? "" : b.label === "60+" ? "bad" : "warn"}`}
                      style={{ width: `${(b.amount / Math.max(1, ...aging.map((a) => a.amount))) * 100}%` }}
                    />
                  </div>
                  <span className="amt">{moneyCompact(b.amount)}</span>
                </div>
              ))}
            </div>
            <dl style={{ marginTop: 16 }}>
              <div className="kv">
                <dt>Extras billed all-time</dt>
                <dd>{money(extras)}</dd>
              </div>
              <div className="kv">
                <dt>Collected this period</dt>
                <dd style={{ color: "var(--teal)" }}>{money(collected)}</dd>
              </div>
              <div className="kv">
                <dt>Open receivables</dt>
                <dd>{money(open)}</dd>
              </div>
            </dl>
          </div>
        </section>
      </div>

      <SectionRule title="Diesel ledger" count={`${periodDeliveries.length} deliveries`} />
      <div className="panel panel-flush" style={{ marginBottom: 26 }}>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Delivered</th>
                <th>Supplier</th>
                <th>Generator</th>
                <th className="num">Litres</th>
                <th className="num">₦/L</th>
                <th className="num">Total</th>
              </tr>
            </thead>
            <tbody>
              {periodDeliveries.map((d) => (
                <tr key={d.id}>
                  <td>{formatDate(d.delivered_at)}</td>
                  <td>{d.supplier_name}</td>
                  <td className="muted">{d.generator_name ?? "Main tank"}</td>
                  <td className="num">{liters(d.liters_supplied, 0)}</td>
                  <td className="num">₦{d.cost_per_liter_ngn.toLocaleString()}</td>
                  <td className="num strong">{money(d.total_cost_ngn)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <SectionRule title="Shift register" count={`${periodLogs.length} shifts`} />
      <div className="panel panel-flush">
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Shift</th>
                <th>Generator</th>
                <th className="num">Hours</th>
                <th className="num">Consumed</th>
                <th className="num">L/h</th>
                <th className="num">Leakage</th>
                <th>Flag</th>
              </tr>
            </thead>
            <tbody>
              {periodLogs.map((l) => (
                <tr key={l.id} className={l.anomaly_flag ? "row-alert" : ""}>
                  <td>
                    <div style={{ fontWeight: 550 }}>{formatWeekday(l.shift_date)}</div>
                    <div className="tiny muted">{formatStamp(l.created_at)}</div>
                  </td>
                  <td>{l.generator_name}</td>
                  <td className="num">{l.run_hours?.toFixed(1)}</td>
                  <td className="num">{liters(l.fuel_consumed_liters)}</td>
                  <td className="num">{l.actual_lph?.toFixed(1) ?? "—"}</td>
                  <td className="num" style={{ color: (l.leaked_liters ?? 0) > 0 ? "var(--red)" : "inherit" }}>
                    {l.leaked_liters ? liters(l.leaked_liters) : "—"}
                  </td>
                  <td>{l.anomaly_flag ? <StatusBadge status="flagged" /> : <StatusBadge status="ok" />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
