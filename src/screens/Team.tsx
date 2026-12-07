import { useMemo, useState } from "react";
import { useApp, useStore } from "../app/state";
import { useConfirm } from "../app/sheet";
import { can, roleLabel, roleScope, type Capability } from "../lib/db";
import { formatDate, initials } from "../lib/format";
import type { Role } from "../lib/types";
import { EmptyState, PageHead, SectionRule, StatusBadge } from "../components/ui";
import {
  IconAlert,
  IconCheck,
  IconLock,
  IconShield,
  IconUsers,
} from "../components/icons";

const ROLES: Role[] = ["owner_gm", "accountant", "event_mgr", "gen_operator"];

const MATRIX: { cap: Capability; label: string; note: string }[] = [
  { cap: "generator.log", label: "Submit shift readings", note: "Append-only. No edit or delete" },
  { cap: "delivery.log", label: "Log diesel deliveries", note: "Waybill photo attached" },
  { cap: "generator.manage", label: "Change burn-rate baseline", note: "Audited; affects anomaly flags" },
  { cap: "event.create", label: "Create bookings", note: "Base fee and hall" },
  { cap: "extra.log", label: "Add extras & take signatures", note: "Rolls into the booking balance" },
  { cap: "extra.correct", label: "Correct a logged extra", note: "Owner only — original stays in audit" },
  { cap: "payment.record", label: "Record payments", note: "Derives paid / partial / overdue" },
  { cap: "debtor.view", label: "See debtor balances", note: "Event supervisors do not" },
  { cap: "debtor.manage", label: "Set credit limits", note: "Warning only, never a hard block" },
  { cap: "finance.export", label: "Export CSV reports", note: "Diesel ledger, receivables, audit" },
  { cap: "audit.view", label: "Read the audit trail", note: "Read-only for every role that has it" },
];

export function Team() {
  const { user, signIn, resetDemo, toast } = useApp();
  const store = useStore();
  const { confirm, node } = useConfirm();
  const [showMatrix, setShowMatrix] = useState(true);

  const team = store.users();
  const property = store.property();
  const audit = store.auditLog(400);

  const perPerson = useMemo(() => {
    const counts = new Map<string, number>();
    for (const e of audit) counts.set(e.actor_id, (counts.get(e.actor_id) ?? 0) + 1);
    return counts;
  }, [audit]);

  if (!user) return null;

  return (
    <>
      <PageHead
        title="Team & access"
        lede={
          <>
            {property.name} runs on four seats. Permissions are enforced in one place — the database — so hiding a
            button is never the only thing stopping an action.
          </>
        }
        actions={
          <div className="seg" role="group" aria-label="Toggle permission matrix">
            <button aria-pressed={showMatrix} onClick={() => setShowMatrix(true)}>
              Permissions
            </button>
            <button aria-pressed={!showMatrix} onClick={() => setShowMatrix(false)}>
              Seats
            </button>
          </div>
        }
      />

      <div className="ledger-band" style={{ gridTemplateColumns: "1fr 1fr 1fr", marginBottom: 20 }}>
        <div className="ledger-cell">
          <div className="stat-label">
            <IconUsers size={14} /> Seats in use
          </div>
          <div className="stat-figure">
            {team.length}
            <span className="tiny muted" style={{ fontSize: 13, marginLeft: 4 }}>/ 4</span>
          </div>
          <div className="stat-sub">One seat per job function on this property</div>
        </div>
        <div className="ledger-cell">
          <div className="stat-label">
            <IconShield size={14} /> Signing in as
          </div>
          <div className="stat-figure" style={{ fontSize: 22, fontFamily: "var(--font-ui)", fontWeight: 600 }}>
            {roleLabel(user.role)}
          </div>
          <div className="stat-sub">{roleScope(user.role)}</div>
        </div>
        <div className="ledger-cell">
          <div className="stat-label">
            <IconLock size={14} /> Subscription
          </div>
          <div className="stat-figure" style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 20 }}>
            <StatusBadge status={property.subscription_status} />
          </div>
          <div className="stat-sub">
            {property.city} · joined {formatDate(property.created_at)}
          </div>
        </div>
      </div>

      {!showMatrix ? (
        <>
          <SectionRule title="Seats" count={team.length} aside={<span className="tiny muted">Tap a seat to preview that role</span>} />
          <div className="seat-grid">
            {team.map((member) => {
              const isYou = member.id === user.id;
              return (
                <div key={member.id} className={`seat-card ${isYou ? "is-you" : ""}`}>
                  <div className="row" style={{ gap: 10 }}>
                    <span className="avatar lg">{initials(member.full_name)}</span>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: 14 }}>{member.full_name}</div>
                      <div className="tiny muted">{roleLabel(member.role)}</div>
                    </div>
                    {isYou && <span className="badge badge-ok right">You</span>}
                  </div>
                  <p className="small muted" style={{ marginTop: 10, lineHeight: 1.5 }}>
                    {roleScope(member.role)}
                  </p>
                  <div className="row" style={{ marginTop: 12, gap: 8 }}>
                    <span className="tiny muted">{member.phone}</span>
                    <span className="tiny muted right">{perPerson.get(member.id) ?? 0} actions</span>
                  </div>
                  <button
                    className={`btn btn-sm ${isYou ? "btn-ghost" : ""}`}
                    style={{ marginTop: 10, width: "100%" }}
                    disabled={isYou}
                    onClick={() => {
                      signIn(member.id);
                      toast(`Now previewing as ${member.full_name} — ${roleLabel(member.role)}.`, "ok");
                    }}
                  >
                    {isYou ? "Signed in" : "Preview as this role"}
                  </button>
                </div>
              );
            })}
            {team.length === 0 && (
              <div className="panel" style={{ gridColumn: "1 / -1" }}>
                <EmptyState title="No seats" body="Seed the property to create the four demo users." />
              </div>
            )}
          </div>

          <div style={{ marginTop: 24 }} className="lock-note">
            <IconLock size={16} style={{ flex: "none", marginTop: 1 }} />
            <span>
              Seats are read-only in the pilot. Inviting a real person, changing a role or revoking access happens in
              the Supabase dashboard for now: each seat maps to one <code className="mono">user_profiles</code> row
              with a role check constraint. Self-service invitations are the first thing to add after the pilot.
            </span>
          </div>

          <SectionRule title="Danger zone" />
          <div className="panel">
            <div className="panel-body row wrap" style={{ gap: 12 }}>
              <div style={{ minWidth: 0, flex: "1 1 280px" }}>
                <div style={{ fontWeight: 600, fontSize: 13.5 }}>Restore the seeded demo</div>
                <p className="small muted" style={{ marginTop: 3 }}>
                  Clears every record you have added in this browser and re-seeds the Yenagoa property: 4 flagged
                  shifts, 193 L variance and the full debtor aging. Your audit trail is replaced too.
                </p>
              </div>
              <button
                className="btn btn-danger"
                onClick={() =>
                  confirm({
                    title: "Restore demo data?",
                    body: "All shift logs, deliveries, bookings, extras, payments and audit entries added in this browser will be deleted and replaced with the seed. This cannot be undone.",
                    confirmLabel: "Delete my changes",
                    danger: true,
                    onConfirm: () => void resetDemo(),
                  })
                }
              >
                Reset demo data
              </button>
            </div>
          </div>
        </>
      ) : (
        <>
          <SectionRule
            title="Who can do what"
            count={`${MATRIX.length} capabilities`}
            aside={<span className="tiny muted">Enforced in SQL, mirrored in the UI</span>}
          />

          <div className="table-wrap panel panel-flush">
            <table className="data perm-table">
              <thead>
                <tr>
                  <th>Capability</th>
                  {ROLES.map((r) => (
                    <th key={r} className="mark" style={{ textAlign: "center" }}>
                      {roleLabel(r)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {MATRIX.map((row) => (
                  <tr key={row.cap}>
                    <td>
                      <div style={{ fontWeight: 550 }}>{row.label}</div>
                      <div className="tiny muted">{row.note}</div>
                    </td>
                    {ROLES.map((r) => (
                      <td key={r} className="mark">
                        {can(r, row.cap) ? (
                          <span className="perm-yes" aria-label="allowed">
                            <IconCheck size={15} />
                          </span>
                        ) : (
                          <span className="perm-no" aria-label="not allowed">
                            —
                          </span>
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="grid-2" style={{ marginTop: 22 }}>
            {ROLES.map((r) => (
              <section className="panel panel-body" key={r}>
                <div className="row" style={{ gap: 8 }}>
                  <IconShield size={15} style={{ color: "var(--green-700)" }} />
                  <h3 style={{ fontSize: 14, fontWeight: 600 }}>{roleLabel(r)}</h3>
                </div>
                <p className="small muted" style={{ marginTop: 5, lineHeight: 1.5 }}>
                  {roleScope(r)}
                </p>
                <div className="tiny muted" style={{ marginTop: 8 }}>
                  {[
                    can(r, "generator.log") ? "shift log" : null,
                    can(r, "payment.record") ? "payments" : null,
                    can(r, "extra.log") ? "extras" : null,
                    can(r, "debtor.manage") ? "credit control" : null,
                    can(r, "finance.export") ? "exports" : null,
                    can(r, "audit.view") ? "audit" : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </div>
              </section>
            ))}
          </div>

          <div className="notice notice-info" style={{ marginTop: 22 }}>
            <IconAlert size={15} />
            <span>
              The matrix above is generated from the same capability list the app checks before every write. In
              production, Row Level Security repeats those checks in Postgres, so a crafted API request fails even if
              the button were visible.
            </span>
          </div>
        </>
      )}
      {node}
    </>
  );
}
