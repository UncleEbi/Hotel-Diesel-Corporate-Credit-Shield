import { useState } from "react";
import { useApp, useStore } from "../app/state";
import { useNavigate } from "../app/router";
import { useSheet } from "../app/sheet";
import { can } from "../lib/db";
import { downloadCsv, formatStamp, formatWeekday, liters, money, pct } from "../lib/format";
import { EmptyState, PageHead, SectionRule } from "../components/ui";
import { usePhotoViewer } from "../components/inputs";
import { LogDetail } from "./LogDetail";
import { ReviewSheet } from "../components/ReviewSheet";
import { IconBolt, IconCheck, IconDownload, IconFuel, IconTrend } from "../components/icons";

export function Alerts() {
  const { user } = useApp();
  const store = useStore();
  const { open } = useSheet();
  const navigate = useNavigate();
  const viewPhoto = usePhotoViewer();

  const property = store.property();
  const logs = store.logs(200);
  const flagged = logs.filter((l) => l.anomaly_flag);
  const clean = logs.filter((l) => !l.anomaly_flag);
  const [kind, setKind] = useState<"all" | "burn" | "idle" | "zero">("all");

  if (!user) return null;

  const filtered = flagged.filter((l) => {
    if (kind === "all") return true;
    const reason = l.anomaly_reason ?? "";
    if (kind === "burn") return reason.includes("Burn");
    if (kind === "idle") return reason.includes("Idle");
    return reason.includes("Zero");
  });

  const leakLiters = flagged.reduce((s, l) => s + (l.leaked_liters ?? 0), 0);
  const summary = store.anomalySummary();
  const leakValue = leakLiters * property.diesel_price_ngn;
  const burnCount = flagged.filter((l) => l.anomaly_reason?.includes("Burn")).length;
  const idleCount = flagged.filter((l) => l.anomaly_reason?.includes("Idle")).length;

  const exportAlerts = () => {
    downloadCsv(`leakage-alerts-${new Date().toISOString().slice(0, 10)}.csv`, [
      ["Shift date", "Generator", "Start", "Stop", "Runtime (h)", "Consumed (L)", "Actual L/h", "Variance %", "Idle drop (L)", "Leakage (L)", "Leakage (NGN)", "Reason"],
      ...flagged.map((l) => [
        l.shift_date,
        l.generator_name,
        l.start_time,
        l.stop_time,
        l.run_hours?.toFixed(2),
        l.fuel_consumed_liters?.toFixed(2),
        l.actual_lph?.toFixed(2),
        l.variance_pct?.toFixed(1),
        l.idle_drop_liters?.toFixed(1),
        l.leaked_liters?.toFixed(1),
        ((l.leaked_liters ?? 0) * property.diesel_price_ngn).toFixed(0),
        l.anomaly_reason,
      ]),
    ]);
  };

  return (
    <>
      <PageHead
        title="Leakage alerts"
        lede={
          <>
            Every flag below was raised by the database when the reading was submitted — including idle tank drops
            between shifts, which are invisible on a shift-by-shift report.
          </>
        }
        actions={
          can(user.role, "finance.export") && (
            <button className="btn" onClick={exportAlerts}>
              <IconDownload size={15} /> Export CSV
            </button>
          )
        }
      />

      <div className="ledger-band" style={{ marginBottom: 22 }}>
        <div className="ledger-cell">
          <div className="stat-label">
            <IconFuel size={14} /> Variance value
          </div>
          <div className="stat-figure negative">{money(leakValue)}</div>
          <div className="stat-sub">
            {liters(leakLiters)} at ₦{property.diesel_price_ngn.toLocaleString()}/L replacement cost
          </div>
        </div>
        <div className="ledger-cell">
          <div className="stat-label">
            <IconBolt size={14} /> Flags raised
          </div>
          <div className="stat-figure">{flagged.length}</div>
          <div className="stat-sub">
            {summary.open} open · {summary.recovered + summary.confirmed} closed with judgement ·{" "}
            {summary.explained} explained
          </div>
        </div>
        <div className="ledger-cell">
          <div className="stat-label">
            <IconCheck size={14} /> Clean shifts
          </div>
          <div className="stat-figure">{clean.length}</div>
          <div className="stat-sub">
            {logs.length ? ((clean.length / logs.length) * 100).toFixed(0) : 0}% of logged shifts within tolerance
          </div>
        </div>
      </div>

      <div className="row wrap" style={{ marginBottom: 14, gap: 8 }}>
        <div className="seg" role="group" aria-label="Filter by anomaly type">
          <button aria-pressed={kind === "all"} onClick={() => setKind("all")}>All ({flagged.length})</button>
          <button aria-pressed={kind === "burn"} onClick={() => setKind("burn")}>Burn rate ({burnCount})</button>
          <button aria-pressed={kind === "idle"} onClick={() => setKind("idle")}>Idle drop ({idleCount})</button>
          <button aria-pressed={kind === "zero"} onClick={() => setKind("zero")}>Zero drop</button>
        </div>
        <span className="tiny muted right">Records are append-only · corrections are new entries</span>
      </div>

      <div className="stack">
        {filtered.map((log) => (
          <section key={log.id} className="panel" style={{ overflow: "hidden" }}>
            <div style={{ display: "grid", gridTemplateColumns: "5px 1fr", minHeight: 60 }}>
              <div style={{ background: "var(--red)", backgroundImage: "var(--hatch)" }} />
              <div className="panel-body" style={{ padding: "14px 18px" }}>
                <div className="row wrap" style={{ alignItems: "flex-start", gap: 10 }}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="row wrap" style={{ gap: 7 }}>
                      <span className="badge badge-flag">
                        <span className="dot" /> {log.anomaly_reason?.includes("Idle") ? "Idle drop" : log.anomaly_reason?.includes("Zero") ? "Zero drop" : "Burn rate"}
                      </span>
                      <span className="badge badge-mute">{log.generator_name}</span>
                      {!log.review_outcome || log.review_outcome === "open" ? (
                        <span className="badge badge-flag badge-outline">Open</span>
                      ) : log.review_outcome === "recovered" ? (
                        <span className="badge badge-ok">
                          <IconCheck size={11} /> Recovered {liters(log.recovered_liters ?? 0)}
                        </span>
                      ) : log.review_outcome === "confirmed" ? (
                        <span className="badge badge-mute">Confirmed loss</span>
                      ) : (
                        <span className="badge badge-mute">Explained</span>
                      )}
                    </div>
                    <h3 style={{ fontSize: 15, fontWeight: 600, marginTop: 7 }}>
                      {formatWeekday(log.shift_date)} · {formatStamp(log.start_time)}
                    </h3>
                    <p className="small" style={{ color: "var(--red)", marginTop: 3 }}>{log.anomaly_reason}</p>
                    {log.review_outcome && log.review_outcome !== "open" && log.review_note && (
                      <p className="review-note">
                        <b>{log.reviewed_by_name ?? "Reviewed"}</b> · {formatStamp(log.reviewed_at ?? "")} — {log.review_note}
                      </p>
                    )}
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <div className="tiny muted">Estimated leakage</div>
                    <div className="mono" style={{ fontFamily: "var(--font-display)", fontSize: 24, color: "var(--red)" }}>
                      {money((log.leaked_liters ?? 0) * property.diesel_price_ngn)}
                    </div>
                    <div className="tiny muted">{liters(log.leaked_liters)}</div>
                  </div>
                </div>

                <div className="alert-figures" style={{ marginTop: 12 }}>
                  <div className="af"><b>{log.run_hours?.toFixed(1)}h</b><span>runtime</span></div>
                  <div className="af"><b>{liters(log.fuel_consumed_liters)}</b><span>consumed</span></div>
                  <div className="af"><b>{log.actual_lph?.toFixed(1) ?? "—"}</b><span>actual L/h</span></div>
                  <div className="af"><b>{log.expected_burn_rate_lph?.toFixed(1)}</b><span>baseline L/h</span></div>
                  <div className="af"><b style={{ color: "var(--red)" }}>{pct(log.variance_pct)}</b><span>variance</span></div>
                  <div className="af"><b>{log.idle_drop_liters !== null && log.idle_drop_liters !== undefined ? liters(log.idle_drop_liters) : "—"}</b><span>idle drop</span></div>
                </div>

                <div className="row wrap" style={{ marginTop: 12, gap: 8 }}>
                  <button className="btn btn-sm" onClick={() => open(<LogDetail log={log} onPhoto={viewPhoto} />, { wide: true })}>
                    Review readings
                  </button>
                  <button className="btn btn-sm btn-ghost" onClick={() => navigate("/diesel")}>
                    Log next shift
                  </button>
                  {(!log.review_outcome || log.review_outcome === "open") && can(user.role, "anomaly.review") && (
                    <button
                      className="btn btn-sm btn-primary"
                      onClick={() => open(<ReviewSheet log={log} />, { wide: true })}
                    >
                      <IconCheck size={13} /> Close this flag
                    </button>
                  )}
                  <span className="tiny muted right">Logged {formatStamp(log.created_at)} by {log.logged_by_name}</span>
                </div>
              </div>
            </div>
          </section>
        ))}
        {filtered.length === 0 && (
          <div className="panel">
            <EmptyState
              title="Nothing flagged here"
              body="Either the tank is behaving, or an operator forgot to enter a reading. A missing log is its own kind of leak — check the shift register."
              action={<button className="btn" onClick={() => navigate("/diesel")}>Open shift log</button>}
            />
          </div>
        )}
      </div>

      <div style={{ marginTop: 26 }}>
        <SectionRule title="What the engine checks" count="4 rules" />
        <div className="grid-2">
          <RuleCard
            title="Abnormal burn rate"
            body="Actual litres per run-hour is compared with the generator's baseline. Anything above the tolerance band (15% by default) is flagged, and the excess litres are priced at replacement cost."
            formula="(F ÷ ΔH) vs baseline → V%"
          />
          <RuleCard
            title="Zero or negative fuel drop"
            body="If the dipstick barely moves across a shift longer than 15 minutes, either the fuel went somewhere else or the reading was invented. Both are worth a look."
            formula="F ≤ 0 and ΔH > 0.25 h"
          />
          <RuleCard
            title="Idle tank drop"
            body="Between two shifts the tank should only fall if fuel was pumped out. The check adds back any delivery, so a refill is never mistaken for theft."
            formula="prev closing + deliveries − next opening > 5 L"
          />
          <RuleCard
            title="Append-only evidence"
            body="A slide rule is only as good as the readings. Operators cannot edit or delete a submitted log, so the tank ledger cannot be quietly tidied after the fact."
            formula="UPDATE / DELETE rejected by trigger"
          />
        </div>
      </div>
    </>
  );
}

function RuleCard({ title, body, formula }: { title: string; body: string; formula: string }) {
  return (
    <div className="panel panel-body">
      <div className="row">
        <IconTrend size={15} style={{ color: "var(--green-700)" }} />
        <h3 style={{ fontSize: 14, fontWeight: 600 }}>{title}</h3>
      </div>
      <p className="small muted" style={{ marginTop: 6, lineHeight: 1.55 }}>{body}</p>
      <code className="tiny mono" style={{ display: "block", marginTop: 8, background: "var(--surface-2)", padding: "6px 8px", borderRadius: 2, color: "var(--ink-2)" }}>
        {formula}
      </code>
    </div>
  );
}
