import { useEffect, useState, type ReactNode } from "react";
import { useApp } from "../app/state";
import { useRoute, useNavigate } from "../app/router";
import { can, roleLabel, roleScope, type Capability } from "../lib/db";
import { formatDate, initials, todayWAT } from "../lib/format";
import {
  IconAlert,
  IconBolt,
  IconBuilding,
  IconCalendar,
  IconFuel,
  IconGauge,
  IconHistory,
  IconLogout,
  IconReceipt,
  IconShield,
  IconUsers,
  LogoMark,
} from "../components/icons";
import { WatClock } from "../components/ui";
import { ConfirmDialog } from "../app/sheet";

interface NavItem {
  to: string;
  label: string;
  icon: ReactNode;
  capability?: Capability;
  badge?: number;
  mobile?: boolean;
}

export function Shell({ children }: { children: ReactNode }) {
  const { store, user, signOut, resetDemo, toast } = useApp();
  const route = useRoute();
  const navigate = useNavigate();
  const [confirmReset, setConfirmReset] = useState(false);
  const [navOpen, setNavOpen] = useState(false);

  useEffect(() => {
    setNavOpen(false);
  }, [route.path]);

  if (!store || !user) return null;

  const property = store.property();
  // Only unreviewed flags are actionable; closed ones are history.
  const flagged = store
    .logs()
    .filter((l) => l.anomaly_flag && (!l.review_outcome || l.review_outcome === "open")).length;
  const overdue = store.bookings().filter((b) => b.status === "overdue").length;

  const items: NavItem[] = [
    { to: "/", label: "Command view", icon: <IconGauge size={17} />, mobile: true },
    { to: "/diesel", label: "Shift log", icon: <IconBolt size={17} />, capability: "generator.log", mobile: true },
    { to: "/deliveries", label: "Deliveries", icon: <IconFuel size={17} />, capability: "delivery.log" },
    { to: "/events", label: "Events & extras", icon: <IconCalendar size={17} />, capability: "event.create", badge: overdue, mobile: true },
    { to: "/debtors", label: "Debtors", icon: <IconBuilding size={17} />, capability: "debtor.view", mobile: true },
    { to: "/alerts", label: "Leakage alerts", icon: <IconAlert size={17} />, badge: flagged },
    { to: "/reports", label: "Reports", icon: <IconReceipt size={17} />, capability: "finance.export" },
    { to: "/audit", label: "Audit trail", icon: <IconHistory size={17} />, capability: "audit.view" },
    { to: "/team", label: "Team & access", icon: <IconUsers size={17} /> },
  ];

  const visible = items.filter((i) => !i.capability || can(user.role, i.capability));
  const mobileItems = visible.filter((i) => i.mobile).slice(0, 5);
  const current = visible.find((i) => (i.to === "/" ? route.path === "/" : route.path.startsWith(i.to)));

  return (
    <div className="app">
      <aside className="rail" aria-label="Main navigation">
        <div className="rail-brand">
          <LogoMark size={32} />
          <div className="brand-text">
            <span className="brand-name">Leakage Shield</span>
            <span className="brand-sub">Revenue protection</span>
          </div>
        </div>

        <nav className="rail-nav">
          <div className="rail-section">Overview</div>
          {visible
            .filter((i) => ["/", "/alerts", "/reports"].includes(i.to))
            .map((i) => (
              <a key={i.to} href={`#${i.to}`} className={`nav-link ${current?.to === i.to ? "active" : ""}`}>
                {i.icon}
                {i.label}
                {!!i.badge && i.badge > 0 && <span className="nav-count">{i.badge}</span>}
              </a>
            ))}
          <div className="rail-section">Diesel control</div>
          {visible
            .filter((i) => ["/diesel", "/deliveries"].includes(i.to))
            .map((i) => (
              <a key={i.to} href={`#${i.to}`} className={`nav-link ${current?.to === i.to ? "active" : ""}`}>
                {i.icon}
                {i.label}
              </a>
            ))}
          <div className="rail-section">Credit control</div>
          {visible
            .filter((i) => ["/events", "/debtors"].includes(i.to))
            .map((i) => (
              <a key={i.to} href={`#${i.to}`} className={`nav-link ${current?.to === i.to ? "active" : ""}`}>
                {i.icon}
                {i.label}
                {!!i.badge && i.badge > 0 && <span className="nav-count">{i.badge}</span>}
              </a>
            ))}
          <div className="rail-section">Governance</div>
          {visible
            .filter((i) => ["/audit", "/team"].includes(i.to))
            .map((i) => (
              <a key={i.to} href={`#${i.to}`} className={`nav-link ${current?.to === i.to ? "active" : ""}`}>
                {i.icon}
                {i.label}
              </a>
            ))}
        </nav>

        <div className="rail-foot">
          <div className="property-chip">
            <div className="pc-label">Property</div>
            <div className="pc-name">{property.name}</div>
            <div className="pc-city">
              {property.city}, Nigeria · {formatDate(todayWAT())}
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 9, marginTop: 12 }}>
            <div className="avatar">{initials(user.full_name)}</div>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontSize: 12.5, color: "#eef3ea", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                {user.full_name}
              </div>
              <div style={{ fontSize: 11, color: "#8fa699" }}>{roleLabel(user.role)}</div>
            </div>
            <button
              className="icon-btn"
              onClick={signOut}
              aria-label="Switch user"
              title="Switch user"
              style={{ color: "#9fb3a7" }}
            >
              <IconLogout size={16} />
            </button>
          </div>
          <button
            className="link"
            style={{ color: "#7f968a", fontSize: 11, marginTop: 10, textDecoration: "none" }}
            onClick={() => setConfirmReset(true)}
          >
            Reset demo data
          </button>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <div className="crumbs">
            <span className="desktop-only">Leakage Shield</span>
            <span className="desktop-only" style={{ color: "var(--rule-strong)" }}>
              /
            </span>
            <b>{current?.label ?? "Command view"}</b>
          </div>
          <div className="topbar-right">
            <WatClock />
            <button className="btn btn-sm desktop-only" onClick={() => navigate("/team")}>
              <span className="avatar sm">{initials(user.full_name)}</span>
              {roleLabel(user.role)}
            </button>
            <button
              className="icon-btn mobile-only"
              aria-label="Menu"
              onClick={() => setNavOpen((v) => !v)}
              style={{ marginLeft: 2 }}
            >
              <IconShield size={18} />
            </button>
          </div>
        </header>

        {navOpen && (
          <div className="panel" style={{ margin: "12px 16px 0", padding: 8 }}>
            {visible.map((i) => (
              <a key={i.to} href={`#${i.to}`} className="nav-link" style={{ color: "var(--ink)" }}>
                {i.icon}
                {i.label}
              </a>
            ))}
            <button className="btn btn-sm btn-block" style={{ marginTop: 8 }} onClick={signOut}>
              Switch user
            </button>
          </div>
        )}

        <main className="content">{children}</main>
      </div>

      <nav className="bottom-nav" aria-label="Quick navigation">
        {mobileItems.map((i) => (
          <a key={i.to} href={`#${i.to}`} className={current?.to === i.to ? "active" : ""}>
            {i.icon}
            <span>{i.label.split(" ")[0]}</span>
            {!!i.badge && i.badge > 0 && <span className="nav-count">{i.badge}</span>}
          </a>
        ))}
      </nav>

      {confirmReset && (
        <ConfirmDialog
          title="Reset the demo?"
          body="This wipes every shift log, delivery, booking and payment you have added and restores the seeded Yenagoa property. Use it before a demo."
          confirmLabel="Reset demo data"
          danger
          onCancel={() => setConfirmReset(false)}
          onConfirm={async () => {
            setConfirmReset(false);
            await resetDemo();
            toast("Demo data restored.");
            navigate("/");
          }}
        />
      )}
    </div>
  );
}

export function RoleNote({ role }: { role: string }) {
  return <span className="tiny muted">{roleScope(role as never)}</span>;
}
