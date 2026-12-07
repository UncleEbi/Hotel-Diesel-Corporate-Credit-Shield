import { useState } from "react";
import { useApp, useStore } from "../app/state";
import { useNavigate } from "../app/router";
import { useSheet } from "../app/sheet";
import { can, roleLabel } from "../lib/db";
import {
  daysOverdue,
  firstName,
  formatDate,
  formatStamp,
  formatWeekday,
  liters,
  money,
  moneyCompact,
  pct,
  todayWAT,
} from "../lib/format";
import type { GeneratorLog } from "../lib/types";
import { AnomalyBadge, PageHead, SectionRule, Stat, StatusBadge, EmptyState } from "../components/ui";
import { usePhotoViewer } from "../components/inputs";
import { WhatsAppButton } from "../components/Reminder";
import { LogDetail } from "./LogDetail";
import {
  IconAlert,
  IconArrowUpRight,
  IconCamera,
  IconChevronRight,
  IconFuel,
  IconPlus,
  IconReceipt,
  IconTruck,
  IconWhatsApp,
} from "../components/icons";

export function Dashboard() {
  const { user, toast } = useApp();
  const store = useStore();
  const navigate = useNavigate();
  const { open } = useSheet();
  const viewPhoto = usePhotoViewer();
  const [range, setRange] = useState<7 | 30>(30);

  if (!user) return null;
  const property = store.property();
  const totals = store.totals();
  const gens = store.generators();
  const logs = store.logs(60);
  const bookings = store.bookings();
  const debtors = store.debtors();
  const aging = store.agingBuckets();

  const inRange = (iso: string) => Date.parse(iso) >= Date.now() - range * 86_400_000;
  const periodLogs = logs.filter((l) => inRange(l.start_time));
  const flagged = periodLogs.filter((l) => l.anomaly_flag);
  // "Need a look" means nobody has judged them yet; a closed flag is history.
  const openFlags = flagged.filter((l) => !l.review_outcome || l.review_outcome === "open");
  const leakLiters = periodLogs.reduce((s, l) => s + (l.leaked_liters ?? 0), 0);
  const leakValue = leakLiters * property.diesel_price_ngn;
  const consumed = periodLogs.reduce((s, l) => s + (l.fuel_consumed_liters ?? 0), 0);

  const overdueBookings = bookings.filter((b) => b.status === "overdue" && b.balance_due_ngn > 0);
  const overdueTotal = overdueBookings.reduce((s, b) => s + b.balance_due_ngn, 0);
  const openTotal = bookings.reduce((s, b) => s + Math.max(0, b.balance_due_ngn), 0);
  const topDebtors = debtors.filter((d) => (d.open_balance ?? 0) > 0).slice(0, 4);
  const recentExtras = store.recentExtras(4);
  const deliveries30 = store.deliveries(40).filter((d) => inRange(d.delivered_at));
  const dieselSpend = deliveries30.reduce((s, d) => s + d.total_cost_ngn, 0);
  const dieselLiters = deliveries30.reduce((s, d) => s + d.liters_supplied, 0);

  const upcoming = bookings
    .filter((b) => b.event_date >= todayWAT())
    .sort((a, b) => a.event_date.localeCompare(b.event_date))
    .slice(0, 3);

  const maxAging = Math.max(1, ...aging.map((a) => a.amount));
  const today = todayWAT();

  return (
    <>
      <PageHead
        title={`Good ${greeting()}, ${firstName(user.full_name)}`}
        lede={
          <>
            {formatWeekday(today)} · {property.name}.{" "}
            {openFlags.length > 0 ? (
              <>
                <b style={{ color: "var(--red)" }}>
                  {openFlags.length} shift{openFlags.length === 1 ? " needs" : "s need"} a look
                </b>{" "}
                and {overdueBookings.length} client invoice{overdueBookings.length === 1 ? "" : "s"} are past due.
              </>
            ) : flagged.length > 0 ? (
              <>
                Every diesel flag from the last {range} days has been reviewed;{" "}
                {overdueBookings.length} client invoice{overdueBookings.length === 1 ? "" : "s"} still past due.
              </>
            ) : (
              <>No diesel anomalies in the last {range} days. Debtor follow-up still due.</>
            )}
          </>
        }
        actions={
          <>
            <div className="seg" role="group" aria-label="Reporting period">
              <button aria-pressed={range === 30} onClick={() => setRange(30)}>
                30 days
              </button>
              <button aria-pressed={range === 7} onClick={() => setRange(7)}>
                7 days
              </button>
            </div>
            {can(user.role, "generator.log") && (
              <button className="btn btn-primary" onClick={() => navigate("/diesel")}>
                <IconPlus size={15} /> Log shift
              </button>
            )}
            {can(user.role, "payment.record") && (
              <button className="btn" onClick={() => navigate("/debtors")}>
                <IconWhatsApp size={15} /> Chase debt
              </button>
            )}
          </>
        }
      />

      <div className="ledger-band">
        <div className="ledger-cell">
          <Stat
            label={
              <>
                <IconFuel size={14} /> Estimated diesel leakage
              </>
            }
            value={money(Math.round(leakValue))}
            negative={leakValue > 0}
            sub={
              <>
                {liters(leakLiters)} unexplained at ₦{property.diesel_price_ngn.toLocaleString()}/L · {range}-day window
              </>
            }
            hint={
              <div className="tank-strip" style={{ marginTop: 11 }} aria-hidden>
                {Array.from({ length: 26 }).map((_, i) => (
                  <span key={i} className={i < Math.min(26, Math.round((leakLiters / Math.max(1, consumed)) * 90)) ? "leak" : i < 24 ? "on" : ""} />
                ))}
              </div>
            }
          />
        </div>
        <div className="ledger-cell">
          <Stat
            label={
              <>
                <IconAlert size={14} /> Open receivables
              </>
            }
            value={money(openTotal)}
            sub={
              <>
                <b style={{ color: overdueTotal > 0 ? "var(--red)" : "inherit" }}>{money(overdueTotal)}</b> past due
                across {overdueBookings.length} invoices
              </>
            }
          />
        </div>
        <div className="ledger-cell">
          <Stat
            label={
              <>
                <IconCamera size={14} /> Extras captured
              </>
            }
            value={money(totals.extras.total)}
            sub={
              <>
                {totals.extras.count} signed add-ons · {money(totals.extras.unsigned)} without a signature
              </>
            }
          />
        </div>
      </div>

      <div className="dash-grid">
        <div className="stack">
          <section>
            <SectionRule
              title="Diesel anomalies"
              count={`${flagged.length} flagged`}
              aside={
                <button className="link" onClick={() => navigate("/alerts")}>
                  All alerts
                </button>
              }
            />
            <div className="panel panel-flush">
              {flagged.length === 0 ? (
                <EmptyState
                  title="Tank variance is clean"
                  body={`Every logged shift in the last ${range} days burned within tolerance. Keep dipstick readings honest — that is what makes this page trustworthy.`}
                />
              ) : (
                <div className="alert-list">
                  {flagged.slice(0, 3).map((log) => (
                    <AlertRow key={log.id} log={log} price={property.diesel_price_ngn} onOpen={() => open(<LogDetail log={log} onPhoto={viewPhoto} />, { wide: true })} />
                  ))}
                </div>
              )}
              {flagged.length > 0 && (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    padding: "10px 18px",
                    borderTop: "1px solid var(--rule)",
                    background: "var(--surface-2)",
                    fontSize: 12,
                    color: "var(--ink-2)",
                  }}
                >
                  <span>
                    Flagged shifts account for <b>{liters(leakLiters)}</b> of variance — at today&apos;s pump price
                    that is <b>{money(leakValue)}</b>.
                  </span>
                  <button className="link right nowrap" onClick={() => navigate("/alerts")}>
                    Investigate <IconChevronRight size={12} style={{ verticalAlign: "-2px" }} />
                  </button>
                </div>
              )}
            </div>
          </section>

          <section>
            <SectionRule
              title="Generator health"
              count={`${gens.length} units`}
              aside={<span className="tiny muted">Baseline vs actual burn</span>}
            />
            <div className="panel panel-flush">
              {gens.map((g) => {
                const genLogs = periodLogs.filter((l) => l.generator_id === g.id);
                const avg = weightedActual(genLogs);
                const variance = avg === null ? null : ((avg - g.expected_burn_rate_lph) / g.expected_burn_rate_lph) * 100;
                const over = variance !== null && variance > g.tolerance_pct;
                const max = Math.max(g.expected_burn_rate_lph * 2, (avg ?? 0) * 1.3);
                return (
                  <div key={g.id} className="gen-card">
                    <div className="gen-top">
                      <h4>{g.name}</h4>
                      <span className="badge badge-mute">{g.kva_rating} kVA</span>
                      <div className="right">
                        {over ? <AnomalyBadge flagged /> : <span className="badge badge-ok">Within tolerance</span>}
                      </div>
                    </div>
                    <div className="gen-figures">
                      <div>
                        <b>{avg === null ? "—" : avg.toFixed(1)} L/h</b>
                        <span>actual avg</span>
                      </div>
                      <div>
                        <b>{g.expected_burn_rate_lph.toFixed(1)} L/h</b>
                        <span>baseline</span>
                      </div>
                      <div>
                        <b style={{ color: over ? "var(--red)" : "var(--ink)" }}>{variance === null ? "—" : pct(variance)}</b>
                        <span>variance</span>
                      </div>
                      <div>
                        <b>{genLogs.length}</b>
                        <span>shifts · {range}d</span>
                      </div>
                      <div className="right hide-sm">
                        <b style={{ color: (g.leak_liters ?? 0) > 0 ? "var(--red)" : "var(--ink)" }}>{liters(g.leak_liters ?? 0, 0)}</b>
                        <span>leakage</span>
                      </div>
                    </div>
                    <div className="burnbar" title={`Actual ${avg?.toFixed(1) ?? "—"} L/h against ${g.expected_burn_rate_lph} L/h baseline`}>
                      <span className="tolerance" style={{ width: `${((g.expected_burn_rate_lph * (1 + g.tolerance_pct / 100)) / max) * 100}%` }} />
                      <span className="expected" style={{ width: `${(g.expected_burn_rate_lph / max) * 100}%` }} />
                      {avg !== null && (
                        <span className={`actual ${over ? "over" : ""}`} style={{ width: `${Math.min(100, (avg / max) * 100)}%` }} />
                      )}
                      <span className="marker" style={{ left: `${(g.expected_burn_rate_lph / max) * 100}%` }} />
                    </div>
                    <div className="baseline-note">
                      <span>Baseline marker at {g.expected_burn_rate_lph} L/h · ±{g.tolerance_pct}% allowed</span>
                      <span>{genLogs.filter((l) => l.anomaly_flag).length} flagged</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section>
            <SectionRule
              title="Debtor aging"
              count={`${topDebtors.length} accounts`}
              aside={<span className="tiny muted">{money(openTotal)} outstanding</span>}
            />
            <div className="panel panel-body">
              <div className="aging">
                {aging.map((bucket) => (
                  <div className="aging-row" key={bucket.label}>
                    <span className="lbl">{bucket.label}</span>
                    <div className="track">
                      <div
                        className={`fill ${bucket.label === "Not due" ? "" : bucket.label === "60+" ? "bad" : "warn"}`}
                        style={{ width: `${(bucket.amount / maxAging) * 100}%` }}
                      />
                    </div>
                    <span className="amt">
                      {moneyCompact(bucket.amount)}{" "}
                      <span className="tiny muted" style={{ fontWeight: 400 }}>
                        ({bucket.count})
                      </span>
                    </span>
                  </div>
                ))}
              </div>

              <div style={{ marginTop: 16, borderTop: "1px solid var(--rule)", paddingTop: 4 }}>
                {topDebtors.map((d) => {
                  const breach = d.credit_limit_ngn > 0 && (d.open_balance ?? 0) > d.credit_limit_ngn;
                  const worst = bookings.filter((b) => b.debtor_id === d.id && b.status === "overdue");
                  const oldest = worst.sort((a, b) => a.event_date.localeCompare(b.event_date))[0];
                  return (
                    <div
                      key={d.id}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 10,
                        padding: "9px 0",
                        borderBottom: "1px dotted var(--rule)",
                      }}
                    >
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontSize: 13.5, fontWeight: 550, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                          {d.organization_name}
                        </div>
                        <div className="tiny muted">
                          {oldest ? `${daysOverdue(oldest.due_date)} days overdue` : "Current"} · limit {moneyCompact(d.credit_limit_ngn)}
                          {breach && <span style={{ color: "var(--red)" }}> · over limit</span>}
                        </div>
                      </div>
                      <div className="mono" style={{ fontSize: 13.5, fontWeight: 600, whiteSpace: "nowrap" }}>
                        {money(d.open_balance ?? 0)}
                      </div>
                      {can(user.role, "debtor.view") && oldest && (
                        <WhatsAppButton
                          booking={bookings.find((b) => b.id === oldest.id) ?? oldest}
                          property={property}
                          phone={d.contact_phone}
                          label=""
                          onSent={() => toast(`Opening WhatsApp for ${d.contact_person.split(" ")[0]}.`)}
                        />
                      )}
                    </div>
                  );
                })}
                {topDebtors.length === 0 && <p className="small muted" style={{ padding: "10px 0" }}>Every account is settled.</p>}
              </div>
            </div>
          </section>
        </div>

        <div className="stack">
          <section className="panel">
            <div className="panel-head">
              <h2>Diesel ledger</h2>
              <span className="hint">{range} days</span>
            </div>
            <div className="panel-body" style={{ paddingBottom: 12 }}>
              <div className="grid-2" style={{ gap: 12 }}>
                <div>
                  <div className="stat-label">Fuel purchased</div>
                  <div style={{ fontFamily: "var(--font-display)", fontSize: 24, letterSpacing: "-0.02em" }} className="mono">
                    {liters(dieselLiters, 0)}
                  </div>
                  <div className="tiny muted">{money(dieselSpend)}</div>
                </div>
                <div>
                  <div className="stat-label">Fuel burned</div>
                  <div style={{ fontFamily: "var(--font-display)", fontSize: 24, letterSpacing: "-0.02em" }} className="mono">
                    {liters(consumed, 0)}
                  </div>
                  <div className="tiny muted">
                    {consumed > 0 ? `${((leakLiters / consumed) * 100).toFixed(1)}% variance` : "No shifts logged"}
                  </div>
                </div>
              </div>
              <div className="meter" style={{ marginTop: 12, height: 10 }}>
                <span style={{ width: `${Math.min(100, (consumed / Math.max(1, dieselLiters)) * 100)}%`, background: "var(--teal)" }} />
              </div>
              <div className="baseline-note">
                <span>Opening stock would be {liters(Math.max(0, dieselLiters - consumed + leakLiters), 0)}</span>
                <span>{deliveries30.length} deliveries</span>
              </div>
            </div>
            <div className="panel-body" style={{ paddingTop: 0 }}>
              {deliveries30.slice(0, 3).map((d) => (
                <div key={d.id} className="row" style={{ padding: "7px 0", borderTop: "1px dotted var(--rule)", fontSize: 12.5 }}>
                  <IconTruck size={15} style={{ color: "var(--ink-3)" }} />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{d.supplier_name}</div>
                    <div className="tiny muted">{formatDate(d.delivered_at)} · ₦{d.cost_per_liter_ngn.toLocaleString()}/L</div>
                  </div>
                  <span className="right mono" style={{ fontWeight: 600 }}>{liters(d.liters_supplied, 0)}</span>
                </div>
              ))}
              <button className="btn btn-sm btn-block" style={{ marginTop: 10 }} onClick={() => navigate("/deliveries")}>
                <IconFuel size={14} /> Open delivery register
              </button>
            </div>
          </section>

          <section className="panel">
            <div className="panel-head">
              <h2>Latest extras</h2>
              <span className="hint">
                <IconReceipt size={12} style={{ verticalAlign: "-2px" }} /> signed at the hall
              </span>
            </div>
            <div className="panel-flush">
              {recentExtras.map((x) => (
                <div key={x.id} style={{ padding: "11px 18px", borderBottom: "1px solid var(--rule)" }}>
                  <div className="row" style={{ gap: 8 }}>
                    <span style={{ fontSize: 13, fontWeight: 550, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {x.item_description}
                    </span>
                    <span className="right mono" style={{ fontSize: 13, fontWeight: 600 }}>{money(x.line_total_ngn)}</span>
                  </div>
                  <div className="tiny muted" style={{ marginTop: 2 }}>
                    {x.client_signature_url ? "Signed by " : "No signature — "}
                    {x.client_rep_name ?? "unknown rep"}
                  </div>
                </div>
              ))}
            </div>
            <div className="panel-body" style={{ paddingTop: 0 }}>
              <button className="btn btn-sm btn-block" style={{ marginTop: 10 }} onClick={() => navigate("/events")}>
                <IconArrowUpRight size={14} /> Review event balances
              </button>
            </div>
          </section>

          <section className="panel">
            <div className="panel-head">
              <h2>Next bookings</h2>
              <span className="hint">{upcoming.length} scheduled</span>
            </div>
            <div className="panel-flush">
              {upcoming.length === 0 && <p className="small muted" style={{ padding: "14px 18px" }}>No future bookings yet.</p>}
              {upcoming.map((b) => (
                <div key={b.id} style={{ padding: "11px 18px", borderBottom: "1px solid var(--rule)" }}>
                  <div className="row">
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 550 }}>{b.event_title}</div>
                      <div className="tiny muted">
                        {formatDate(b.event_date)} · {b.hall_name}
                      </div>
                    </div>
                    <div className="right" style={{ textAlign: "right" }}>
                      <div className="mono" style={{ fontSize: 13, fontWeight: 600 }}>{money(b.balance_due_ngn)}</div>
                      <StatusBadge status={b.status} />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="panel">
            <div className="panel-head">
              <h2>Activity</h2>
              <span className="hint">append-only</span>
            </div>
            <div className="feed">
              {store.auditLog(5).map((a) => (
                <div className="feed-item" key={a.id}>
                  <div className="avatar sm" title={a.actor_name}>
                    {(a.actor_name ?? "?")
                      .split(" ")
                      .map((p) => p[0])
                      .slice(0, 2)
                      .join("")}
                  </div>
                  <div>
                    <p>
                      <b>{a.actor_name ?? "Unknown"}</b> <span className="muted">{auditVerb(a.action)}</span>{" "}
                      {a.detail}
                    </p>
                    <div className="when">
                      {formatStamp(a.created_at)} · {a.actor_role ? roleLabel(a.actor_role) : ""}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </>
  );
}

function greeting(): string {
  const hour = Number(
    new Intl.DateTimeFormat("en-NG", { hour: "2-digit", hour12: false, timeZone: "Africa/Lagos" }).format(new Date()),
  );
  if (hour < 12) return "morning";
  if (hour < 17) return "afternoon";
  return "evening";
}

export function weightedActual(logs: GeneratorLog[]): number | null {
  const usable = logs.filter((l) => (l.run_hours ?? 0) > 0 && l.fuel_consumed_liters !== null);
  const hours = usable.reduce((s, l) => s + (l.run_hours ?? 0), 0);
  if (hours <= 0) return null;
  const fuel = usable.reduce((s, l) => s + Math.max(0, l.fuel_consumed_liters ?? 0), 0);
  return fuel / hours;
}

function auditVerb(action: string): string {
  const map: Record<string, string> = {
    "shift.submitted": "logged a shift —",
    "anomaly.flagged": "triggered a flag —",
    "delivery.logged": "recorded a delivery —",
    "extra.logged": "added an extra —",
    "payment.recorded": "recorded a payment —",
    "credit.updated": "changed a credit limit —",
    "debtor.created": "added a debtor —",
    "booking.created": "created a booking —",
    "baseline.updated": "changed a baseline —",
  };
  return map[action] ?? action;
}

export function AlertRow({
  log,
  price,
  onOpen,
}: {
  log: GeneratorLog;
  price: number;
  onOpen: () => void;
}) {
  const idle = (log.idle_drop_liters ?? 0) > 5;
  return (
    <button
      className={`alert-item ${idle && !log.anomaly_reason?.includes("Burn") ? "warn" : ""}`}
      onClick={onOpen}
      style={{ textAlign: "left", border: "none", borderBottom: "1px solid var(--rule)", cursor: "pointer", width: "100%", font: "inherit", color: "inherit" }}
    >
      <span className="stripe" />
      <div style={{ minWidth: 0 }}>
        <h4>{log.generator_name}</h4>
        <div className="alert-meta">
          <span>{formatWeekday(log.shift_date)}</span>
          <span>·</span>
          <span>{formatStamp(log.start_time)}</span>
        </div>
        <div className="alert-reason">{log.anomaly_reason}</div>
        <div className="alert-figures">
          <div className="af">
            <b>{log.actual_lph?.toFixed(1) ?? "—"} L/h</b>
            <span>actual burn</span>
          </div>
          <div className="af">
            <b>{pct(log.variance_pct)}</b>
            <span>vs baseline</span>
          </div>
          <div className="af">
            <b>{liters(log.fuel_consumed_liters)}</b>
            <span>consumed</span>
          </div>
          <div className="af">
            <b>{log.run_hours?.toFixed(1)}h</b>
            <span>runtime</span>
          </div>
        </div>
      </div>
      <div className="alert-side">
        <span className="alert-value">{money((log.leaked_liters ?? 0) * price)}</span>
        <span className="tiny muted">{liters(log.leaked_liters)} variance</span>
        <span className="btn btn-sm" style={{ marginTop: 2 }}>
          Review <IconChevronRight size={12} />
        </span>
      </div>
    </button>
  );
}
