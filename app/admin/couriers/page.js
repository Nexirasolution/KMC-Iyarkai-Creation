"use client";

import { useEffect, useState, useCallback } from "react";
import Modal from "@/components/Modal";
import { INDIAN_STATES } from "@/lib/indianStates";

const EMPTY = {
  name: "", isActive: true, pricingType: "per_block", blockWeightKg: "6", maxWeightKg: "0",
  minBillableKg: "0", defaultRate: "", stateRates: [], deliveryTime: "", trackingUrlTemplate: "", sortOrder: "0",
};

const input =
  "w-full rounded-xl border border-gold/30 bg-white px-4 py-2.5 text-base outline-none focus:border-forest sm:text-sm";

function toForm(c) {
  return {
    ...EMPTY, ...c,
    blockWeightKg: String(c.blockWeightKg ?? 6),
    maxWeightKg: String(c.maxWeightKg ?? 0),
    minBillableKg: String(c.minBillableKg ?? 0),
    defaultRate: c.defaultRate == null ? "" : String(c.defaultRate),
    sortOrder: String(c.sortOrder ?? 0),
    stateRates: (c.stateRates || []).map((r) => ({ state: r.state, rate: String(r.rate) })),
  };
}

export default function CouriersPage() {
  const [couriers, setCouriers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(null); // form object, or null
  const [editId, setEditId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetch("/api/couriers");
    const data = await res.json();
    setCouriers(data.couriers || []);
    if (!res.ok) setMsg({ type: "error", text: data.error || "Failed to load couriers" });
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  function flash(text, type = "success") {
    setMsg({ text, type });
    setTimeout(() => setMsg(null), 3000);
  }

  function openNew() { setEditId(null); setEditing({ ...EMPTY }); }
  function openEdit(c) { setEditId(c._id); setEditing(toForm(c)); }
  const set = (k, v) => setEditing((f) => ({ ...f, [k]: v }));

  function addRate() {
    const used = new Set(editing.stateRates.map((r) => r.state));
    const next = INDIAN_STATES.find((s) => !used.has(s)) || INDIAN_STATES[0];
    set("stateRates", [...editing.stateRates, { state: next, rate: editing.defaultRate || "" }]);
  }
  const setRate = (i, k, v) =>
    set("stateRates", editing.stateRates.map((r, idx) => (idx === i ? { ...r, [k]: v } : r)));
  const removeRate = (i) => set("stateRates", editing.stateRates.filter((_, idx) => idx !== i));

  async function save() {
    setSaving(true);
    const res = await fetch(editId ? `/api/couriers/${editId}` : "/api/couriers", {
      method: editId ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(editing),
    });
    const data = await res.json();
    setSaving(false);
    if (!res.ok) return flash(data.error || "Failed to save", "error");
    flash(editId ? "Courier updated" : "Courier added");
    setEditing(null);
    load();
  }

  async function toggle(c) {
    const res = await fetch(`/api/couriers/${c._id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: !c.isActive }),
    });
    if (res.ok) { flash(c.isActive ? `${c.name} disabled` : `${c.name} enabled`); load(); }
    else flash("Failed to update", "error");
  }

  async function remove(c) {
    if (!window.confirm(`Delete ${c.name} permanently? Past orders keep their courier details. (Disable it instead if you may need it again.)`)) return;
    const res = await fetch(`/api/couriers/${c._id}?hard=true`, { method: "DELETE" });
    if (res.ok) { flash(`${c.name} deleted`); load(); } else flash("Failed to delete", "error");
  }

  async function seed() {
    const res = await fetch("/api/couriers/seed", { method: "POST" });
    const data = await res.json();
    if (res.ok) { flash("Shadowfax and ST Courier added"); load(); }
    else flash(data.error || "Failed", "error");
  }

  return (
    <div className="overflow-x-hidden">
      {msg && (
        <div className={`fixed inset-x-0 top-4 z-[70] mx-auto w-fit max-w-[90%] rounded-full px-5 py-3 text-sm font-medium text-ivory shadow-lg ${msg.type === "error" ? "bg-terracotta" : "bg-forest"}`}>
          {msg.text}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-forest">Courier Partners</h1>
          <p className="mt-1 text-sm text-muted">Rates, weight limits and delivery times shown to customers at checkout.</p>
        </div>
        <button onClick={openNew} className="rounded-full bg-forest px-6 py-2.5 text-sm font-semibold text-ivory shadow-card">
          + Add Courier
        </button>
      </div>

      {loading ? (
        <p className="mt-8 text-sm text-muted">Loading...</p>
      ) : couriers.length === 0 ? (
        <div className="mt-8 rounded-xl2 border border-gold/20 bg-champagne/40 p-6 text-sm text-ink/80">
          <p>No couriers yet. Until you add an active courier, checkout uses the old shipping fee settings.</p>
          <button onClick={seed} className="mt-3 rounded-full border border-forest px-5 py-2 text-xs font-semibold text-forest">
            Add Shadowfax &amp; ST Courier with current rates
          </button>
        </div>
      ) : (
        <div className="mt-6 grid gap-4 lg:grid-cols-2">
          {couriers.map((c) => (
            <div key={c._id} className={`rounded-2xl border bg-white p-5 shadow-card ${c.isActive ? "border-gold/15" : "border-gold/10 opacity-70"}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-display text-lg font-bold text-forest">{c.name}</p>
                  <p className="text-xs text-muted">
                    {c.pricingType === "per_block" ? `Per ${c.blockWeightKg} kg block` : "Per kg"}
                    {c.maxWeightKg > 0 ? ` · max ${c.maxWeightKg} kg` : ""}
                    {c.deliveryTime ? ` · ${c.deliveryTime}` : ""}
                  </p>
                </div>
                <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium ${c.isActive ? "bg-forest/10 text-forest" : "bg-muted/10 text-muted"}`}>
                  {c.isActive ? "Active" : "Disabled"}
                </span>
              </div>

              <div className="mt-3 flex flex-wrap gap-1.5 text-xs">
                {c.stateRates.map((r) => (
                  <span key={r.state} className="rounded-full bg-champagne px-2.5 py-1 text-ink/80">{r.state}: ₹{r.rate}</span>
                ))}
                {c.defaultRate != null ? (
                  <span className="rounded-full bg-champagne px-2.5 py-1 text-ink/80">Other states: ₹{c.defaultRate}</span>
                ) : (
                  <span className="rounded-full bg-terracotta/10 px-2.5 py-1 text-terracotta">Other states: not served</span>
                )}
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                <button onClick={() => openEdit(c)} className="rounded-full border border-forest/40 px-4 py-1.5 text-xs font-semibold text-forest">Edit</button>
                <button onClick={() => toggle(c)} className="rounded-full border border-gold/30 px-4 py-1.5 text-xs font-semibold text-ink/70">
                  {c.isActive ? "Disable" : "Enable"}
                </button>
                <button onClick={() => remove(c)} className="rounded-full border border-terracotta/40 px-4 py-1.5 text-xs font-semibold text-terracotta">Delete</button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal open={!!editing} onClose={() => setEditing(null)} title={editId ? "Edit Courier" : "Add Courier"} wide>
        {editing && (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="text-xs font-medium text-ink/70">Courier name</span>
                <input className={`mt-1 ${input}`} value={editing.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Delhivery" />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-ink/70">Delivery time (shown to customer)</span>
                <input className={`mt-1 ${input}`} value={editing.deliveryTime} onChange={(e) => set("deliveryTime", e.target.value)} placeholder="e.g. 2–3 Days" />
              </label>

              <label className="block">
                <span className="text-xs font-medium text-ink/70">How is the charge calculated?</span>
                <select className={`mt-1 ${input}`} value={editing.pricingType} onChange={(e) => set("pricingType", e.target.value)}>
                  <option value="per_block">Per weight block (rate × CEILING(weight ÷ block))</option>
                  <option value="per_kg">Per kg (rate × weight)</option>
                </select>
              </label>
              {editing.pricingType === "per_block" ? (
                <label className="block">
                  <span className="text-xs font-medium text-ink/70">Block weight (kg)</span>
                  <input type="number" inputMode="decimal" min="0" className={`mt-1 ${input}`} value={editing.blockWeightKg} onChange={(e) => set("blockWeightKg", e.target.value)} />
                </label>
              ) : (
                <label className="block">
                  <span className="text-xs font-medium text-ink/70">Minimum billable weight (kg, 0 = exact)</span>
                  <input type="number" inputMode="decimal" min="0" className={`mt-1 ${input}`} value={editing.minBillableKg} onChange={(e) => set("minBillableKg", e.target.value)} />
                </label>
              )}

              <label className="block">
                <span className="text-xs font-medium text-ink/70">Maximum order weight (kg, 0 = no limit)</span>
                <input type="number" inputMode="decimal" min="0" className={`mt-1 ${input}`} value={editing.maxWeightKg} onChange={(e) => set("maxWeightKg", e.target.value)} />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-ink/70">Display order</span>
                <input type="number" className={`mt-1 ${input}`} value={editing.sortOrder} onChange={(e) => set("sortOrder", e.target.value)} />
              </label>

              <label className="block sm:col-span-2">
                <span className="text-xs font-medium text-ink/70">Tracking URL (use {"{trackingNumber}"})</span>
                <input className={`mt-1 ${input}`} value={editing.trackingUrlTemplate} onChange={(e) => set("trackingUrlTemplate", e.target.value)} placeholder="https://courier.com/track/{trackingNumber}" />
              </label>
            </div>

            <div className="leaf-divider" />

            <label className="block">
              <span className="text-xs font-semibold uppercase text-muted">
                Rate for all other states (₹{editing.pricingType === "per_block" ? " per block" : " per kg"})
              </span>
              <input type="number" inputMode="decimal" min="0" className={`mt-1 ${input} sm:max-w-xs`} value={editing.defaultRate} onChange={(e) => set("defaultRate", e.target.value)} placeholder="Leave blank = not delivered elsewhere" />
            </label>

            <div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase text-muted">State-specific rates</span>
                <button type="button" onClick={addRate} className="rounded-full border border-forest px-4 py-1.5 text-xs font-semibold text-forest">+ Add state</button>
              </div>
              <div className="mt-2 space-y-2">
                {editing.stateRates.map((r, i) => (
                  <div key={i} className="flex flex-wrap items-center gap-2">
                    <select className={`${input} min-w-[160px] flex-1`} value={r.state} onChange={(e) => setRate(i, "state", e.target.value)}>
                      {INDIAN_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                    <span className="text-sm text-muted">₹</span>
                    <input type="number" inputMode="decimal" min="0" className={`${input} w-28`} value={r.rate} onChange={(e) => setRate(i, "rate", e.target.value)} />
                    <button type="button" onClick={() => removeRate(i)} className="text-xs font-semibold text-terracotta hover:underline">Remove</button>
                  </div>
                ))}
              </div>
            </div>

            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="h-4 w-4" checked={editing.isActive} onChange={(e) => set("isActive", e.target.checked)} />
              Active (visible at checkout)
            </label>

            <div className="flex flex-col gap-2 sm:flex-row">
              <button onClick={save} disabled={saving} className="rounded-full bg-forest px-6 py-2.5 text-sm font-semibold text-ivory disabled:opacity-60">
                {saving ? "Saving..." : "Save courier"}
              </button>
              <button onClick={() => setEditing(null)} className="rounded-full border border-gold/30 px-6 py-2.5 text-sm font-semibold text-ink/70">Cancel</button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}