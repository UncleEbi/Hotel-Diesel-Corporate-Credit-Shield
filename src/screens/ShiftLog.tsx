import { useMemo, useState } from "react";
import { useApp, useStore } from "../app/state";
import { useSheet } from "../app/sheet";
import { useNavigate } from "../app/router";
import { can } from "../lib/db";
import {
  formatDate,
  formatShiftRange,
  formatWeekday,
  formatHours,
  liters,
  pct,
  todayWAT,
} from "../lib/format";
import type { GeneratorLog } from "../lib/types";
import { AnomalyBadge, EmptyState, Field, FormError, PageHead, SectionRule } from "../components/ui";
import { PhotoField } from "../components/photo";
import { LogDetail } from "./LogDetail";
import { usePhotoViewer } from "../components/inputs";
import { IconAlert, IconBolt, IconCamera, IconCheck } from "../components/icons";

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export function ShiftLog() {
  const { user, toast, refresh } = useApp();
  const store = useStore();
  const navigate = useNavigate();
  const { open } = useSheet();
  const viewPhoto = usePhotoViewer();

  const gens = store.generators();
  const [generatorId, setGeneratorId] = useState(gens[0]?.id ?? "");
  const [shiftDate, setShiftDate] = useState(todayWAT());
  const [startTime, setStartTime] = useState("18:00");
  const [endTime, setEndTime] = useState("23:00");
  const [nextDay, setNextDay] = useState(false);
  const [hmStart, setHmStart] = useState("");
  const [hmStop, setHmStop] = useState("");
  const [dipStart, setDipStart] = useState("");
  const [dipStop, setDipStop] = useState("");
  const [refilled, setRefilled] = useState("0");
  const [photo, setPhoto] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const gen = gens.find((g) => g.id === generatorId);
  const last = generatorId ? store.lastLog(generatorId) : null;
  const logs = store.logs(40);

  const preview = useMemo(() => {
    if (!gen) return null;
    const s = new Date(`${shiftDate}T${startTime}:00+01:00`);
    let e = new Date(`${shiftDate}T${endTime}:00+01:00`);
    if (nextDay || e <= s) e = new Date(e.getTime() + 86_400_000);
    const clockHours = (e.getTime() - s.getTime()) / 3_600_000;
    const hms = Number(hmStart);
    const hme = Number(hmStop);
    const hours =
      hmStart.trim() !== "" && hmStop.trim() !== "" && hme > hms ? hme - hms : clockHours;
    const ds = Number(dipStart);
    const de = Number(dipStop);
    const ref = Number(refilled || 0);
    if (!Number.isFinite(ds) || !Number.isFinite(de) || dipStart === "" || dipStop === "") return { hours, invalid: true as const };
    const fuel = ds + ref - de;
    const lph = hours > 0 ? fuel / hours : 0;
    const variance = gen.expected_burn_rate_lph > 0 ? ((lph - gen.expected_burn_rate_lph) / gen.expected_burn_rate_lph) * 100 : 0;
    const idle = last ? last.dipstick_stop_liters - ds : null;
    return {
      hours,
      invalid: false as const,
      fuel,
      lph,
      variance,
      overBurn: variance > gen.tolerance_pct,
      zeroDrop: fuel <= 0 && hours > 0.25,
      idleDrop: idle !== null && idle > 5 ? idle : null,
      idle,
    };
  }, [gen, shiftDate, startTime, endTime, nextDay, hmStart, hmStop, dipStart, dipStop, refilled, last]);

  if (!user || !gen) {
    return <EmptyState title="No generators configured" body="Add a generator before logging a shift." />;
  }

  const allowed = can(user.role, "generator.log");

  const useLast = () => {
    if (!last) return;
    setHmStart(last.hour_meter_stop?.toString() ?? "");
    setDipStart(last.dipstick_stop_liters.toString());
    setPhoto(null);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!allowed) return;
    if (!TIME_RE.test(startTime) || !TIME_RE.test(endTime)) {
      setError("Enter times as HH:MM, for example 18:00.");
      return;
    }
    try {
      setSubmitting(true);
      const log = store.submitShiftLog(
        {
          generatorId,
          shiftDate,
          startTime,
          endTime,
          nextDay,
          hourMeterStart: hmStart,
          hourMeterStop: hmStop,
          dipstickStart: dipStart,
          dipstickStop: dipStop,
          refilled,
          photoUrl: photo,
        },
        user,
      );
      refresh();
      toast(
        log.anomaly_flag
          ? `Saved. The database flagged this shift: ${log.anomaly_reason}`
          : `Saved. ${formatHours(log.run_hours)} at ${log.actual_lph?.toFixed(1)} L/h — within tolerance.`,
        log.anomaly_flag ? "error" : "ok",
      );
      setHmStart("");
      setHmStop("");
      setDipStart("");
      setDipStop("");
      setRefilled("0");
      setPhoto(null);
      navigate(`/diesel?logged=${log.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the shift.");
    } finally {
      setSubmitting(false);
    }
  };

  const flagged = logs.filter((l) => l.anomaly_flag);

  return (
    <>
      <PageHead
        title="Shift log"
        lede={
          <>
            Append-only readings for {gen.name}. Enter the dipstick before and after the run — the database
            computes burn rate, flags variance, and checks the tank between shifts.
          </>
        }
        actions={
          <button className="btn" onClick={() => navigate("/deliveries")}>
            <IconCamera size={15} /> Log a delivery instead
          </button>
        }
      />

      {!allowed && (
        <div className="notice notice-warn" style={{ marginBottom: 18 }}>
          <IconAlert size={16} />
          <span>
            Your role can read shift logs but not submit them. Sign in as the generator operator or the owner to
            log a shift.
          </span>
        </div>
      )}

      <div className="dash-grid">
        <form className="panel" onSubmit={submit} noValidate>
          <div className="panel-head">
            <h2>New shift reading</h2>
            <span className="hint">{formatDate(todayWAT())}</span>
          </div>
          <div className="panel-body">
            <div className="form-grid">
              <Field label="Generator" full>
                <select
                  className="select"
                  value={generatorId}
                  onChange={(e) => setGeneratorId(e.target.value)}
                  disabled={!allowed}
                >
                  {gens.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name} — {g.expected_burn_rate_lph} L/h baseline
                    </option>
                  ))}
                </select>
              </Field>

              <Field label="Shift date">
                <input
                  className="input"
                  type="date"
                  value={shiftDate}
                  max={todayWAT()}
                  onChange={(e) => setShiftDate(e.target.value)}
                  disabled={!allowed}
                />
              </Field>
              <div className="field">
                <label>Shift window</label>
                <div className="row" style={{ gap: 6 }}>
                  <input
                    className="input"
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    aria-label="Start time"
                    disabled={!allowed}
                  />
                  <span className="muted">–</span>
                  <input
                    className="input"
                    type="time"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    aria-label="Stop time"
                    disabled={!allowed}
                  />
                </div>
                <label className="check" style={{ marginTop: 4 }}>
                  <input type="checkbox" checked={nextDay} onChange={(e) => setNextDay(e.target.checked)} disabled={!allowed} />
                  Runs past midnight
                </label>
              </div>

              <Field label="Hour meter start" help="Optional. Used instead of clock time when both are entered.">
                <input
                  className="input"
                  inputMode="decimal"
                  value={hmStart}
                  onChange={(e) => setHmStart(e.target.value)}
                  placeholder={last?.hour_meter_stop?.toString() ?? "e.g. 1290.5"}
                  disabled={!allowed}
                />
              </Field>
              <Field label="Hour meter stop">
                <input
                  className="input"
                  inputMode="decimal"
                  value={hmStop}
                  onChange={(e) => setHmStop(e.target.value)}
                  placeholder="e.g. 1295.5"
                  disabled={!allowed}
                />
              </Field>

              <Field label="Dipstick start" help={last ? `Last shift closed at ${liters(last.dipstick_stop_liters)}.` : "Tank capacity limit applies."}>
                <div className="input-group">
                  <input
                    className="input"
                    inputMode="decimal"
                    value={dipStart}
                    onChange={(e) => setDipStart(e.target.value)}
                    placeholder="Litres in tank"
                    disabled={!allowed}
                  />
                  <span className="input-suffix">L</span>
                </div>
              </Field>
              <Field label="Dipstick stop">
                <div className="input-group">
                  <input
                    className="input"
                    inputMode="decimal"
                    value={dipStop}
                    onChange={(e) => setDipStop(e.target.value)}
                    placeholder="Litres in tank"
                    disabled={!allowed}
                  />
                  <span className="input-suffix">L</span>
                </div>
              </Field>

              <Field label="Refilled during shift" help="Fuel added to this generator between the two readings.">
                <div className="input-group">
                  <input
                    className="input"
                    inputMode="decimal"
                    value={refilled}
                    onChange={(e) => setRefilled(e.target.value)}
                    disabled={!allowed}
                  />
                  <span className="input-suffix">L</span>
                </div>
              </Field>

              <PhotoField
                label="Dipstick photo"
                help="Photograph the stick against the tank gauge. This is the evidence if a flag is disputed."
                value={photo}
                onChange={setPhoto}
                required={false}
              />

              <FormError message={error} />
            </div>

            {preview && !preview.invalid && (
              <div className="panel" style={{ marginTop: 14, background: "var(--surface-2)" }}>
                <div className="panel-body" style={{ padding: 14 }}>
                  <div className="row" style={{ alignItems: "baseline", gap: 10, marginBottom: 8 }}>
                    <span className="label" style={{ margin: 0 }}>Database will compute</span>
                    <button type="button" className="link right tiny" onClick={useLast} disabled={!last}>
                      Copy last closing readings
                    </button>
                  </div>
                  <div className="gen-figures" style={{ margin: 0 }}>
                    <div>
                      <b>{formatHours(preview.hours)}</b>
                      <span>run time</span>
                    </div>
                    <div>
                      <b>{liters(preview.fuel)}</b>
                      <span>consumed</span>
                    </div>
                    <div>
                      <b>{preview.lph.toFixed(1)} L/h</b>
                      <span>burn rate</span>
                    </div>
                    <div>
                      <b style={{ color: preview.overBurn ? "var(--red)" : "inherit" }}>{pct(preview.variance)}</b>
                      <span>variance</span>
                    </div>
                  </div>
                  {(preview.overBurn || preview.zeroDrop || preview.idleDrop) && (
                    <div className="notice notice-flag" style={{ marginTop: 10, fontSize: 12 }}>
                      <IconAlert size={14} />
                      <span>
                        This entry will be flagged:{" "}
                        {[
                          preview.overBurn ? `abnormal burn rate (${pct(preview.variance)})` : null,
                          preview.zeroDrop ? "zero or negative fuel drop" : null,
                          preview.idleDrop ? `idle tank drop of ${liters(preview.idleDrop)}` : null,
                        ]
                          .filter(Boolean)
                          .join("; ")}
                        .
                      </span>
                    </div>
                  )}
                  {preview.idle !== null && preview.idle <= 5 && preview.idle > 0 && (
                    <p className="tiny muted" style={{ marginTop: 8 }}>
                      Tank continuity: {liters(preview.idle)} unaccounted since the last shift (within the 5 L tolerance).
                    </p>
                  )}
                </div>
              </div>
            )}

            <div className="row wrap" style={{ marginTop: 16 }}>
              <button className="btn btn-primary" type="submit" disabled={!allowed || submitting || !!preview?.invalid}>
                <IconCheck size={15} /> {submitting ? "Saving…" : "Submit shift reading"}
              </button>
              <span className="tiny muted">Submitted logs cannot be edited. A mistake is a new correction entry.</span>
            </div>
          </div>
        </form>

        <div className="stack">
          <section className="panel">
            <div className="panel-head">
              <h2>This generator</h2>
              <span className="hint">{gen.kva_rating} kVA · {gen.tank_capacity_liters} L tank</span>
            </div>
            <div className="panel-body">
              <dl>
                <div className="kv">
                  <dt>Baseline burn rate</dt>
                  <dd>{gen.expected_burn_rate_lph} L/h</dd>
                </div>
                <div className="kv">
                  <dt>Tolerance</dt>
                  <dd>±{gen.tolerance_pct}%</dd>
                </div>
                <div className="kv">
                  <dt>Flagged shifts</dt>
                  <dd style={{ color: (gen.flagged_shifts ?? 0) > 0 ? "var(--red)" : "inherit" }}>
                    {gen.flagged_shifts ?? 0}
                  </dd>
                </div>
                <div className="kv">
                  <dt>Estimated leakage</dt>
                  <dd>{liters(gen.leak_liters ?? 0)}</dd>
                </div>
                {last && (
                  <>
                    <div className="kv">
                      <dt>Last reading</dt>
                      <dd>{formatShiftRange(last.start_time, last.stop_time)}</dd>
                    </div>
                    <div className="kv">
                      <dt>Tank at close</dt>
                      <dd>{liters(last.dipstick_stop_liters)}</dd>
                    </div>
                  </>
                )}
              </dl>
              {last?.dipstick_photo_url && (
                <button
                  className="thumb-btn"
                  style={{ width: "100%", height: 90, marginTop: 10 }}
                  onClick={() => viewPhoto(last.dipstick_photo_url!, "Last dipstick photo")}
                >
                  <img src={last.dipstick_photo_url} alt="Last dipstick reading" style={{ objectFit: "contain" }} />
                </button>
              )}
            </div>
          </section>

          <section className="panel">
            <div className="panel-head">
              <h2>Recent submissions</h2>
              <span className="hint">
                {flagged.length} flagged of {logs.length}
              </span>
            </div>
            <div className="panel-flush">
              {logs.slice(0, 8).map((log) => (
                <LogRow key={log.id} log={log} onOpen={() => open(<LogDetail log={log} onPhoto={viewPhoto} />, { wide: true })} />
              ))}
              {logs.length === 0 && <p className="small muted" style={{ padding: 16 }}>No shift has been logged yet.</p>}
            </div>
          </section>

          <div className="notice notice-info">
            <IconBolt size={15} />
            <span>
              Tip for operators: take the dipstick photo before leaving the plant room. Photos are what settle a
              dispute with the fuel attendant.
            </span>
          </div>
        </div>
      </div>

      <div style={{ marginTop: 26 }}>
        <SectionRule title="All shift logs" count={`${logs.length} latest`} aside={<span className="tiny muted">Newest first</span>} />
        <div className="panel panel-flush">
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Shift</th>
                  <th>Generator</th>
                  <th className="num">Runtime</th>
                  <th className="num">Consumed</th>
                  <th className="num">L/h</th>
                  <th className="num">Variance</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {logs.map((log) => (
                  <tr key={log.id} className={log.anomaly_flag ? "row-alert" : ""}>
                    <td>
                      <div style={{ fontWeight: 550 }}>{formatWeekday(log.shift_date)}</div>
                      <div className="tiny muted">{formatShiftRange(log.start_time, log.stop_time)}</div>
                    </td>
                    <td>{log.generator_name}</td>
                    <td className="num">{formatHours(log.run_hours)}</td>
                    <td className="num">{liters(log.fuel_consumed_liters)}</td>
                    <td className="num">{log.actual_lph?.toFixed(1) ?? "—"}</td>
                    <td className="num" style={{ color: log.anomaly_flag ? "var(--red)" : "inherit" }}>
                      {pct(log.variance_pct)}
                    </td>
                    <td>
                      <AnomalyBadge flagged={log.anomaly_flag} />
                    </td>
                    <td className="num">
                      <button
                        className="btn btn-sm btn-ghost"
                        onClick={() => open(<LogDetail log={log} onPhoto={viewPhoto} />, { wide: true })}
                      >
                        Open
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </>
  );
}

function LogRow({ log, onOpen }: { log: GeneratorLog; onOpen: () => void }) {
  return (
    <button
      onClick={onOpen}
      style={{
        display: "block",
        width: "100%",
        textAlign: "left",
        background: "none",
        border: "none",
        borderBottom: "1px solid var(--rule)",
        padding: "10px 18px",
        cursor: "pointer",
        font: "inherit",
        color: "inherit",
      }}
    >
      <div className="row">
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 13, fontWeight: 550 }}>{formatWeekday(log.shift_date)}</div>
          <div className="tiny muted">
            {formatShiftRange(log.start_time, log.stop_time)} · {liters(log.fuel_consumed_liters)}
          </div>
        </div>
        <div className="right">
          {log.anomaly_flag ? <AnomalyBadge flagged /> : <span className="badge badge-ok">OK</span>}
        </div>
      </div>
      {log.anomaly_flag && (
        <div className="tiny" style={{ color: "var(--red)", marginTop: 4 }}>
          {log.anomaly_reason}
        </div>
      )}
    </button>
  );
}
