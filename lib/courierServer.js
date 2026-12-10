import { connectDB } from "@/lib/mongodb";
import Courier from "@/models/Courier";
import { quoteCourier } from "@/lib/courier";

export class ShippingError extends Error {}

/**
 * Server-side authority for the courier charge.
 * mode "legacy"  -> no active couriers exist, caller uses the old shipping logic.
 * mode "courier" -> { quote } for the courier the customer picked.
 */
export async function resolveCourierQuote({ courierId, state, weightKg }) {
  await connectDB();
  const couriers = await Courier.find({ isActive: true }).lean();
  if (couriers.length === 0) return { mode: "legacy" };

  if (!courierId) throw new ShippingError("Please select a courier partner.");
  const courier = couriers.find((c) => String(c._id) === String(courierId));
  if (!courier) {
    throw new ShippingError("The selected courier is no longer available. Please choose another.");
  }
  const quote = quoteCourier(courier, { state, weightKg });
  if (!quote.available) throw new ShippingError(`${courier.name}: ${quote.reason}.`);
  return { mode: "courier", quote };
}

/** Frozen copy saved on the PendingOrder/Order so later rate edits never change it. */
export function buildCourierSnapshot(q) {
  return {
    courierId: q.courierId,
    name: q.name,
    pricingType: q.pricingType,
    rate: q.rate,
    blockWeightKg: q.blockWeightKg || 0,
    blocks: q.blocks || 0,
    weightKg: q.weightKg,
    billableWeightKg: q.billableWeightKg,
    charge: q.charge,
    deliveryTime: q.deliveryTime,
  };
}

/** Tracking link from the Courier collection. */
export async function getTrackingUrl(courierName, trackingNumber) {
  await connectDB();
  const c = await Courier.findOne({ name: courierName })
    .collation({ locale: "en", strength: 2 })
    .lean();
  if (!c?.trackingUrlTemplate) return "";
  return c.trackingUrlTemplate.replace(
    /\{trackingNumber\}/g,
    encodeURIComponent(trackingNumber)
  );
}

/** Validates + normalises admin form input. Returns { data } or { error }. */
export function sanitizeCourier(b) {
  const name = String(b.name || "").trim();
  if (!name) return { error: "Courier name is required." };

  const pricingType = b.pricingType === "per_block" ? "per_block" : "per_kg";
  const num = (v) => (v === "" || v === null || v === undefined ? null : Number(v));
  const ok = (n) => n !== null && Number.isFinite(n) && n >= 0;

  const blockWeightKg = num(b.blockWeightKg) ?? 6;
  if (pricingType === "per_block" && !(blockWeightKg > 0)) {
    return { error: "Block weight must be greater than 0." };
  }

  const seen = new Set();
  const stateRates = [];
  for (const r of Array.isArray(b.stateRates) ? b.stateRates : []) {
    const state = String(r.state || "").trim();
    const rate = num(r.rate);
    if (!state || !ok(rate)) continue;
    if (seen.has(state.toLowerCase())) return { error: `State "${state}" is listed twice.` };
    seen.add(state.toLowerCase());
    stateRates.push({ state, rate });
  }

  const defaultRate = num(b.defaultRate);
  if (defaultRate !== null && !ok(defaultRate)) return { error: "Other-states rate is invalid." };
  if (defaultRate === null && stateRates.length === 0) {
    return { error: "Add at least one state rate or an 'other states' rate." };
  }

  // Tracking URL is optional, but if given it must have the placeholder,
  // otherwise every order would get the same link with no tracking ID in it.
  const trackingUrlTemplate = String(b.trackingUrlTemplate || "").trim();
  if (trackingUrlTemplate && !trackingUrlTemplate.includes("{trackingNumber}")) {
    return {
      error:
        "Tracking URL must contain {trackingNumber}, e.g. https://courier.com/track/{trackingNumber}",
    };
  }

  return {
    data: {
      name,
      isActive: b.isActive !== false,
      pricingType,
      blockWeightKg,
      maxWeightKg: ok(num(b.maxWeightKg)) ? num(b.maxWeightKg) : 0,
      minBillableKg: ok(num(b.minBillableKg)) ? num(b.minBillableKg) : 0,
      defaultRate,
      stateRates,
      deliveryTime: String(b.deliveryTime || "").trim(),
      trackingUrlTemplate,
      sortOrder: Number(b.sortOrder) || 0,
    },
  };
}