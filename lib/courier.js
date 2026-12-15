// lib/courier.js
// Pure pricing logic. No DB imports, so it runs on both server and client.

const norm = (s) => String(s || "").trim().toLowerCase();
const round3 = (n) => Math.round((Number(n) || 0) * 1000) / 1000;
const money = (n) => Math.round((Number(n) || 0) * 100) / 100;
const isNum = (v) => v !== null && v !== undefined && v !== "" && Number.isFinite(Number(v));

// A courier counts as active unless it is explicitly switched off.
const isActive = (c) => c && c.isActive !== false;

// Per-kg couriers never bill below this, so a cart with missing product
// weights can't produce a Rs 0 courier charge.
const DEFAULT_MIN_BILLABLE_KG = 1;

/** Rate for a state: exact state match, else defaultRate, else null (not served). */
export function findStateRate(courier, state) {
  const hit = (courier.stateRates || []).find((r) => norm(r.state) === norm(state));
  if (hit && isNum(hit.rate)) return Number(hit.rate);
  if (isNum(courier.defaultRate)) return Number(courier.defaultRate);
  return null;
}

/** Price one courier for a state + total cart weight (kg). */
export function quoteCourier(courier, { state, weightKg } = {}) {
  const w = Math.max(0, round3(weightKg));
  const base = {
    courierId: String(courier._id),
    name: courier.name,
    deliveryTime: courier.deliveryTime || "",
    pricingType: courier.pricingType,
    weightKg: w,
  };

  const rate = findStateRate(courier, state);
  if (rate === null) return { ...base, available: false, reason: "Not available for this state" };

  const max = Number(courier.maxWeightKg) || 0;
  if (max > 0 && w > max) {
    return { ...base, available: false, reason: `Order weight exceeds this courier's ${max} kg limit` };
  }

  if (courier.pricingType === "per_block") {
    const block = Number(courier.blockWeightKg) > 0 ? Number(courier.blockWeightKg) : 6;
    const blocks = Math.max(1, Math.ceil(w / block));
    return {
      ...base,
      available: true,
      rate,
      blockWeightKg: block,
      blocks,
      billableWeightKg: round3(blocks * block),
      charge: money(rate * blocks),
      rateLabel: `₹${rate} per ${block} kg`,
    };
  }

  // per_kg (default): every started kg is charged in full (2.2 kg -> 3 kg).
  const minBillable = Number(courier.minBillableKg) > 0
    ? Number(courier.minBillableKg)
    : DEFAULT_MIN_BILLABLE_KG;
  const billable = Math.ceil(Math.max(w, minBillable));
  return {
    ...base,
    available: true,
    rate,
    billableWeightKg: billable,
    charge: money(rate * billable),
    rateLabel: `₹${rate} / kg`,
  };
}

/** Quote every ACTIVE courier. Available ones first, cheapest first. */
export function quoteAll(couriers, ctx) {
  return (couriers || [])
    .filter(isActive)
    .map((c) => ({ quote: quoteCourier(c, ctx), sort: Number(c.sortOrder) || 0 }))
    .sort(
      (a, b) =>
        Number(b.quote.available) - Number(a.quote.available) ||
        (a.quote.charge ?? 0) - (b.quote.charge ?? 0) ||
        a.sort - b.sort ||
        String(a.quote.name).localeCompare(String(b.quote.name))
    )
    .map((x) => x.quote);
}

/** For invoices / labels / admin: one consistent summary for any order, old or new. */
export function orderCourierSummary(order) {
  const info = order?.shippingInfo;
  return {
    name: info?.name || order?.tracking?.courier || "",
    charge: Number(info?.charge ?? order?.shippingFee ?? 0),
    weightKg: Number(info?.weightKg) || 0,
    deliveryTime: info?.deliveryTime || "",
    chosenAtCheckout: !!info?.name,
  };
}