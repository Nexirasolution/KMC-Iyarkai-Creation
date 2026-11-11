import { NextResponse } from "next/server";
import { getRazorpay } from "@/lib/razorpay";
import { connectDB } from "@/lib/mongodb";
import PendingOrder from "@/models/PendingOrder";
import Product from "@/models/Product";
import Settings from "@/models/Settings";
import { buildCartSignature } from "@/lib/cartSignature";
import { INDIAN_STATES } from "@/lib/indianStates";
import { calculateShippingFee, cartWeightKg } from "@/lib/shipping";

// If the same customer resubmits the exact same cart (same phone, same
// items, same amount) within this window, treat it as a resubmit —
// double-click, back button, retry after a slow/failed-looking gateway —
// rather than a genuine second order, and hand back the existing Razorpay
// order instead of minting a new one.
const DEDUP_WINDOW_MS = 10 * 60 * 1000; // 10 minutes

// Last 10 digits of whatever was typed (handles +91 / spaces / dashes).
function last10(value) {
  return String(value || "").replace(/\D/g, "").slice(-10);
}

export async function POST(req) {
  try {
    const body = await req.json();
    const { amount, customer, items } = body; // amount in rupees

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
    // Re-validated on the server so it can't be bypassed from the browser.
    // Empty is fine; if given it must be a valid 10-digit number that is
    // different from the main phone. Stored as clean 10 digits.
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
    // states (the checkout page only shows them too). This re-checks on the
    // server so the restriction can't be bypassed by editing the request.
    // If no state rates are configured, every state is allowed.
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

    // Sanity-check stock up front so we don't open a payment window for an
    // order that can't be fulfilled. The authoritative check happens again
    // in createOrderIfNeeded() once payment is actually confirmed.
    // While we're here, read price + weight from the DB (never trust the
    // client) so subtotal and cart weight can be computed server-side.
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

    // --- Shipping fee (server is the authority) ---
    // Carts of 6 kg or more pay double the normal fee. Recomputed here so
    // the customer can't dodge it by editing shippingFee / amount.
    const weightKg = cartWeightKg(weightLines);
    const shipping = calculateShippingFee({
      subtotal,
      weightKg,
      settings,
      state: customer.state,
    });
    const shippingFee = shipping.fee;

    const amountPaise = Math.round(amount * 100);
    const expectedPaise = Math.round((subtotal + shippingFee) * 100);
    if (Math.abs(amountPaise - expectedPaise) > 1) {
      return NextResponse.json(
        {
          error:
            "Your order total has changed (prices or shipping were updated). Please refresh the page and try again.",
        },
        { status: 400 }
      );
    }

    const cartSignature = buildCartSignature({ phone: customer.phone, items, amountPaise });

    // --- Dedup check ---
    // Same phone + same cart contents + same amount + not yet consumed +
    // created recently = almost certainly the same checkout attempt
    // resubmitted, not a genuinely new order. Reuse the existing Razorpay
    // order so we don't end up with two paid Orders for one purchase.
    //
    // Matching on the full cart (not just amount) means two legitimately
    // separate orders that happen to total the same amount are NOT merged
    // — only an exact repeat of the same cart is treated as a resubmit.
    const dupe = await PendingOrder.findOne({
      cartSignature,
      consumed: false,
      createdAt: { $gte: new Date(Date.now() - DEDUP_WINDOW_MS) },
    }).sort({ createdAt: -1 });

    const razorpay = getRazorpay();

    if (dupe) {
      try {
        const existingOrder = await razorpay.orders.fetch(dupe.razorpayOrderId);
        // Only reuse it if Razorpay still considers it open. A "paid" or
        // "attempted" order shouldn't be handed back for another payment
        // attempt — fall through and create a fresh one in that case.
        if (existingOrder.status === "created") {
          // If the customer changed their alternate number (or other
          // details) on the retry, keep the pending order up to date so the
          // final Order carries what they last entered.
          await PendingOrder.updateOne(
            { _id: dupe._id },
            { $set: { customer: cleanCustomer } }
          );
          return NextResponse.json({ order: existingOrder });
        }
      } catch (err) {
        // Couldn't fetch it (expired/purged on Razorpay's side) — fall
        // through and create a fresh one below.
        console.error(`Could not refetch pending Razorpay order ${dupe.razorpayOrderId}:`, err.message);
      }
    }

    const order = await razorpay.orders.create({
      amount: amountPaise, // paise
      currency: "INR",
      receipt: `rcpt_${Date.now()}`,
    });

    // Save what this order WOULD contain, keyed by the Razorpay order id.
    // This is what lets the order still be created later purely from the
    // Razorpay webhook, even if the customer's browser never comes back
    // (closed tab, killed app, lost signal, etc. right after paying).
    // shippingFee is the server-computed value, not the client's.
    await PendingOrder.create({
      razorpayOrderId: order.id,
      customer: cleanCustomer,
      items,
      shippingFee,
      amount: order.amount,
      cartSignature,
    });

    return NextResponse.json({ order });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: err.message || "Failed to create Razorpay order." }, { status: 500 });
  }
}