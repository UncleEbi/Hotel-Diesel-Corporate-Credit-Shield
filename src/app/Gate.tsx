import { useState } from "react";
import { useApp } from "../app/state";
import { can, roleLabel, roleScope } from "../lib/db";
import { initials, moneyCompact } from "../lib/format";
import { IconCheck, IconLock, LogoMark } from "../components/icons";
import { DemoMap } from "../components/DemoMap";

export function Gate() {
  const { store, signIn, loading, loadError } = useApp();
  const [selected, setSelected] = useState<string | null>(null);

  if (loading) {
    return (
      <div className="gate" style={{ gridTemplateColumns: "1fr" }}>
        <div className="gate-panel" style={{ textAlign: "center" }}>
          <LogoMark size={40} />
          <p className="lede" style={{ marginTop: 16 }}>
            Opening the property ledger…
          </p>
        </div>
      </div>
    );
  }

  if (loadError || !store) {
    return (
      <div className="gate" style={{ gridTemplateColumns: "1fr" }}>
        <div className="gate-panel">
          <div className="notice notice-flag">
            <strong>The local ledger could not start.</strong> {loadError}
          </div>
          <p className="lede" style={{ marginTop: 14 }}>
            Reload the page. If it keeps failing, clear this site&apos;s browser storage and try again.
          </p>
        </div>
      </div>
    );
  }

  const property = store.property();
  const users = store.users();
  const totals = store.totals();
  const overdueTotal = store
    .bookings()
    .filter((b) => b.status === "overdue")
    .reduce((sum, b) => sum + Math.max(0, b.balance_due_ngn), 0);
  const chosen = users.find((u) => u.id === selected) ?? users[0];

  return (
    <div className="gate">
      <div className="gate-brand">
        <div className="gate-logo">
          <LogoMark size={38} />
          <div className="brand-text">
            <span className="brand-name" style={{ fontSize: 23 }}>
              Leakage Shield
            </span>
            <span className="brand-sub" style={{ color: "#94a99c" }}>
              Diesel &amp; credit control
            </span>
          </div>
        </div>

        <div className="gate-copy">
          <h1>
            Two leaks. <em>One ledger.</em>
          </h1>
          <p>
            Hotel and event-centre profit disappears quietly — through the generator tank and through unbilled extras
            owed by corporate clients. Leakage Shield puts both on the same page, before month-end.
          </p>
          <div className="gate-stats">
            <div>
              <b>{totals.leak.flagged}</b>
              <span>SHIFTS FLAGGED</span>
            </div>
            <div>
              <b>{Math.round(totals.leak.leak_liters)} L</b>
              <span>FUEL VARIANCE</span>
            </div>
            <div>
              <b>{moneyCompact(overdueTotal)}</b>
              <span>OVERDUE DEBT</span>
            </div>
          </div>
        </div>

        <div className="gate-foot">
          {property.name} · {property.city} · West Africa Time (UTC+1)
        </div>
      </div>

      <div className="gate-panel">
        <div className="gate-form-wrap">
          <div className="row" style={{ marginBottom: 4 }}>
            <span className="badge badge-info">Pilot · Yenagoa</span>
            <span className="tiny muted right">{property.name}</span>
          </div>
          <h2>Who is on duty?</h2>
          <p className="lede">
            Pick a seat to preview the property. Each role sees only the controls its job allows, exactly as the
            permission rules enforce them.
          </p>

          <div className="seat-list" role="radiogroup" aria-label="Choose a demo user">
            {users.map((u) => (
              <button
                key={u.id}
                type="button"
                role="radio"
                aria-checked={chosen?.id === u.id}
                className="seat"
                onClick={() => setSelected(u.id)}
              >
                <div className="avatar lg">{initials(u.full_name)}</div>
                <div className="seat-text">
                  <div className="seat-name">{u.full_name}</div>
                  <div className="seat-role">
                    {roleLabel(u.role)} · {u.phone}
                  </div>
                  <div className="seat-scope">{roleScope(u.role)}</div>
                </div>
                <span className="checkmark">
                  <IconCheck size={18} />
                </span>
              </button>
            ))}
          </div>

          <button
            className="btn btn-primary btn-block"
            style={{ marginTop: 16, minHeight: 44 }}
            onClick={() => chosen && signIn(chosen.id)}
          >
            Continue as {chosen ? chosen.full_name.split(" ")[0] : ""}
          </button>

          <div className="gate-demo-note">
            <IconLock size={12} style={{ verticalAlign: "-1px", marginRight: 4 }} />
            Demo workspace. Data lives in this browser only — nothing is sent to a server. Sign-in is simulated; in
            production it is Supabase Auth with row-level security by property.
          </div>

          <DemoMap />
        </div>
      </div>
    </div>
  );
}

export function canEnter(role: string, cap: Parameters<typeof can>[1]): boolean {
  return can(role as never, cap);
}
