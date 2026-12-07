import { useMemo, useState } from "react";
import { useApp, useStore } from "../app/state";
import { roleLabel } from "../lib/db";
import { formatDate, formatTime, formatWeekday, initials } from "../lib/format";
import type { AuditEntry } from "../lib/types";
import { EmptyState, PageHead, SectionRule } from "../components/ui";
import { IconDownload, IconHistory, IconLock, IconSearch } from "../components/icons";
import { downloadCsv } from "../lib/format";

const ACTION_META: Record<string, { label: string; tone: "ok" | "warn" | "flag" | "info" | "mute" }> = {
  "shift.submitted": { label: "Shift submitted", tone: "info" },
  "anomaly.flagged": { label: "Anomaly flagged", tone: "flag" },
  "delivery.logged": { label: "Delivery logged", tone: "ok" },
  "extra.logged": { label: "Extra logged", tone: "warn" },
  "extra.signed": { label: "Signature captured", tone: "ok" },
  "booking.created": { label: "Booking created", tone: "info" },
  "payment.recorded": { label: "Payment recorded", tone: "ok" },
  "debtor.created": { label: "Account created", tone: "info" },
  "credit.updated": { label: "Credit limit changed", tone: "warn" },
  "baseline.updated": { label: "Baseline updated", tone: "warn" },
};

const ENTITY_LABEL: Record<string, string> = {
  generator_log: "Shift log",
  diesel_delivery: "Delivery",
  event_extra: "Extra",
  event_booking: "Booking",
  corporate_debtor: "Debtor account",
  generator: "Generator",
  payment: "Payment",
};

const FILTERS = [
  { key: "all", label: "Everything" },
  { key: "diesel", label: "Diesel" },
  { key: "money", label: "Money" },
  { key: "access", label: "Config" },
] as const;

function groupOf(entry: AuditEntry): string[] {
  if (entry.entity === "generator_log" || entry.entity === "diesel_delivery" || entry.entity === "generator") {
    return entry.action === "baseline.updated" ? ["access", "diesel"] : ["diesel"];
  }
  if (entry.entity === "payment" || entry.entity === "corporate_debtor") return ["money"];
  if (entry.entity === "event_extra" || entry.entity === "event_booking") return ["money"];
  return ["access"];
}

export function Audit() {
  const { user } = useApp();
  const store = useStore();
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["key"]>("all");
  const [query, setQuery] = useState("");
  const entries = store.auditLog(300);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries
      .filter((e) => (filter === "all" ? true : groupOf(e).includes(filter)))
      .filter((e) => {
        if (!q) return true;
        return (
          (e.actor_name ?? "").toLowerCase().includes(q) ||
          e.detail.toLowerCase().includes(q) ||
          e.action.toLowerCase().includes(q) ||
          (ENTITY_LABEL[e.entity] ?? e.entity).toLowerCase().includes(q)
        );
      });
  }, [entries, filter, query]);

  const byDay = useMemo(() => {
    const groups = new Map<string, AuditEntry[]>();
    for (const e of filtered) {
      const day = e.created_at.slice(0, 10);
      const list = groups.get(day) ?? [];
      list.push(e);
      groups.set(day, list);
    }
    return [...groups.entries()];
  }, [filtered]);

  if (!user) return null;

  const actors = new Set(entries.map((e) => e.actor_id));
  const flags = entries.filter((e) => e.action === "anomaly.flagged").length;

  const exportAudit = () => {
    downloadCsv(`audit-trail-${new Date().toISOString().slice(0, 10)}.csv`, [
      ["Timestamp (UTC)", "Actor", "Role", "Action", "Entity", "Record", "Detail"],
      ...filtered.map((e) => [
        e.created_at,
        e.actor_name ?? "Unknown",
        e.actor_role ? roleLabel(e.actor_role) : "",
        e.action,
        ENTITY_LABEL[e.entity] ?? e.entity,
        e.entity_id ?? "",
        e.detail,
      ]),
    ]);
  };

  return (
    <>
      <PageHead
        title="Audit trail"
        lede={
          <>
            Every write in the property lands here automatically — shift readings, deliveries, extras, signatures,
            payments and credit changes. Entries can be read but never edited or removed, even by the owner.
          </>
        }
        actions={
          <button className="btn" onClick={exportAudit}>
            <IconDownload size={15} /> Export CSV
          </button>
        }
      />

      <div className="ledger-band" style={{ gridTemplateColumns: "1fr 1fr 1fr", marginBottom: 20 }}>
        <div className="ledger-cell">
          <div className="stat-label">
            <IconHistory size={14} /> Entries on record
          </div>
          <div className="stat-figure">{entries.length}</div>
          <div className="stat-sub">Newest first · retained indefinitely</div>
        </div>
        <div className="ledger-cell">
          <div className="stat-label">
            <IconLock size={14} /> People who acted
          </div>
          <div className="stat-figure">{actors.size}</div>
          <div className="stat-sub">
            {store.users().length} seats on this property
          </div>
        </div>
        <div className="ledger-cell">
          <div className="stat-label">
            <IconSearch size={14} /> Flags raised
          </div>
          <div className="stat-figure" style={{ color: flags ? "var(--red)" : "inherit" }}>
            {flags}
          </div>
          <div className="stat-sub">Automatic anomaly events from the diesel check</div>
        </div>
      </div>

      <div className="row wrap" style={{ marginBottom: 4, gap: 10 }}>
        <div className="seg" role="group" aria-label="Filter the audit trail">
          {FILTERS.map((f) => (
            <button key={f.key} aria-pressed={filter === f.key} onClick={() => setFilter(f.key)}>
              {f.label}
            </button>
          ))}
        </div>
        <input
          className="input"
          style={{ maxWidth: 300, marginLeft: "auto" }}
          placeholder="Search person, action or record…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search audit trail"
        />
      </div>

      {byDay.length === 0 && (
        <div className="panel" style={{ marginTop: 14 }}>
          <EmptyState
            title="Nothing matches"
            body="Try a different filter, or clear the search. If the trail is genuinely empty, the demo database may have been reset."
          />
        </div>
      )}

      {byDay.map(([day, list]) => (
        <div key={day} style={{ marginTop: 20 }}>
          <SectionRule
            title={formatDate(day)}
            count={list.length}
            aside={<span className="tiny muted">{formatWeekday(day)} · West Africa Time</span>}
          />
          <div className="panel panel-flush">
            <ol className="audit-list">
              {list.map((e) => {
                const meta = ACTION_META[e.action] ?? { label: e.action, tone: "mute" as const };
                return (
                  <li key={e.id} className="audit-row">
                    <div className={`audit-dot tone-${meta.tone}`} aria-hidden="true" />
                    <div className="audit-main">
                      <div className="row wrap" style={{ gap: 8 }}>
                        <span className={`badge badge-${meta.tone === "flag" ? "flag" : meta.tone === "warn" ? "warn" : meta.tone === "ok" ? "ok" : meta.tone === "info" ? "info" : "mute"}`}>
                          {meta.label}
                        </span>
                        <span className="tiny muted">
                          {ENTITY_LABEL[e.entity] ?? e.entity}
                          {e.entity_id ? ` · ${e.entity_id.slice(0, 8)}` : ""}
                        </span>
                      </div>
                      <p className="small" style={{ marginTop: 5 }}>
                        {e.detail}
                      </p>
                      <div className="row wrap" style={{ gap: 7, marginTop: 6 }}>
                        <span className="avatar" style={{ width: 20, height: 20, fontSize: 9 }}>
                          {initials(e.actor_name ?? "??")}
                        </span>
                        <span className="tiny" style={{ fontWeight: 550 }}>
                          {e.actor_name ?? "Unknown"}
                        </span>
                        {e.actor_role && <span className="tiny muted">· {roleLabel(e.actor_role)}</span>}
                      </div>
                    </div>
                    <time className="tiny muted audit-time" dateTime={e.created_at}>
                      {formatTime(e.created_at)}
                    </time>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      ))}

      <div className="notice notice-info" style={{ marginTop: 22 }}>
        <IconLock size={15} />
        <span>
          In production this table is append-only through a database trigger: <code className="mono tiny">UPDATE</code> and{" "}
          <code className="mono tiny">DELETE</code> are rejected, and every row carries the actor&apos;s authenticated
          user id. That is what makes it usable in a dispute or an audit.
        </span>
      </div>
    </>
  );
}
