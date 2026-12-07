import { useSheet, SheetHeader } from "../app/sheet";
import { formatDate, formatShiftRange, formatStamp, liters, money, pct } from "../lib/format";
import type { GeneratorLog } from "../lib/types";
import { AnomalyBadge } from "../components/ui";
import { IconCamera } from "../components/icons";

/** Read-only drill-down for one shift log (append-only record). */
export function LogDetail({
  log,
  onPhoto,
}: {
  log: GeneratorLog;
  onPhoto: (src: string, caption?: string) => void;
}) {
  const { close } = useSheet();
  const price = 1510;
  return (
    <>
      <SheetHeader
        title={log.generator_name ?? "Shift log"}
        sub={`${formatDate(log.shift_date)} · ${formatShiftRange(log.start_time, log.stop_time)}`}
        onClose={close}
      />
      <div className="sheet-body">
        <div className="row wrap" style={{ marginBottom: 14 }}>
          <AnomalyBadge flagged={log.anomaly_flag} />
          <span className="badge badge-mute">{log.run_hours?.toFixed(2)} h runtime</span>
          <span className="badge badge-mute">{log.logged_by_name ?? "Operator"}</span>
        </div>

        {log.anomaly_flag && (
          <div className="notice notice-flag" style={{ marginBottom: 16 }}>
            <div>
              <b>Triggered by the database</b>
              <div style={{ marginTop: 3 }}>{log.anomaly_reason}</div>
            </div>
          </div>
        )}

        <div className="grid-2">
          <dl>
            <div className="kv">
              <dt>Dipstick start</dt>
              <dd>{liters(log.dipstick_start_liters)}</dd>
            </div>
            <div className="kv">
              <dt>Dipstick stop</dt>
              <dd>{liters(log.dipstick_stop_liters)}</dd>
            </div>
            <div className="kv">
              <dt>Refilled during shift</dt>
              <dd>{liters(log.refilled_during_shift_liters)}</dd>
            </div>
            <div className="kv">
              <dt>Fuel consumed</dt>
              <dd>{liters(log.fuel_consumed_liters)}</dd>
            </div>
          </dl>
          <dl>
            <div className="kv">
              <dt>Hour meter start</dt>
              <dd>{log.hour_meter_start?.toFixed(1) ?? "—"}</dd>
            </div>
            <div className="kv">
              <dt>Hour meter stop</dt>
              <dd>{log.hour_meter_stop?.toFixed(1) ?? "—"}</dd>
            </div>
            <div className="kv">
              <dt>Actual burn</dt>
              <dd>{log.actual_lph?.toFixed(2) ?? "—"} L/h</dd>
            </div>
            <div className="kv">
              <dt>Variance</dt>
              <dd style={{ color: log.anomaly_flag ? "var(--red)" : "inherit" }}>{pct(log.variance_pct)}</dd>
            </div>
          </dl>
        </div>

        <div className="notice notice-info" style={{ marginTop: 16 }}>
          <div>
            Estimated cost of variance: <b>{money((log.leaked_liters ?? 0) * price)}</b> for{" "}
            {liters(log.leaked_liters)}. Logs cannot be edited after submission — a correction is a new entry.
          </div>
        </div>

        <div style={{ marginTop: 18 }}>
          <div className="label" style={{ marginBottom: 6 }}>
            Dipstick photo
          </div>
          {log.dipstick_photo_url ? (
            <button
              className="thumb-btn"
              style={{ width: "100%", height: 150 }}
              onClick={() => onPhoto(log.dipstick_photo_url!, `${log.generator_name} dipstick at ${liters(log.dipstick_stop_liters)}`)}
              aria-label="Open dipstick photo"
            >
              <img src={log.dipstick_photo_url} alt="Dipstick reading" style={{ objectFit: "contain" }} />
            </button>
          ) : (
            <div className="notice notice-warn">
              <IconCamera size={15} />
              <span>No photo attached to this shift. Ask the operator to photograph the dipstick next time.</span>
            </div>
          )}
        </div>

        <p className="tiny muted" style={{ marginTop: 18 }}>
          Submitted {formatStamp(log.created_at)} WAT. Record ID {log.id.slice(0, 8)}.
        </p>
      </div>
    </>
  );
}
