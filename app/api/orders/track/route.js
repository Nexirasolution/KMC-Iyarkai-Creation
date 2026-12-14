import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import Order from "@/models/Order";

export async function GET(req) {
  try {
    await connectDB();
    const { searchParams } = new URL(req.url);
    const phone = (searchParams.get("phone") || "").trim();
    const orderNumber = (searchParams.get("orderNumber") || "").trim();

    if (!phone) {
      return NextResponse.json({ error: "Phone number is required." }, { status: 400 });
    }

    // Normalize: match last 10 digits so +91 prefix doesn't matter
    const digits = phone.replace(/\D/g, "").slice(-10);
    if (digits.length !== 10) {
      return NextResponse.json({ error: "Enter a valid 10-digit phone number." }, { status: 400 });
    }

    // Phones may be stored with spaces or dashes, so allow optional
    // separators between the digits when matching.
    const flexible = digits.split("").join("[\\s-]*");
    const query = { "customer.phone": { $regex: `${flexible}$` } };
    if (orderNumber) query.orderNumber = orderNumber.toUpperCase();

    // Public endpoint: never send payment details or internal notes.
    // No limit: the customer sees every order, newest first.
    const orders = await Order.find(query)
      .select("-razorpay -notes -statusHistory -refund.razorpayRefundId")
      .sort({ createdAt: -1 })
      .lean();

    if (orders.length === 0) {
      return NextResponse.json({ error: "No orders found for this phone number." }, { status: 404 });
    }

    return NextResponse.json({ orders });
  } catch (err) {
    console.error("Track order error:", err);
    return NextResponse.json({ error: "Failed to track order." }, { status: 500 });
  }
}