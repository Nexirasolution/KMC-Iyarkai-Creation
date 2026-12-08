import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import Courier from "@/models/Courier";
import { requireAdmin } from "@/lib/courierAuth";
import { sanitizeCourier } from "@/lib/courierServer";

// Admin: list ALL couriers (active + inactive)
export async function GET(req) {
  const denied = await requireAdmin(req);
  if (denied) return denied;
  await connectDB();
  const couriers = await Courier.find().sort({ sortOrder: 1, createdAt: 1 }).lean();
  return NextResponse.json({ couriers });
}

// Admin: add courier
export async function POST(req) {
  const denied = await requireAdmin(req);
  if (denied) return denied;
  try {
    const { data, error } = sanitizeCourier(await req.json());
    if (error) return NextResponse.json({ error }, { status: 400 });
    await connectDB();
    const courier = await Courier.create(data);
    return NextResponse.json({ courier }, { status: 201 });
  } catch (err) {
    if (err?.code === 11000) {
      return NextResponse.json({ error: "A courier with this name already exists." }, { status: 409 });
    }
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}