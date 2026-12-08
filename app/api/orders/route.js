import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import Order from "@/models/Order";
import Product from "@/models/Product";
import { generateOrderNumber } from "@/lib/createOrderFromPending";
import { cartWeightKg } from "@/lib/shipping";
import { resolveCourierQuote, buildCourierSnapshot, ShippingError } from "@/lib/courierServer";

export async function GET(req) {
  try {
    await connectDB();
    const { searchParams } = new URL(req.url);
    const status = searchParams.get("status");
    const limit = parseInt(searchParams.get("limit") || "0", 10);

    const query = {};
    if (status) query.status = status;

    let cursor = Order.find(query).sort({ createdAt: -1 });
    if (limit) cursor = cursor.limit(limit);

    const orders = await cursor;
    return NextResponse.json({ orders });
  } catch (err) {
    return NextResponse.json({ error: "Failed to fetch orders." }, { status: 500 });
  }
}

export async function POST(req) {
  try {
    await connectDB();
    const body = await req.json();
    const { customer, items, paymentMethod, courierId } = body;
    let shippingFee = body.shippingFee ?? 0;

    if (!customer?.name || !customer?.phone || !customer?.address) {
      return NextResponse.json({ error: "Name, phone and address are required." }, { status: 400 });
    }
    if (!items || items.length === 0) {
      return NextResponse.json({ error: "Cart is empty." }, { status: 400 });
    }

    // Validate stock and compute totals server-side
    let subtotal = 0;
    const validatedItems = [];
    const weightLines = [];

    for (const item of items) {
      const product = await Product.findById(item.productId);
      if (!product || !product.isActive) {
        return NextResponse.json({ error: `Product unavailable: ${item.name || item.productId}` }, { status: 400 });
      }
      if (product.stock < item.quantity) {
        return NextResponse.json({ error: `Insufficient stock for ${product.name}.` }, { status: 400 });
      }

      const firstImage = product.media?.find((m) => m.type === "image");

      subtotal += product.price * item.quantity;
      weightLines.push({ weight: product.weight, quantity: item.quantity });
      validatedItems.push({
        product: product._id,
        name: product.name,
        sku: product.sku || "",
        image: firstImage?.url || "",
        price: product.price,
        quantity: item.quantity,
        unit: product.unit,
      });
    }

    // Courier: optional on this route. When a courierId is sent, the charge
    // is computed server-side from the admin's rates and saved as a snapshot.
    // Without one, the shippingFee from the request is used as before.
    let shippingInfo = null;
    if (courierId) {
      try {
        const resolved = await resolveCourierQuote({
          courierId,
          state: customer.state,
          weightKg: cartWeightKg(weightLines),
        });
        if (resolved.mode === "courier") {
          shippingFee = resolved.quote.charge;
          shippingInfo = buildCourierSnapshot(resolved.quote);
        }
      } catch (err) {
        if (err instanceof ShippingError) {
          return NextResponse.json({ error: err.message }, { status: 400 });
        }
        throw err;
      }
    }

    const total = subtotal + Number(shippingFee || 0);

    // Retry on the rare chance of an orderNumber clash.
    let order;
    let attempts = 0;
    while (true) {
      attempts += 1;
      const orderNumber = await generateOrderNumber();
      try {
        order = await Order.create({
          orderNumber,
          customer,
          items: validatedItems,
          subtotal,
          shippingFee,
          shippingInfo,
          total,
          paymentMethod: paymentMethod || "COD",
          status: "pending",
          statusHistory: [{ status: "pending", note: "Order placed" }],
        });
        break;
      } catch (err) {
        const isOrderNumberClash =
          err?.code === 11000 && Object.keys(err?.keyPattern || {}).includes("orderNumber");
        if (isOrderNumberClash && attempts < 5) {
          continue;
        }
        throw err;
      }
    }

    // Decrement stock
    for (const item of validatedItems) {
      await Product.findByIdAndUpdate(item.product, { $inc: { stock: -item.quantity } });
    }

    return NextResponse.json({ order }, { status: 201 });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Failed to place order." }, { status: 500 });
  }
}