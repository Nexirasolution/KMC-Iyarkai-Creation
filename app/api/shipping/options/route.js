import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import Courier from "@/models/Courier";
import Product from "@/models/Product";
import { quoteAll } from "@/lib/courier";
import { cartWeightKg } from "@/lib/shipping";

// Public. Body: { state, items: [{ productId, quantity }] }
// Weight comes from the DB (never the browser), then every active courier is priced.
export async function POST(req) {
  try {
    const { state, items = [] } = await req.json();
    await connectDB();

    const couriers = await Courier.find({ isActive: true }).sort({ sortOrder: 1 }).lean();
    if (couriers.length === 0) return NextResponse.json({ mode: "legacy", options: [], weightKg: 0 });

    const ids = items.map((i) => i.productId);
    const products = await Product.find({ _id: { $in: ids } }).select("weight").lean();
    const byId = new Map(products.map((p) => [String(p._id), p]));

    const weightKg = cartWeightKg(
      items.map((i) => ({ weight: byId.get(String(i.productId))?.weight, quantity: Number(i.quantity) || 0 }))
    );

    return NextResponse.json({ mode: "courier", weightKg, options: quoteAll(couriers, { state, weightKg }) });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}