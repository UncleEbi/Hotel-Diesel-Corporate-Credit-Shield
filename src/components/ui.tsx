import { useEffect, useState } from "react";
import { IconArrowUpRight } from "../components/icons";

export function StatusBadge({ status }: { status: string }) {
  const map: Record<string, { cls: string; label: string }> = {
    paid: { cls: "badge-ok", label: "Paid" },
    partial: { cls: "badge-warn", label: "Partial" },
    unpaid: { cls: "badge-mute", label: "Unpaid" },
    overdue: { cls: "badge-flag", label: "Overdue" },
    flagged: { cls: "badge-flag", label: "Flagged" },
    ok: { cls: "badge-ok", label: "OK" },
    active: { cls: "badge-ok", label: "Active" },
    pilot: { cls: "badge-info", label: "Pilot" },
    past_due: { cls: "badge-flag", label: "Past due" },
  };
  const s = map[status] ?? { cls: "badge-mute", label: status };
  return <span className={`badge ${s.cls}`}>{s.label}</span>;
}

export function AnomalyBadge({ flagged }: { flagged: number | boolean }) {
  return flagged ? (
    <span className="badge badge-flag">
      <span className="dot" /> Flagged
    </span>
  ) : (
    <span className="badge badge-ok">OK</span>
  );
}

export function SectionRule({
  title,
  count,
  aside,
  children,
}: {
  title: string;
  count?: string | number;
  aside?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className="section-rule">
      <h2>{title}</h2>
      {count !== undefined && <span className="count">{count}</span>}
      {aside && <div className="aside">{aside}</div>}
      {children}
    </div>
  );
}

export function Stat({
  label,
  value,
  sub,
  hint,
  negative,
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  sub?: React.ReactNode;
  hint?: React.ReactNode;
  negative?: boolean;
}) {
  return (
    <div>
      <div className="stat-label">{label}</div>
      <div className={`stat-figure ${negative ? "negative" : ""}`}>{value}</div>
      {sub && <div className="stat-sub">{sub}</div>}
      {hint}
    </div>
  );
}

export function PageHead({
  title,
  lede,
  actions,
}: {
  title: string;
  lede?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div className="page-head">
      <div>
        <h1>{title}</h1>
        {lede && <p className="lede">{lede}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </div>
  );
}

export function Field({
  label,
  help,
  error,
  children,
  full,
}: {
  label: string;
  help?: React.ReactNode;
  error?: string;
  children: React.ReactNode;
  full?: boolean;
}) {
  return (
    <div className={`field ${full ? "full" : ""}`}>
      <label>{label}</label>
      {children}
      {help && !error && <span className="help">{help}</span>}
      {error && <span className="help" style={{ color: "var(--red)" }}>{error}</span>}
    </div>
  );
}

export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div className="form-error" role="alert" style={{ gridColumn: "1 / -1" }}>
      {message}
    </div>
  );
}

export function EmptyState({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="empty">
      <h3>{title}</h3>
      <p>{body}</p>
      {action}
    </div>
  );
}

export function WatClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, []);
  const time = new Intl.DateTimeFormat("en-NG", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Africa/Lagos",
  }).format(now);
  const day = new Intl.DateTimeFormat("en-NG", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "Africa/Lagos",
  }).format(now);
  return (
    <div className="wat-clock">
      {time} <span>WAT</span> · {day}
    </div>
  );
}

export function LeakLink({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button className="link" onClick={onClick}>
      {children} <IconArrowUpRight size={12} style={{ verticalAlign: "baseline" }} />
    </button>
  );
}
