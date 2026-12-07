import { useState } from "react";
import { useApp, useStore } from "../app/state";
import { SheetHeader, useSheet } from "../app/sheet";
import { can } from "../lib/db";
import { formatStamp, formatWeekday, liters, money } from "../lib/format";
import type { GeneratorLog, ReviewOutcome } from "../lib/types";
import { Field, FormError } from "./ui";
import { IconCheck, IconFuel, IconShield, IconTrend } from "./icons";

const OUTCOMES: {
  key: ReviewOutcome;
  label: string;
  blurb: string;
  icon: typeof IconCheck;
}[] = [
  {
    key: "recovered",
    label: "Recovered",
    blurb: "Fuel or money came back. This is the only outcome that counts as a save.",
    icon: IconCheck,
  },
  {
    key: "confirmed",
    label: "Confirmed loss",
    blurb: "Real loss, nothing back yet. Stays on the books as a write-off.",
    icon: IconShield,
  },
  {
    key: "explained",
    label: "Explained",
    blurb: "The reading is genuine — heavy load, a fault, or a documented event.",
    icon: IconTrend,
  },
];

/**
 * Closes out one flagged shift. The shift log itself is never touched: this
 * writes a new review row, so the reading stays exactly as the operator
 * submitted it and the judgement sits beside it.
 */
export function ReviewSheet({ log, onDone }: { log: GeneratorLog; onDone?: () => void }) {
  const { user, toast, refresh } = useApp();
  const store = useStore();
  const { close } = useSheet();
  const [outcome, setOutcome] = useState<ReviewOutcome>("confirmed");
  const [note, setNote] = useState("");
  const [recovered, setRecovered] = useState(String(log.leaked_liters ? Math.round(log.leaked_liters) : ""));
  const [error, setError] = useState<string | null>(null);

  const price = store.property().diesel_price_ngn;
  const leakValue = (log.leaked_liters ?? 0) * price;
  const recoveredValue = Number(recovered || 0) * price;
  const allowed = !!user && can(user.role, "anomaly.review");

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    try {
      store.reviewAnomaly({ logId: log.id, outcome, note, recoveredLiters: recovered }, user);
      refresh();
      toast(
        outcome === "recovered"
          ? `Recovered ${liters(recoveredValue / price)} — ${money(recoveredValue)} back in the ledger.`
          : "Review recorded. The flag is closed.",
        "ok",
      );
      close();
      onDone?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save that review.");
    }
  };

  return (
    <>
      <SheetHeader
        title="Close this flag"
        sub={`${formatWeekday(log.shift_date)} · ${formatStamp(log.start_time)} · ${log.generator_name}`}
        onClose={close}
      />
      <form className="sheet-body" onSubmit={submit} noValidate>
        <div className="review-summary">
          <div>
            <span className="tiny muted">Estimated leakage</span>
            <div className="review-figure">{money(leakValue)}</div>
            <span className="tiny muted">{liters(log.leaked_liters)} at ₦{price.toLocaleString()}/L</span>
          </div>
          <div style={{ textAlign: "right" }}>
            <span className="tiny muted">
              <IconFuel size={12} /> What the engine saw
            </span>
            <p className="small" style={{ marginTop: 4, maxWidth: 320, color: "var(--ink-2)" }}>
              {log.anomaly_reason}
            </p>
          </div>
        </div>

        {!allowed ? (
          <div className="notice" style={{ marginTop: 14 }}>
            Your role can read this flag but not close it. Ask the owner, GM or accountant to record the judgement.
          </div>
        ) : (
          <>
            <div className="field full" style={{ marginTop: 4 }}>
              <label>What happened?</label>
              <div className="review-options" role="radiogroup" aria-label="Review outcome">
                {OUTCOMES.map((o) => {
                  const Icon = o.icon;
                  const active = outcome === o.key;
                  return (
                    <button
                      key={o.key}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      className={`review-option ${active ? "is-active" : ""}`}
                      onClick={() => {
                        setOutcome(o.key);
                        // Litres only mean something when fuel actually came back;
                        // carrying a prefilled figure into another outcome would
                        // fail validation for no reason.
                        setRecovered(o.key === "recovered" ? String(Math.round(log.leaked_liters ?? 0)) : "");
                        setError(null);
                      }}
                    >
                      <span className="review-option-icon">
                        <Icon size={14} />
                      </span>
                      <span>
                        <b>{o.label}</b>
                        <span className="tiny muted" style={{ display: "block", marginTop: 2 }}>
                          {o.blurb}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {outcome === "recovered" && (
              <Field
                label="Litres recovered"
                full
                help={
                  recoveredValue > 0
                    ? `${money(recoveredValue)} returned to the ledger. You cannot recover more than was lost.`
                    : "Fuel returned to the tank, or its cash equivalent."
                }
              >
                <div className="input-group">
                  <span className="prefix">L</span>
                  <input
                    className="input"
                    inputMode="decimal"
                    value={recovered}
                    onChange={(e) => setRecovered(e.target.value)}
                    placeholder="0"
                  />
                </div>
              </Field>
            )}

            <Field
              label="What did you find?"
              full
              help="This note is permanent and appears in the audit log. Write it as evidence, not as opinion."
            >
              <textarea
                className="input"
                rows={3}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={
                  outcome === "recovered"
                    ? "e.g. Night porter drew 28 L for a private car; fuel replaced and a written warning issued."
                    : outcome === "confirmed"
                      ? "e.g. No explanation from the operator. Loss accepted and deducted from the shift allowance."
                      : "e.g. AVR was hunting; workshop confirmed a faulty regulator. Reading is genuine."
                }
              />
            </Field>

            <FormError message={error} />

            <div className="row wrap" style={{ marginTop: 4, gap: 8 }}>
              <button className="btn btn-primary" type="submit">
                <IconCheck size={15} /> Save review
              </button>
              <button className="btn btn-ghost" type="button" onClick={close}>
                Cancel
              </button>
              <span className="tiny muted right">Closing a flag never edits the operator&apos;s reading.</span>
            </div>
          </>
        )}
      </form>
    </>
  );
}
