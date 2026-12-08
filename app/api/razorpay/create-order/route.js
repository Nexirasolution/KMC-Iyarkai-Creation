import { NextResponse } from "next/server";
import { getRazorpay } from "@/lib/razorpay";
import { connectDB } from "@/lib/mongodb";
import PendingOrder from "@/models/PendingOrder";
import Product from "@/models/Product";
import Settings from "@/models/Settings";
import { buildCartSignature } from "@/lib/cartSignature";
import { INDIAN_STATES } from "@/lib/indianStates";
import { calculateShippingFee, cartWeightKg } from "@/lib/shipping";
import { resolveCourierQuote, buildCourierSnapshot, ShippingError } from "@/lib/courierServer";

// If the same customer resubmits the exact same cart (same phone, same
// items, same courier, same amount) within this window, treat it as a
// resubmit — double-click, back button, retry after a slow/failed-looking
// gateway — rather than a genuine second order, and hand back the existing
// Razorpay order instead of minting a new one.
const DEDUP_WINDOW_MS = 10 * 60 * 1000; // 10 minutes

// Last 10 digits of whatever was typed (handles +91 / spaces / dashes).
function last10(value) {
  return String(value || "").replace(/\D/g, "").slice(-10);
}

export async function POST(req) {
  try {
    const body = await req.json();
    const { amount, customer, items, courierId } = body; // amount in rupees

    if (!amount || amount <= 0) {
      return NextResponse.json({ error: "Invalid amount." }, { status: 400 });
    }
    if (!customer?.name || !customer?.phone || !customer?.address) {
      return NextResponse.json({ error: "Name, phone and address are required." }, { status: 400 });
    }
    if (!items || items.length === 0) {
      return NextResponse.json({ error: "Cart is empty." }, { status: 400 });
    }

    // --- Alternate phone (optional) ---
    const rawAlt = String(customer.alternatePhone || "").trim();
    let alternatePhone = "";
    if (rawAlt) {
      alternatePhone = last10(rawAlt);
      if (alternatePhone.length !== 10) {
        return NextResponse.json(
          { error: "Enter a valid 10-digit alternate mobile number, or leave it blank." },
          { status: 400 }
        );
      }
      if (alternatePhone === last10(customer.phone)) {
        return NextResponse.json(
          { error: "Alternate mobile number must be different from your phone number." },
          { status: 400 }
        );
      }
    }
    const cleanCustomer = { ...customer, alternatePhone };

    await connectDB();

    // --- Delivery state check ---
    // When state shipping rates are set in Settings, we only deliver to those
    // states. Re-checked here so it can't be bypassed from the browser.
    const settings = await Settings.findOne();
    const configuredStates = new Set(
      (settings?.stateShippingRates || [])
        .map((r) => String(r.state || "").trim().toLowerCase())
        .filter(Boolean)
    );
    const restrictToConfigured =
      configuredStates.size > 0 &&
      INDIAN_STATES.some((s) => configuredStates.has(s.toLowerCase()));

    if (restrictToConfigured) {
      const state = String(customer.state || "").trim().toLowerCase();
      if (!configuredStates.has(state)) {
        return NextResponse.json(
          {
            error: `Sorry, we don't deliver to ${customer.state || "the selected state"} yet. Please choose another state.`,
          },
          { status: 400 }
        );
      }
    }

    // Sanity-check stock up front, and read price + weight from the DB
    // (never trust the client) so subtotal and cart weight are server-side.
    let subtotal = 0;
    const weightLines = [];

    for (const item of items) {
      const product = await Product.findById(item.productId);
      if (!product || !product.isActive) {
        return NextResponse.json(
          { error: `Product unavailable: ${item.name || item.productId}` },
          { status: 400 }
        );
      }
      if (product.stock < item.quantity) {
        return NextResponse.json({ error: `Insufficient stock for ${product.name}.` }, { status: 400 });
      }
      subtotal += product.price * item.quantity;
      weightLines.push({ weight: product.weight, quantity: item.quantity });
    }

    // --- Courier charge (server is the authority) ---
    // With active couriers: the customer MUST have chosen one, and the charge
    // is computed here from the admin's rates (the browser's number is only
    // cross-checked below). With no active couriers: the old shipping logic.
    const weightKg = cartWeightKg(weightLines);

    let shippingFee;
    let courierSnapshot = null;
    try {
      const resolved = await resolveCourierQuote({
        courierId,
        state: customer.state,
        weightKg,
      });
      if (resolved.mode === "courier") {
        shippingFee = resolved.quote.charge;
        courierSnapshot = buildCourierSnapshot(resolved.quote);
      } else {
        shippingFee = calculateShippingFee({
          subtotal,
          weightKg,
          settings,
          state: customer.state,
        }).fee;
      }
    } catch (err) {
      if (err instanceof ShippingError) {
        return NextResponse.json({ error: err.message }, { status: 400 });
      }
      throw err;
    }

    const amountPaise = Math.round(amount * 100);
    const expectedPaise = Math.round((subtotal + shippingFee) * 100);
    if (Math.abs(amountPaise - expectedPaise) > 1) {
      return NextResponse.json(
        {
          error:
            "Your order total has changed (prices or courier charges were updated). Please refresh the page and try again.",
        },
        { status: 400 }
      );
    }

    const cartSignature = buildCartSignature({
      phone: customer.phone,
      items,
      amountPaise,
      courierId,
    });

    // --- Dedup check ---
    // Same phone + same cart + same courier + same amount + not yet consumed
    // + created recently = almost certainly the same checkout attempt
    // resubmitted. Reuse the existing Razorpay order.
    const dupe = await PendingOrder.findOne({
      cartSignature,
      consumed: false,
      createdAt: { $gte: new Date(Date.now() - DEDUP_WINDOW_MS) },
    }).sort({ createdAt: -1 });

    const razorpay = getRazorpay();

    if (dupe) {
      try {
        const existingOrder = await razorpay.orders.fetch(dupe.razorpayOrderId);
        if (existingOrder.status === "created") {
          await PendingOrder.updateOne(
            { _id: dupe._id },
            { $set: { customer: cleanCustomer } }
          );
          return NextResponse.json({ order: existingOrder });
        }
      } catch (err) {
        console.error(`Could not refetch pending Razorpay order ${dupe.razorpayOrderId}:`, err.message);
      }
    }

    const order = await razorpay.orders.create({
      amount: amountPaise, // paise
      currency: "INR",
      receipt: `rcpt_${Date.now()}`,
    });

    // Save what this order WOULD contain, keyed by the Razorpay order id, so
    // the webhook can still create it if the browser never comes back.
    // shippingFee and courierSnapshot are the server-computed values.
    await PendingOrder.create({
      razorpayOrderId: order.id,
      customer: cleanCustomer,
      items,
      shippingFee,
      courierSnapshot,
      amount: order.amount,
      cartSignature,
    });

    return NextResponse.json({ order });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: err.message || "Failed to create Razorpay order." }, { status: 500 });
  }
}