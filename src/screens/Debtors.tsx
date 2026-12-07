import { useState } from "react";
import { useApp, useStore } from "../app/state";
import { useNavigate } from "../app/router";
import { useSheet, SheetHeader } from "../app/sheet";
import { can } from "../lib/db";
import { daysOverdue, formatDate, money, moneyCompact, formatStamp } from "../lib/format";
import type { CorporateDebtor } from "../lib/types";
import { EmptyState, Field, FormError, PageHead, SectionRule, StatusBadge } from "../components/ui";
import { WhatsAppButton } from "../components/Reminder";
import {
  IconAlert,
  IconBuilding,
  IconCheck,
  IconPlus,
  IconReceipt,
  IconWhatsApp,
} from "../components/icons";

export function Debtors() {
  const { user } = useApp();
  const store = useStore();
  const { open } = useSheet();
  const navigate = useNavigate();

  const property = store.property();
  const debtors = store.debtors();
  const bookings = store.bookings();
  const aging = store.agingBuckets();
  const [query, setQuery] = useState("");

  if (!user) return null;

  const shown = debtors.filter((d) => !query.trim() || d.organization_name.toLowerCase().includes(query.toLowerCase()) || d.contact_person.toLowerCase().includes(query.toLowerCase()));
  const openTotal = debtors.reduce((s, d) => s + (d.open_balance ?? 0), 0);
  const overdueTotal = debtors.reduce((s, d) => s + (d.overdue_balance ?? 0), 0);
  const overLimit = debtors.filter((d) => d.credit_limit_ngn > 0 && (d.open_balance ?? 0) > d.credit_limit_ngn);
  const maxAging = Math.max(1, ...aging.map((a) => a.amount));

  return (
    <>
      <PageHead
        title="Credit control"
        lede={
          <>
            Corporate, NGO and government accounts. Credit limits are a promise, not a guarantee — the aging column
            is what actually gets you paid.
          </>
        }
        actions={
          can(user.role, "debtor.manage") && (
            <button className="btn btn-primary" onClick={() => open(<DebtorForm />, { wide: true })}>
              <IconPlus size={15} /> Add account
            </button>
          )
        }
      />

      <div className="ledger-band" style={{ marginBottom: 20 }}>
        <div className="ledger-cell">
          <div className="stat-label">
            <IconReceipt size={14} /> Outstanding
          </div>
          <div className="stat-figure">{moneyCompact(openTotal)}</div>
          <div className="stat-sub">{debtors.filter((d) => (d.open_balance ?? 0) > 0).length} accounts owing</div>
        </div>
        <div className="ledger-cell">
          <div className="stat-label">
            <IconAlert size={14} /> Past due
          </div>
          <div className="stat-figure negative">{moneyCompact(overdueTotal)}</div>
          <div className="stat-sub">{overLimit.length} accounts over their credit limit</div>
        </div>
        <div className="ledger-cell">
          <div className="stat-label">
            <IconBuilding size={14} /> Aging
          </div>
          <div className="aging" style={{ marginTop: 6 }}>
            {aging.slice(1).map((b) => (
              <div className="aging-row" key={b.label} style={{ gridTemplateColumns: "62px 1fr 66px", gap: 8 }}>
                <span className="lbl tiny">{b.label}</span>
                <div className="track" style={{ height: 6 }}>
                  <div className={`fill ${b.label === "60+" ? "bad" : "warn"}`} style={{ width: `${(b.amount / maxAging) * 100}%` }} />
                </div>
                <span className="amt tiny">{moneyCompact(b.amount)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="row wrap" style={{ marginBottom: 14, gap: 10 }}>
        <input
          className="input"
          style={{ maxWidth: 320 }}
          placeholder="Search organisation or contact…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search accounts"
        />
        <span className="tiny muted right">{shown.length} accounts</span>
      </div>

      <div className="panel panel-flush">
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Organisation</th>
                <th>Contact</th>
                <th className="num">Credit limit</th>
                <th className="num">Outstanding</th>
                <th className="num">Past due</th>
                <th>Oldest item</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {shown.map((d) => {
                const theirs = bookings.filter((b) => b.debtor_id === d.id && b.balance_due_ngn > 0);
                const oldest = [...theirs].sort((a, b) => (a.due_date ?? "").localeCompare(b.due_date ?? ""))[0];
                const breach = d.credit_limit_ngn > 0 && (d.open_balance ?? 0) > d.credit_limit_ngn;
                const utilisation = d.credit_limit_ngn > 0 ? Math.min(140, ((d.open_balance ?? 0) / d.credit_limit_ngn) * 100) : 0;
                return (
                  <tr key={d.id} className={breach ? "row-alert" : ""}>
                    <td>
                      <button className="link" style={{ fontWeight: 600, textDecoration: "none" }} onClick={() => open(<DebtorDetail id={d.id} />, { wide: true })}>
                        {d.organization_name}
                      </button>
                      {breach && (
                        <div className="tiny" style={{ color: "var(--red)" }}>
                          Over credit limit
                        </div>
                      )}
                      {d.credit_limit_ngn > 0 && (
                        <div className="meter" style={{ marginTop: 5, width: 120, height: 4 }}>
                          <span style={{ width: `${utilisation}%`, background: breach ? "var(--red)" : "var(--teal)" }} />
                        </div>
                      )}
                    </td>
                    <td>
                      <div>{d.contact_person}</div>
                      <div className="tiny muted">{d.contact_phone}</div>
                    </td>
                    <td className="num muted">{d.credit_limit_ngn ? moneyCompact(d.credit_limit_ngn) : "—"}</td>
                    <td className="num strong">{money(d.open_balance ?? 0)}</td>
                    <td className="num" style={{ color: (d.overdue_balance ?? 0) > 0 ? "var(--red)" : "inherit" }}>
                      {money(d.overdue_balance ?? 0)}
                    </td>
                    <td className="small">
                      {oldest ? (
                        <>
                          <div>{oldest.event_title}</div>
                          <div className="tiny" style={{ color: daysOverdue(oldest.due_date) > 0 ? "var(--red)" : "var(--ink-3)" }}>
                            {daysOverdue(oldest.due_date) > 0 ? `${daysOverdue(oldest.due_date)} days late` : `due ${formatDate(oldest.due_date)}`}
                          </div>
                        </>
                      ) : (
                        <span className="muted">Current</span>
                      )}
                    </td>
                    <td className="num">
                      {oldest && (
                        <WhatsAppButton
                          booking={oldest}
                          property={property}
                          phone={d.contact_phone}
                          label="Remind"
                        />
                      )}
                    </td>
                  </tr>
                );
              })}
              {shown.length === 0 && (
                <tr>
                  <td colSpan={7}>
                    <EmptyState title="No accounts match" body="Try a different search, or add the client account." />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div style={{ marginTop: 26 }}>
        <SectionRule title="Open invoices" count={`${bookings.filter((b) => b.balance_due_ngn > 0).length}`} aside={<span className="tiny muted">By how late they are</span>} />
        <div className="panel panel-flush">
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Invoice</th>
                  <th>Client</th>
                  <th>Due</th>
                  <th className="num">Balance</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {bookings
                  .filter((b) => b.balance_due_ngn > 0)
                  .sort((a, b) => daysOverdue(b.due_date) - daysOverdue(a.due_date))
                  .map((b) => {
                    const late = daysOverdue(b.due_date);
                    return (
                      <tr key={b.id} className={late > 30 ? "row-alert" : ""}>
                        <td>{b.event_title}</td>
                        <td className="muted">{b.organization_name ?? "Walk-in"}</td>
                        <td>
                          <div>{formatDate(b.due_date)}</div>
                          {late > 0 && <div className="tiny" style={{ color: "var(--red)" }}>{late} days late</div>}
                        </td>
                        <td className="num strong">{money(b.balance_due_ngn)}</td>
                        <td>
                          <StatusBadge status={b.status} />
                        </td>
                        <td className="num">
                          <button className="btn btn-sm btn-wa" onClick={() => navigate(`/events?booking=${b.id}`)}>
                            <IconWhatsApp size={13} /> Open
                          </button>
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </>
  );
}

function DebtorDetail({ id }: { id: string }) {
  const { user } = useApp();
  const store = useStore();
  const { close, open } = useSheet();
  const debtor = store.debtors().find((d) => d.id === id);
  const bookings = store.bookings().filter((b) => b.debtor_id === id);
  const payments = store.payments(undefined, 200).filter((p) => bookings.some((b) => b.id === p.booking_id));
  const property = store.property();

  if (!debtor) {
    return (
      <>
        <SheetHeader title="Account not found" onClose={close} />
        <div className="sheet-body">
          <EmptyState title="Gone" body="This account no longer exists." />
        </div>
      </>
    );
  }

  return (
    <>
      <SheetHeader
        title={debtor.organization_name}
        sub={`${debtor.contact_person} · ${debtor.contact_phone}`}
        onClose={close}
      />
      <div className="sheet-body">
        <div className="notice notice-info" style={{ marginBottom: 16 }}>
          <IconAlert size={15} />
          <span>{debtor.notes ?? "No account notes. Add payment behaviour here so the next person knows what to expect."}</span>
        </div>

        <dl style={{ marginBottom: 18 }}>
          <div className="kv">
            <dt>Credit limit</dt>
            <dd>{money(debtor.credit_limit_ngn)}</dd>
          </div>
          <div className="kv">
            <dt>Outstanding</dt>
            <dd style={{ color: (debtor.open_balance ?? 0) > 0 ? "var(--ink)" : "var(--teal)" }}>{money(debtor.open_balance ?? 0)}</dd>
          </div>
          <div className="kv">
            <dt>Past due</dt>
            <dd style={{ color: (debtor.overdue_balance ?? 0) > 0 ? "var(--red)" : "inherit" }}>{money(debtor.overdue_balance ?? 0)}</dd>
          </div>
          {debtor.contact_email && (
            <div className="kv">
              <dt>Email</dt>
              <dd>{debtor.contact_email}</dd>
            </div>
          )}
        </dl>

        <SectionRule title="Bookings" count={bookings.length} />
        <div className="panel panel-flush" style={{ marginBottom: 20 }}>
          {bookings.map((b) => (
            <div key={b.id} className="row" style={{ padding: "10px 14px", borderBottom: "1px solid var(--rule)" }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 550 }}>{b.event_title}</div>
                <div className="tiny muted">
                  {formatDate(b.event_date)} · {b.hall_name}
                </div>
              </div>
              <div className="right" style={{ textAlign: "right" }}>
                <div className="mono strong">{money(b.balance_due_ngn)}</div>
                <StatusBadge status={b.status} />
              </div>
            </div>
          ))}
          {bookings.length === 0 && <p className="small muted" style={{ padding: 16 }}>No bookings yet.</p>}
        </div>

        <SectionRule title="Payments received" count={payments.length} />
        <div className="panel panel-flush">
          {payments.map((p) => (
            <div key={p.id} className="row" style={{ padding: "9px 14px", borderBottom: "1px solid var(--rule)" }}>
              <div>
                <div className="mono" style={{ fontWeight: 600 }}>{money(p.amount_ngn)}</div>
                <div className="tiny muted">
                  {formatDate(p.received_at)} · {p.method} {p.reference ? `· ${p.reference}` : ""}
                </div>
              </div>
              <span className="tiny muted right">{formatStamp(p.created_at)}</span>
            </div>
          ))}
          {payments.length === 0 && <p className="small muted" style={{ padding: 16 }}>Nothing received yet.</p>}
        </div>

        {user && can(user.role, "debtor.manage") && (
          <div className="row" style={{ marginTop: 18 }}>
            <button className="btn btn-primary btn-sm" onClick={() => open(<DebtorForm existing={debtor} />, { wide: true })}>
              <IconCheck size={13} /> Edit credit limit
            </button>
            {bookings[0] && (
              <WhatsAppButton booking={bookings[0]} property={property} phone={debtor.contact_phone} label="WhatsApp" />
            )}
          </div>
        )}
      </div>
    </>
  );
}

function DebtorForm({ existing }: { existing?: CorporateDebtor }) {
  const { user, toast, refresh } = useApp();
  const store = useStore();
  const { close } = useSheet();
  const [org, setOrg] = useState(existing?.organization_name ?? "");
  const [contact, setContact] = useState(existing?.contact_person ?? "");
  const [phone, setPhone] = useState(existing?.contact_phone ?? "");
  const [email, setEmail] = useState(existing?.contact_email ?? "");
  const [limit, setLimit] = useState(existing ? String(existing.credit_limit_ngn) : "0");
  const [error, setError] = useState<string | null>(null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!user) return;
    try {
      store.saveDebtor(
        { id: existing?.id, organizationName: org, contactPerson: contact, contactPhone: phone, contactEmail: email, creditLimit: limit },
        user,
      );
      refresh();
      toast(existing ? "Account updated." : `${org} added to credit control.`);
      close();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the account.");
    }
  };

  return (
    <form onSubmit={submit} noValidate>
      <SheetHeader
        title={existing ? "Edit account" : "New client account"}
        sub="Credit limits are enforced on the dashboard as a warning, not a block"
        onClose={close}
      />
      <div className="sheet-body">
        <div className="form-grid">
          <Field label="Organisation" full>
            <input className="input" value={org} onChange={(e) => setOrg(e.target.value)} placeholder="e.g. NCDMB Vendors Association" />
          </Field>
          <Field label="Contact person">
            <input className="input" value={contact} onChange={(e) => setContact(e.target.value)} />
          </Field>
          <Field label="Phone" help="Used for the WhatsApp reminder link.">
            <input className="input" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0803 000 0000" />
          </Field>
          <Field label="Email">
            <input className="input" value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <Field label="Credit limit">
            <div className="input-group">
              <span className="prefix">₦</span>
              <input className="input" inputMode="decimal" value={limit} onChange={(e) => setLimit(e.target.value)} />
            </div>
          </Field>
          <FormError message={error} />
        </div>
      </div>
      <div className="sheet-foot">
        <button className="btn btn-primary" type="submit">
          <IconCheck size={15} /> Save account
        </button>
        <button className="btn btn-ghost" type="button" onClick={close}>
          Cancel
        </button>
      </div>
    </form>
  );
}
