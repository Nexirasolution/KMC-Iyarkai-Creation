// lib/shipping.js
// Single source of truth for shipping fees. Used by the checkout page, the
// courier quote route and create-order, so they can never disagree.
// Pure functions only: safe to import on the client.

// Default limit: a cart weighing MORE than this pays double.
export const HEAVY_CART_KG = 6;
export const HEAVY_CART_MULTIPLIER = 2;

// { value, unit: "g" | "kg" } -> kilograms. Missing / 0 weight -> 0.
export function weightToKg(weight) {
  const value = Number(weight?.value);
  if (!Number.isFinite(value) || value <= 0) return 0;
  return weight?.unit === "kg" ? value : value / 1000;
}

// lines: [{ weight: { value, unit } | null, quantity }]
export function cartWeightKg(lines) {
  const total = (lines || []).reduce(
    (sum, l) => sum + weightToKg(l.weight) * (Number(l.quantity) || 0),
    0
  );
  return Math.round(total * 1000) / 1000; // avoid float noise (e.g. 5.999999)
}

// Doubles a charge when weightKg is above the assigned limit.
// If no valid limit is assigned, HEAVY_CART_KG is used.
export function applyHeavyCharge(baseCharge, weightKg, assignedKg) {
  const limitKg = Number(assignedKg) > 0 ? Number(assignedKg) : HEAVY_CART_KG;
  const isHeavy = weightKg > limitKg;
  return {
    charge: isHeavy ? baseCharge * HEAVY_CART_MULTIPLIER : baseCharge,
    baseCharge,
    limitKg,
    isHeavy,
  };
}

// Fallback fee (no active couriers).
// Returns { fee, baseFee, weightKg, limitKg, isHeavy, isFree }
export function calculateShippingFee({ subtotal, weightKg, settings, state }) {
  const wanted = String(state || "").trim().toLowerCase();
  const match = (settings?.stateShippingRates || []).find(
    (r) => String(r?.state || "").trim().toLowerCase() === wanted
  );
  const baseFee = match ? Number(match.fee) : Number(settings?.shippingFee ?? 49);
  const freeAbove = Number(settings?.freeShipping ?? 999);
  const { charge, limitKg, isHeavy } = applyHeavyCharge(baseFee, weightKg, settings?.heavyCartKg);
  const isFree = subtotal >= freeAbove;

  return { fee: isFree ? 0 : charge, baseFee, weightKg, limitKg, isHeavy, isFree };
}