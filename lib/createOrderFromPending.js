import { connectDB } from "@/lib/mongodb";
import PendingOrder from "@/models/PendingOrder";
import Order from "@/models/Order";
import Product from "@/models/Product";
import Counter from "@/models/Counter";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Order number for online (Razorpay) orders.
function makeOrderNumber() {
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `KMC${Date.now().toString().slice(-8)}${rand}`;
}

// Daily sequential order number, e.g. KMC-260612-0001 (used by /api/orders).
export async function generateOrderNumber() {
  const prefix = "KMC";
  const date = new Date();
  const datePart = `${date.getFullYear().toString().slice(-2)}${(date.getMonth() + 1)
    .toString()
    .padStart(2, "0")}${date.getDate().toString().padStart(2, "0")}`;

  const counter = await Counter.findOneAndUpdate(
    { _id: datePart },
    { $inc: { seq: 1 } },
    { new: true, upsert: true }
  );

  const seq = counter.seq.toString().padStart(4, "0");
  return `${prefix}-${datePart}-${seq}`;
}

// First image URL of a product. Tolerates `type` / `mediaType` field names
// and falls back to legacy `images` / `image` fields.
export function productImageUrl(product) {
  const media = Array.isArray(product?.media) ? product.media : [];
  const img =
    media.find((m) => (m.type || m.mediaType) === "image" && m.url) ||
    media.find((m) => m.url);
  return img?.url || product?.images?.[0] || product?.image || "";
}

/**
 * Idempotent: turns a paid Razorpay order into a real Order.
 * Safe to call from both the verify route and the webhook.
 */
export async function createOrderIfNeeded({ razorpayOrderId, paymentId, signature = "" }) {
  await connectDB();

  // 1. Already created? Return it.
  const existing = await Order.findOne({ "razorpay.orderId": razorpayOrderId });
  if (existing) return existing;

  // 2. Claim the pending order so only one caller creates the Order.
  const pending = await PendingOrder.findOneAndUpdate(
    { razorpayOrderId, consumed: false },
    { $set: { consumed: true, consumedAt: new Date() } },
    { new: true }
  );

  if (!pending) {
    // Either it never existed, or the other caller is creating it right now.
    for (let i = 0; i < 10; i++) {
      await sleep(500);
      const done = await Order.findOne({ "razorpay.orderId": razorpayOrderId });
      if (done) return done;
    }
    throw new Error("Pending order not found for this payment.");
  }

  const decremented = []; // for rollback
  try {
    // 3. Read prices from the DB and reserve stock atomically.
    const orderItems = [];
    let subtotal = 0;

    for (const item of pending.items) {
      const product = await Product.findById(item.productId);
      if (!product) throw new Error(`Product not found: ${item.name || item.productId}`);

      const updated = await Product.findOneAndUpdate(
        { _id: product._id, stock: { $gte: item.quantity } },
        { $inc: { stock: -item.quantity } },
        { new: true }
      );
      if (!updated) throw new Error(`Insufficient stock for ${product.name}.`);
      decremented.push({ id: product._id, qty: item.quantity });

      subtotal += product.price * item.quantity;
      orderItems.push({
        product: product._id,
        name: product.name,
        sku: product.sku || "",
        image: productImageUrl(product),
        price: product.price,
        quantity: item.quantity,
        unit: product.unit || "piece",
      });
    }

    const shippingFee = Number(pending.shippingFee) || 0;
    const customer = pending.customer || {};

    // 4. Create the order, copying the frozen courier quote.
    const order = await Order.create({
      orderNumber: makeOrderNumber(),
      customer: {
        name: customer.name,
        phone: customer.phone,
        alternatePhone: customer.alternatePhone || "",
        email: customer.email || "",
        address: customer.address,
        city: customer.city || "",
        state: customer.state || "Tamil Nadu",
        pincode: customer.pincode || "",
      },
      items: orderItems,
      subtotal,
      shippingFee,
      shippingInfo: pending.courierSnapshot || null,
      total: subtotal + shippingFee,
      paymentMethod: "Online",
      paymentStatus: "paid",
      razorpay: {
        orderId: razorpayOrderId,
        paymentId: paymentId || "",
        signature: signature || "",
      },
      status: "confirmed",
      statusHistory: [{ status: "confirmed", note: "Payment received", at: new Date() }],
    });

    return order;
  } catch (err) {
    // Roll back stock and release the pending order so it can be retried.
    for (const d of decremented) {
      await Product.updateOne({ _id: d.id }, { $inc: { stock: d.qty } }).catch(() => {});
    }
    // Duplicate key means another caller already created it, so return that one.
    if (err?.code === 11000) {
      const dup = await Order.findOne({ "razorpay.orderId": razorpayOrderId });
      if (dup) return dup;
    }
    await PendingOrder.updateOne(
      { _id: pending._id },
      { $set: { consumed: false, consumedAt: null } }
    ).catch(() => {});
    throw err;
  }
}