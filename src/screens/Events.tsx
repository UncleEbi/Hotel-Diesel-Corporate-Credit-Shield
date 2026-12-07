import { useState } from "react";
import { useApp, useStore } from "../app/state";
import { useSheet, SheetHeader, useConfirm } from "../app/sheet";
import { can } from "../lib/db";
import { daysOverdue, formatDate, formatDayMonth, money, moneyCompact, todayWAT } from "../lib/format";
import type { EventBooking, Role } from "../lib/types";
import { EmptyState, Field, FormError, PageHead, SectionRule, StatusBadge } from "../components/ui";
import { SignaturePad, usePhotoViewer } from "../components/inputs";
import { fileToDataUrl } from "../components/photo";
import { WhatsAppButton } from "../components/Reminder";
import {
  IconAlert,
  IconCalendar,
  IconCheck,
  IconChevronRight,
  IconPen,
  IconPlus,
  IconReceipt,
} from "../components/icons";

const HALLS = ["Grand Ballroom", "Okaka Hall", "Riverside Terrace", "Boardroom"];

export function Events() {
  const { user } = useApp();
  const store = useStore();
  const { open } = useSheet();

  const property = store.property();
  const bookings = store.bookings();

  const [tab, setTab] = useState<"open" | "all" | "settled">("open");
  const [query, setQuery] = useState("");

  if (!user) return null;

  const filtered = bookings
    .filter((b) => (tab === "open" ? b.balance_due_ngn > 0 : tab === "settled" ? b.balance_due_ngn <= 0 : true))
    .filter((b) => {
      if (!query.trim()) return true;
      const q = query.toLowerCase();
      return (
        b.event_title.toLowerCase().includes(q) ||
        b.hall_name.toLowerCase().includes(q) ||
        (b.organization_name ?? "").toLowerCase().includes(q)
      );
    });

  const openTotal = bookings.reduce((s, b) => s + Math.max(0, b.balance_due_ngn), 0);
  const unsigned = store.recentExtras(50).filter((x) => !x.client_signature_url);
  const extrasTotal = bookings.reduce((s, b) => s + b.extras_total_ngn, 0);

  return (
    <>
      <PageHead
        title="Events & extras"
        lede={
          <>
            Last-minute add-ons are the easiest money to lose. Each extra is priced, signed by the client&apos;s
            representative, and rolls straight into the booking balance.
          </>
        }
        actions={
          can(user.role, "event.create") && (
            <button className="btn btn-primary" onClick={() => open(<NewBooking onDone={() => setTab("open")} />, { wide: true })}>
              <IconPlus size={15} /> New booking
            </button>
          )
        }
      />

      <div className="ledger-band" style={{ marginBottom: 20 }}>
        <div className="ledger-cell">
          <div className="stat-label">
            <IconReceipt size={14} /> Extras billed
          </div>
          <div className="stat-figure">{moneyCompact(extrasTotal)}</div>
          <div className="stat-sub">Added after the original booking fee</div>
        </div>
        <div className="ledger-cell">
          <div className="stat-label">
            <IconCalendar size={14} /> Open balances
          </div>
          <div className="stat-figure">{moneyCompact(openTotal)}</div>
          <div className="stat-sub">{bookings.filter((b) => b.balance_due_ngn > 0).length} bookings still owing</div>
        </div>
        <div className="ledger-cell">
          <div className="stat-label">
            <IconAlert size={14} /> Unsigned extras
          </div>
          <div className="stat-figure" style={{ color: unsigned.length ? "var(--red)" : "inherit" }}>
            {unsigned.length}
          </div>
          <div className="stat-sub">{money(unsigned.reduce((s, x) => s + x.line_total_ngn, 0))} with no client proof</div>
        </div>
      </div>

      <div className="row wrap" style={{ marginBottom: 14, gap: 10 }}>
        <div className="seg" role="group" aria-label="Booking filter">
          <button aria-pressed={tab === "open"} onClick={() => setTab("open")}>
            Open ({bookings.filter((b) => b.balance_due_ngn > 0).length})
          </button>
          <button aria-pressed={tab === "all"} onClick={() => setTab("all")}>
            All ({bookings.length})
          </button>
          <button aria-pressed={tab === "settled"} onClick={() => setTab("settled")}>
            Settled
          </button>
        </div>
        <input
          className="input"
          style={{ maxWidth: 280 }}
          placeholder="Search event, hall or client…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search bookings"
        />
      </div>

      <div className="stack">
        {filtered.length === 0 && (
          <div className="panel">
            <EmptyState title="No bookings here" body="Try another filter, or create a booking to start tracking a client's balance." />
          </div>
        )}
        {filtered.map((b) => (
          <BookingCard
            key={b.id}
            booking={b}
            role={user.role}
            onOpen={() => open(<BookingDetail id={b.id} />, { wide: true })}
            property={property}
          />
        ))}
      </div>

      <div style={{ marginTop: 28 }}>
        <SectionRule
          title="Extras needing a signature"
          count={`${unsigned.length}`}
          aside={<span className="tiny muted">Recoverable revenue at risk</span>}
        />
        <div className="panel panel-flush">
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Booking</th>
                  <th className="num">Qty</th>
                  <th className="num">Value</th>
                  <th>Logged by</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {unsigned.map((x) => {
                  const booking = bookings.find((b) => b.id === x.booking_id);
                  return (
                    <tr key={x.id} className="row-alert">
                      <td>{x.item_description}</td>
                      <td>
                        <button className="link" onClick={() => open(<BookingDetail id={x.booking_id} />, { wide: true })}>
                          {booking?.event_title ?? "Booking"}
                        </button>
                      </td>
                      <td className="num">{x.quantity}</td>
                      <td className="num strong">{money(x.line_total_ngn)}</td>
                      <td className="muted">{x.logged_by_name}</td>
                      <td className="num">
                        <button className="btn btn-sm" onClick={() => open(<BookingDetail id={x.booking_id} highlight={x.id} />, { wide: true })}>
                          <IconPen size={13} /> Get signature
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {unsigned.length === 0 && (
                  <tr>
                    <td colSpan={6} className="muted" style={{ padding: 20, textAlign: "center" }}>
                      Every extra on record has a client signature.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </>
  );
}

function BookingCard({
  booking,
  onOpen,
  property,
  role,
}: {
  booking: EventBooking;
  onOpen: () => void;
  property: ReturnType<ReturnType<typeof useStore>["property"]>;
  role: Role;
}) {
  const overdueDays = booking.status === "overdue" ? daysOverdue(booking.due_date) : 0;
  const progress =
    booking.base_fee_ngn + booking.extras_total_ngn > 0
      ? Math.min(100, (booking.amount_paid_ngn / (booking.base_fee_ngn + booking.extras_total_ngn)) * 100)
      : 0;

  return (
    <section className={`panel ${booking.status === "overdue" ? "card-overdue" : ""}`} style={{ overflow: "hidden" }}>
      <div className="panel-body" style={{ paddingBottom: 12 }}>
        <div className="row wrap" style={{ alignItems: "flex-start", gap: 12 }}>
          <div style={{ minWidth: 0, flex: "1 1 260px" }}>
            <div className="row wrap" style={{ gap: 7 }}>
              <StatusBadge status={booking.status} />
              {overdueDays > 0 && <span className="badge badge-flag">{overdueDays} days late</span>}
              {booking.lpo_photo_url && <span className="badge badge-mute">LPO on file</span>}
              {!!booking.extras_count && <span className="badge badge-info">{booking.extras_count} extras</span>}
            </div>
            <h3 style={{ fontFamily: "var(--font-display)", fontSize: 22, fontWeight: 500, marginTop: 7, letterSpacing: "-0.015em" }}>
              {booking.event_title}
            </h3>
            <p className="small muted" style={{ marginTop: 2 }}>
              {formatDate(booking.event_date)} · {booking.hall_name}
              {booking.organization_name ? ` · ${booking.organization_name}` : " · Walk-in client"}
            </p>
          </div>
          <div style={{ textAlign: "right" }}>
            <div className="tiny muted">Balance due</div>
            <div
              className="mono"
              style={{
                fontFamily: "var(--font-display)",
                fontSize: 27,
                letterSpacing: "-0.02em",
                color: booking.balance_due_ngn > 0 ? (booking.status === "overdue" ? "var(--red)" : "var(--ink)") : "var(--teal)",
              }}
            >
              {money(Math.max(0, booking.balance_due_ngn))}
            </div>
            {booking.due_date && <div className="tiny muted">due {formatDayMonth(booking.due_date)}</div>}
          </div>
        </div>

        <div className="meter" style={{ marginTop: 12, height: 6 }}>
          <span style={{ width: `${progress}%`, background: booking.status === "overdue" ? "var(--red)" : "var(--teal)" }} />
        </div>
        <div className="baseline-note">
          <span>
            Paid {money(booking.amount_paid_ngn)} of {money(booking.base_fee_ngn + booking.extras_total_ngn)}
            {booking.extras_total_ngn > 0 ? ` (incl. ${money(booking.extras_total_ngn)} extras)` : ""}
          </span>
          <span>{progress.toFixed(0)}%</span>
        </div>

        <div className="row wrap" style={{ marginTop: 12, gap: 8 }}>
          <button className="btn btn-sm" onClick={onOpen}>
            <IconReceipt size={13} /> Open ledger <IconChevronRight size={12} />
          </button>
          {booking.balance_due_ngn > 0 && <WhatsAppButton booking={booking} property={property} label="Remind on WhatsApp" />}
          {booking.balance_due_ngn > 0 && can(role, "payment.record") && (
            <button className="btn btn-sm btn-ghost" onClick={onOpen}>
              Record payment
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

export function BookingDetail({ id, highlight }: { id: string; highlight?: string }) {
  const { user, toast } = useApp();
  const store = useStore();
  const { close, open } = useSheet();
  const { confirm, node: confirmNode } = useConfirm();
  const viewPhoto = usePhotoViewer();
  const [adding, setAdding] = useState(false);

  const booking = store.booking(id);
  const extras = store.extras(id);
  const payments = store.payments(id);
  if (!booking || !user) {
    return (
      <>
        <SheetHeader title="Booking not found" onClose={close} />
        <div className="sheet-body">
          <EmptyState title="Gone" body="This booking no longer exists." />
        </div>
      </>
    );
  }
  const property = store.property();
  const canAddExtra = can(user.role, "extra.log") && booking.status !== "paid";
  const canPay = can(user.role, "payment.record");

  return (
    <>
      <SheetHeader
        title={booking.event_title}
        sub={`${formatDate(booking.event_date)} · ${booking.hall_name}${booking.organization_name ? ` · ${booking.organization_name}` : ""}`}
        onClose={close}
      />
      <div className="sheet-body">
        <div className="row wrap" style={{ marginBottom: 14, gap: 7 }}>
          <StatusBadge status={booking.status} />
          {booking.due_date && <span className="badge badge-mute">Due {formatDate(booking.due_date)}</span>}
          {booking.contact_phone && <span className="badge badge-mute">{booking.contact_phone}</span>}
          {booking.lpo_photo_url && (
            <button className="badge badge-info" style={{ cursor: "pointer" }} onClick={() => viewPhoto(booking.lpo_photo_url!, "LPO / purchase order")}>
              View LPO
            </button>
          )}
        </div>

        <div className="panel" style={{ background: "var(--surface-2)", marginBottom: 16 }}>
          <div className="panel-body" style={{ padding: 14 }}>
            <dl>
              <div className="kv">
                <dt>Base fee</dt>
                <dd>{money(booking.base_fee_ngn)}</dd>
              </div>
              <div className="kv">
                <dt>Extras ({extras.length})</dt>
                <dd>{money(booking.extras_total_ngn)}</dd>
              </div>
              <div className="kv">
                <dt>Paid</dt>
                <dd style={{ color: "var(--teal)" }}>− {money(booking.amount_paid_ngn)}</dd>
              </div>
              <div className="kv" style={{ borderTop: "1px solid var(--ink)", borderBottom: "none", paddingTop: 10 }}>
                <dt style={{ fontWeight: 600, color: "var(--ink)" }}>Balance due</dt>
                <dd
                  style={{
                    fontFamily: "var(--font-display)",
                    fontSize: 21,
                    color: booking.balance_due_ngn > 0 ? (booking.status === "overdue" ? "var(--red)" : "var(--ink)") : "var(--teal)",
                  }}
                >
                  {money(Math.max(0, booking.balance_due_ngn))}
                </dd>
              </div>
            </dl>
          </div>
        </div>

        {booking.balance_due_ngn > 0 && (
          <div className="row wrap" style={{ marginBottom: 18, gap: 8 }}>
            <WhatsAppButton
              booking={booking}
              property={property}
              label="WhatsApp reminder"
              onSent={() => toast(`Opening WhatsApp with a ₦${booking.balance_due_ngn.toLocaleString()} reminder.`)}
            />
            {canPay && (
              <button className="btn btn-sm" onClick={() => open(<RecordPayment bookingId={id} onDone={() => undefined} />)}>
                <IconCheck size={13} /> Record payment
              </button>
            )}
          </div>
        )}

        <SectionRule
          title="Extras ledger"
          count={extras.length}
          aside={
            canAddExtra && (
              <button className="btn btn-sm btn-primary" onClick={() => setAdding(true)}>
                <IconPlus size={13} /> Add extra
              </button>
            )
          }
        />

        {adding && (
          <div style={{ marginBottom: 16 }}>
            <ExtraForm
              bookingId={id}
              onCancel={() => setAdding(false)}
              onSaved={() => setAdding(false)}
            />
          </div>
        )}

        <div className="panel panel-flush" style={{ marginBottom: 20 }}>
          {extras.map((x) => (
            <div
              key={x.id}
              style={{
                padding: "11px 14px",
                borderBottom: "1px solid var(--rule)",
                background: highlight === x.id ? "var(--amber-soft)" : undefined,
              }}
            >
              <div className="row" style={{ gap: 8 }}>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: 13.5, fontWeight: 550 }}>{x.item_description}</div>
                  <div className="tiny muted">
                    {x.quantity} × {money(x.unit_price_ngn)} · {x.logged_by_name}
                  </div>
                </div>
                <div className="mono strong" style={{ whiteSpace: "nowrap" }}>{money(x.line_total_ngn)}</div>
              </div>
              <div className="row" style={{ marginTop: 6, gap: 8 }}>
                {x.client_signature_url ? (
                  <>
                    <img src={x.client_signature_url} alt={`Signature of ${x.client_rep_name}`} className="sig-preview" style={{ height: 40, width: 120, objectFit: "contain" }} />
                    <span className="tiny" style={{ color: "var(--teal)" }}>
                      Signed by {x.client_rep_name} · {formatDate(x.created_at)}
                    </span>
                  </>
                ) : (
                  <>
                    <span className="badge badge-flag">No signature</span>
                    {can(user.role, "extra.log") && (
                      <button
                        className="link tiny"
                        onClick={() =>
                          confirm({
                            title: "Sign for this extra",
                            body: `A signature from ${x.client_rep_name ?? "the client representative"} will be attached to "${x.item_description}" and cannot be removed by an event supervisor afterwards.`,
                            confirmLabel: "Open signature pad",
                            onConfirm: () => {
                              setAdding(false);
                              open(<SignExisting extraId={x.id} bookingId={id} />);
                            },
                          })
                        }
                      >
                        Capture signature
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          ))}
          {extras.length === 0 && (
            <p className="small muted" style={{ padding: 18 }}>
              No extras on this booking yet. Anything added after the contract belongs here, with a signature.
            </p>
          )}
        </div>

        <SectionRule title="Payments" count={payments.length} />
        <div className="panel panel-flush">
          {payments.map((p) => (
            <div key={p.id} className="row" style={{ padding: "10px 14px", borderBottom: "1px solid var(--rule)" }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 550 }} className="mono">{money(p.amount_ngn)}</div>
                <div className="tiny muted">
                  {formatDate(p.received_at)} · {p.method}
                  {p.reference ? ` · ${p.reference}` : ""}
                </div>
              </div>
              <span className="tiny muted right">{p.recorded_by_name}</span>
            </div>
          ))}
          {payments.length === 0 && <p className="small muted" style={{ padding: 16 }}>No payments recorded.</p>}
        </div>
      </div>
      {confirmNode}
    </>
  );
}

function ExtraForm({ bookingId, onCancel, onSaved }: { bookingId: string; onCancel: () => void; onSaved: () => void }) {
  const { user, toast } = useApp();
  const store = useStore();
  const [description, setDescription] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [unitPrice, setUnitPrice] = useState("");
  const [rep, setRep] = useState("");
  const [signature, setSignature] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const presets = [
    { label: "Extra generator hours", price: "25000", qty: "1" },
    { label: "Damage charge", price: "15000", qty: "1" },
    { label: "Catering add-on", price: "4500", qty: "1" },
    { label: "PA / AV hire", price: "85000", qty: "1" },
  ];

  const total = (Number(quantity) || 0) * (Number(unitPrice) || 0);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!user) return;
    try {
      store.createExtra(
        { bookingId, description, quantity, unitPrice, clientRep: rep, signatureUrl: signature },
        user,
      );
      toast(`Extra logged — ${money(total)} now due on this booking.`);
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the extra.");
    }
  };

  return (
    <form className="panel" onSubmit={submit} noValidate>
      <div className="panel-head">
        <h2>Add an extra</h2>
        <span className="hint">Signed at the hall</span>
      </div>
      <div className="panel-body">
        <div className="form-grid">
          <Field label="Item" full help="Describe it the way the client would say it.">
            <input
              className="input"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. Extra generator hours (evening)"
            />
          </Field>
          <div className="field full">
            <label>Quick presets</label>
            <div className="row wrap" style={{ gap: 6 }}>
              {presets.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    setDescription(p.label);
                    setUnitPrice(p.price);
                    setQuantity(p.qty);
                  }}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
          <Field label="Quantity">
            <input className="input" inputMode="numeric" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
          </Field>
          <Field label="Unit price" help={total > 0 ? `Line total ${money(total)}` : undefined}>
            <div className="input-group">
              <span className="prefix">₦</span>
              <input className="input" inputMode="decimal" value={unitPrice} onChange={(e) => setUnitPrice(e.target.value)} />
            </div>
          </Field>
          <Field
            label="Client representative"
            full
            help="The person signing on behalf of the client. Their name appears on the invoice."
          >
            <input className="input" value={rep} onChange={(e) => setRep(e.target.value)} placeholder="Full name" />
          </Field>
          <div className="field full">
            <label>
              Client signature <span style={{ color: "var(--red)" }}>*</span>
            </label>
            <SignaturePad value={signature} onChange={setSignature} />
          </div>
          <FormError message={error} />
        </div>
        <div className="row wrap" style={{ marginTop: 14 }}>
          <button className="btn btn-primary" type="submit" disabled={!signature}>
            <IconCheck size={15} /> Save extra — {money(total)}
          </button>
          <button className="btn btn-ghost" type="button" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </div>
    </form>
  );
}

function SignExisting({ extraId, bookingId }: { extraId: string; bookingId: string }) {
  const { user, toast, refresh } = useApp();
  const store = useStore();
  const { close } = useSheet();
  const [rep, setRep] = useState("");
  const [signature, setSignature] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!user) return;
    if (!rep.trim() || !signature) {
      setError("Enter the representative's name and capture a signature.");
      return;
    }
    try {
      store.attachSignature(extraId, rep, signature, user);
      refresh();
      toast("Signature attached to the extra.");
      close();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not attach the signature.");
    }
  };

  return (
    <form onSubmit={save} className="stack" style={{ gap: 12 }}>
      <SheetHeader title="Client sign-off" sub={`Booking ${bookingId.slice(0, 8)}`} onClose={close} />
      <div className="panel-body stack">
        <Field label="Representative name">
          <input className="input" value={rep} onChange={(e) => setRep(e.target.value)} placeholder="Full name" />
        </Field>
        <SignaturePad value={signature} onChange={setSignature} />
        <FormError message={error} />
        <button className="btn btn-primary" type="submit" disabled={!signature}>
          <IconPen size={14} /> Attach signature
        </button>
      </div>
    </form>
  );
}

function RecordPayment({ bookingId, onDone }: { bookingId: string; onDone: () => void }) {
  const { user, toast, refresh } = useApp();
  const store = useStore();
  const { close } = useSheet();
  const booking = store.booking(bookingId);
  const [amount, setAmount] = useState(booking ? String(Math.round(Math.max(0, booking.balance_due_ngn))) : "");
  const [method, setMethod] = useState("transfer");
  const [reference, setReference] = useState("");
  const [error, setError] = useState<string | null>(null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!user) return;
    try {
      store.recordPayment(bookingId, amount, method, reference, user);
      refresh();
      toast(`${money(Number(amount))} recorded.`);
      onDone();
      close();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not record the payment.");
    }
  };

  return (
    <form onSubmit={submit} noValidate>
      <SheetHeader title="Record a payment" sub={booking?.event_title} onClose={close} />
      <div className="sheet-body">
        <div className="form-grid">
          <Field label="Amount received" full>
            <div className="input-group">
              <span className="prefix">₦</span>
              <input className="input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
            </div>
          </Field>
          <Field label="Method">
            <select className="select" value={method} onChange={(e) => setMethod(e.target.value)}>
              <option value="transfer">Bank transfer</option>
              <option value="cash">Cash</option>
              <option value="cheque">Cheque</option>
              <option value="pos">POS</option>
            </select>
          </Field>
          <Field label="Reference">
            <input className="input" value={reference} onChange={(e) => setReference(e.target.value)} placeholder="e.g. ZEN-5120" />
          </Field>
          <FormError message={error} />
        </div>
      </div>
      <div className="sheet-foot">
        <button className="btn btn-primary" type="submit">
          <IconCheck size={15} /> Save payment
        </button>
        <button className="btn btn-ghost" type="button" onClick={close}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function NewBooking({ onDone }: { onDone: () => void }) {
  const { user, toast, refresh } = useApp();
  const store = useStore();
  const { close } = useSheet();
  const debtors = store.debtors();

  const [title, setTitle] = useState("");
  const [hall, setHall] = useState(HALLS[0]);
  const [eventDate, setEventDate] = useState(todayWAT());
  const [debtorId, setDebtorId] = useState("");
  const [baseFee, setBaseFee] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [lpo, setLpo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!user) return;
    try {
      store.createBooking(
        { title, hall, eventDate, debtorId: debtorId || null, baseFee, dueDate, lpoUrl: lpo },
        user,
      );
      refresh();
      toast(`"${title}" created in ${hall}.`);
      onDone();
      close();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create the booking.");
    }
  };

  return (
    <form onSubmit={submit} noValidate>
      <SheetHeader title="New booking" sub="Base fee only — extras are added and signed as they happen" onClose={close} />
      <div className="sheet-body">
        <div className="form-grid">
          <Field label="Event title" full>
            <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. NCDMB Vendor Retreat" />
          </Field>
          <Field label="Hall">
            <select className="select" value={hall} onChange={(e) => setHall(e.target.value)}>
              {HALLS.map((h) => (
                <option key={h}>{h}</option>
              ))}
            </select>
          </Field>
          <Field label="Event date">
            <input className="input" type="date" value={eventDate} onChange={(e) => setEventDate(e.target.value)} />
          </Field>
          <Field label="Client account" full help="Leave blank for a walk-in client paying in person.">
            <select className="select" value={debtorId} onChange={(e) => setDebtorId(e.target.value)}>
              <option value="">Walk-in client</option>
              {debtors.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.organization_name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Base fee">
            <div className="input-group">
              <span className="prefix">₦</span>
              <input className="input" inputMode="decimal" value={baseFee} onChange={(e) => setBaseFee(e.target.value)} />
            </div>
          </Field>
          <Field label="Payment due date">
            <input className="input" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </Field>
          <div className="field full">
            <label>LPO / purchase order photo</label>
            <div className="row" style={{ alignItems: "center", gap: 10 }}>
              <label className="drop" style={{ flex: 1, padding: 10 }}>
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    setLpo(await fileToDataUrl(file));
                  }}
                />
                <span className="small">{lpo ? "LPO attached — replace" : "Attach the client's LPO (optional)"}</span>
              </label>
              {lpo && <img src={lpo} alt="LPO" className="thumb-btn" style={{ height: 46, width: 62, objectFit: "cover" }} />}
            </div>
          </div>
          <FormError message={error} />
        </div>
      </div>
      <div className="sheet-foot">
        <button className="btn btn-primary" type="submit">
          <IconCalendar size={15} /> Create booking
        </button>
        <button className="btn btn-ghost" type="button" onClick={close}>
          Cancel
        </button>
      </div>
    </form>
  );
}
