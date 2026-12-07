import { useState } from "react";
import { useApp, useStore } from "../app/state";
import { can } from "../lib/db";
import { formatDate, formatStamp, liters, money, moneyCompact, todayWAT } from "../lib/format";
import { EmptyState, Field, FormError, PageHead, SectionRule } from "../components/ui";
import { PhotoField } from "../components/photo";
import { usePhotoViewer } from "../components/inputs";
import { IconAlert, IconCamera, IconCheck, IconFuel, IconTruck } from "../components/icons";

const SUPPLIERS = [
  "NNPC Retail — Yenagoa Depot",
  "Aiteo Energy Services",
  "Bayelsa Petro Link",
  "Rainoil Yenagoa",
  "TotalEnergies Port Harcourt",
];

export function Deliveries() {
  const { user, toast, refresh } = useApp();
  const store = useStore();
  const viewPhoto = usePhotoViewer();

  const property = store.property();
  const gens = store.generators();
  const deliveries = store.deliveries(120);

  const [generatorId, setGeneratorId] = useState<string>(gens[0]?.id ?? "");
  const [litersValue, setLitersValue] = useState("");
  const [price, setPrice] = useState(String(Math.round(property.diesel_price_ngn)));
  const [supplier, setSupplier] = useState("");
  const [time, setTime] = useState("11:00");
  const [waybill, setWaybill] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [filter, setFilter] = useState<string>("all");

  if (!user) return null;
  const allowed = can(user.role, "delivery.log");

  const totalLiters = Number(litersValue) || 0;
  const totalPrice = Number(price) || 0;
  const totalCost = totalLiters * totalPrice;
  const priceDrift =
    totalPrice > 0 ? ((totalPrice - property.diesel_price_ngn) / property.diesel_price_ngn) * 100 : 0;

  const shown = filter === "all" ? deliveries : deliveries.filter((d) => d.generator_id === filter);
  const monthLiters = deliveries.reduce((s, d) => s + d.liters_supplied, 0);
  const monthSpend = deliveries.reduce((s, d) => s + d.total_cost_ngn, 0);
  const avgPrice = monthLiters > 0 ? monthSpend / monthLiters : 0;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      setSaving(true);
      const record = store.logDelivery(
        {
          generatorId: generatorId || null,
          liters: litersValue,
          costPerLiter: price,
          supplier,
          waybillUrl: waybill ?? "",
          deliveredAt: `${todayWAT()}T${time}`,
        },
        user,
      );
      refresh();
      toast(`${liters(record.liters_supplied, 0)} from ${record.supplier_name} recorded — ${money(record.total_cost_ngn)}.`);
      setLitersValue("");
      setSupplier("");
      setWaybill(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the delivery.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHead
        title="Diesel deliveries"
        lede={
          <>
            Every litre purchased needs a supplier, a price and a waybill photo. Deliveries also feed the tank
            ledger — a refill between shifts is never counted as a leak.
          </>
        }
        actions={
          <div className="seg" role="group" aria-label="Filter by generator">
            <button aria-pressed={filter === "all"} onClick={() => setFilter("all")}>
              All
            </button>
            {gens.map((g) => (
              <button key={g.id} aria-pressed={filter === g.id} onClick={() => setFilter(g.id)}>
                {g.kva_rating} kVA
              </button>
            ))}
          </div>
        }
      />

      <div className="ledger-band" style={{ gridTemplateColumns: "1fr 1fr 1fr", marginBottom: 20 }}>
        <div className="ledger-cell">
          <div className="stat-label">
            <IconFuel size={14} /> Litres on register
          </div>
          <div className="stat-figure">{liters(monthLiters, 0)}</div>
          <div className="stat-sub">{deliveries.length} deliveries recorded</div>
        </div>
        <div className="ledger-cell">
          <div className="stat-label">
            <IconTruck size={14} /> Spend
          </div>
          <div className="stat-figure">{moneyCompact(monthSpend)}</div>
          <div className="stat-sub">₦{avgPrice.toFixed(0)}/L average paid</div>
        </div>
        <div className="ledger-cell">
          <div className="stat-label">
            <IconAlert size={14} /> Latest price
          </div>
          <div className="stat-figure">{deliveries[0] ? `₦${deliveries[0].cost_per_liter_ngn.toLocaleString()}` : "—"}</div>
          <div className="stat-sub">
            {deliveries[0] ? `${deliveries[0].supplier_name} · ${formatDate(deliveries[0].delivered_at)}` : "No deliveries yet"}
          </div>
        </div>
      </div>

      <div className="dash-grid">
        <form className="panel" onSubmit={submit} noValidate>
          <div className="panel-head">
            <h2>Log a delivery</h2>
            <span className="hint">Waybill photo required</span>
          </div>
          <div className="panel-body">
            {!allowed ? (
              <div className="notice notice-warn">
                <IconAlert size={15} />
                <span>Your role cannot log deliveries. The generator operator, accountant or owner can.</span>
              </div>
            ) : (
              <div className="form-grid">
                <Field label="Supplier" full>
                  <input
                    className="input"
                    list="supplier-list"
                    value={supplier}
                    onChange={(e) => setSupplier(e.target.value)}
                    placeholder="Who delivered the AGO?"
                    autoComplete="off"
                  />
                  <datalist id="supplier-list">
                    {SUPPLIERS.map((s) => (
                      <option key={s} value={s} />
                    ))}
                  </datalist>
                </Field>

                <Field label="Litres supplied">
                  <div className="input-group">
                    <input
                      className="input"
                      inputMode="decimal"
                      value={litersValue}
                      onChange={(e) => setLitersValue(e.target.value)}
                      placeholder="0"
                    />
                    <span className="input-suffix">L</span>
                  </div>
                </Field>
                <Field
                  label="Cost per litre"
                  help={
                    totalPrice > 0
                      ? priceDrift > 3
                        ? `${priceDrift.toFixed(1)}% above the property reference price`
                        : `Reference ₦${property.diesel_price_ngn.toLocaleString()}/L`
                      : undefined
                  }
                >
                  <div className="input-group">
                    <span className="prefix">₦</span>
                    <input
                      className="input"
                      inputMode="decimal"
                      value={price}
                      onChange={(e) => setPrice(e.target.value)}
                    />
                  </div>
                </Field>

                <Field label="Allocated to">
                  <select className="select" value={generatorId} onChange={(e) => setGeneratorId(e.target.value)}>
                    <option value="">Main tank / shared</option>
                    {gens.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Delivered at" help="West Africa Time">
                  <input className="input" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
                </Field>

                <PhotoField
                  label="Waybill photo"
                  help="The signed delivery note. Required — it is the proof of quantity."
                  value={waybill}
                  onChange={setWaybill}
                  required
                />

                <FormError message={error} />
              </div>
            )}

            {allowed && (
              <div className="row wrap" style={{ marginTop: 16, alignItems: "center" }}>
                <div style={{ marginRight: "auto" }}>
                  <span className="tiny muted">Total cost</span>
                  <div className="mono" style={{ fontFamily: "var(--font-display)", fontSize: 22 }}>
                    {money(totalCost)}
                  </div>
                </div>
                <button className="btn btn-primary" type="submit" disabled={saving}>
                  <IconCheck size={15} /> {saving ? "Saving…" : "Save delivery"}
                </button>
              </div>
            )}
          </div>
        </form>

        <div className="stack">
          <div className="notice notice-info">
            <IconCamera size={15} />
            <span>
              Photograph the waybill while the truck is still on site. If litres on paper do not match litres
              pumped, that gap is where diesel theft hides.
            </span>
          </div>

          <section className="panel">
            <div className="panel-head">
              <h2>Recent waybills</h2>
              <span className="hint">{shown.length}</span>
            </div>
            <div className="panel-flush">
              {shown.slice(0, 6).map((d) => (
                <div key={d.id} style={{ display: "flex", gap: 10, padding: "10px 18px", borderBottom: "1px solid var(--rule)" }}>
                  {d.waybill_photo_url ? (
                    <button
                      className="thumb-btn"
                      onClick={() => viewPhoto(d.waybill_photo_url, `${d.supplier_name} — ${liters(d.liters_supplied, 0)}`)}
                      aria-label={`Open waybill from ${d.supplier_name}`}
                    >
                      <img src={d.waybill_photo_url} alt="Waybill" />
                    </button>
                  ) : (
                    <div className="thumb-btn" style={{ display: "grid", placeItems: "center", color: "var(--ink-3)" }}>
                      <IconCamera size={14} />
                    </div>
                  )}
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontSize: 13, fontWeight: 550, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                      {d.supplier_name}
                    </div>
                    <div className="tiny muted">
                      {formatDate(d.delivered_at)} · {d.generator_name ?? "Shared tank"}
                    </div>
                  </div>
                  <div style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                    <div className="mono" style={{ fontSize: 13, fontWeight: 600 }}>{liters(d.liters_supplied, 0)}</div>
                    <div className="tiny muted">{moneyCompact(d.total_cost_ngn)}</div>
                  </div>
                </div>
              ))}
              {shown.length === 0 && <EmptyState title="No deliveries match" body="Change the filter or log a new delivery." />}
            </div>
          </section>
        </div>
      </div>

      <div style={{ marginTop: 26 }}>
        <SectionRule title="Delivery register" count={`${shown.length} entries`} aside={<span className="tiny muted">Newest first</span>} />
        <div className="panel panel-flush">
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Delivered</th>
                  <th>Supplier</th>
                  <th>Generator</th>
                  <th className="num">Litres</th>
                  <th className="num">₦/L</th>
                  <th className="num">Total</th>
                  <th>Logged by</th>
                  <th>Waybill</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((d) => (
                  <tr key={d.id}>
                    <td>
                      <div style={{ fontWeight: 550 }}>{formatDate(d.delivered_at)}</div>
                      <div className="tiny muted">{formatStamp(d.created_at)}</div>
                    </td>
                    <td>{d.supplier_name}</td>
                    <td className="muted">{d.generator_name ?? "Main tank"}</td>
                    <td className="num">{liters(d.liters_supplied, 0)}</td>
                    <td className="num">₦{d.cost_per_liter_ngn.toLocaleString()}</td>
                    <td className="num strong">{money(d.total_cost_ngn)}</td>
                    <td className="muted">{d.logged_by_name}</td>
                    <td>
                      {d.waybill_photo_url ? (
                        <button className="link" onClick={() => viewPhoto(d.waybill_photo_url, d.supplier_name)}>
                          View
                        </button>
                      ) : (
                        <span className="tiny" style={{ color: "var(--red)" }}>Missing</span>
                      )}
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
