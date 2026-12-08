import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import Courier from "@/models/Courier";
import { requireAdmin } from "@/lib/courierAuth";

// One-click setup of the two existing couriers. Only runs when none exist.
export async function POST(req) {
  const denied = await requireAdmin(req);
  if (denied) return denied;
  await connectDB();
  if ((await Courier.countDocuments()) > 0) {
    return NextResponse.json({ error: "Couriers already exist." }, { status: 400 });
  }
  const couriers = await Courier.insertMany([
    {
      name: "Shadowfax",
      pricingType: "per_block",
      blockWeightKg: 6,
      defaultRate: 89,
      stateRates: [{ state: "Tamil Nadu", rate: 69 }],
      deliveryTime: "7–15 Days",
      sortOrder: 1,
    },
    {
      name: "ST Courier",
      pricingType: "per_kg",
      defaultRate: 80,
      stateRates: [
        { state: "Tamil Nadu", rate: 50 },
        { state: "Puducherry", rate: 80 },
        { state: "Kerala", rate: 80 },
        { state: "Karnataka", rate: 80 },
        { state: "Andhra Pradesh", rate: 80 },
      ],
      deliveryTime: "2–3 Days",
      sortOrder: 2,
    },
  ]);
  return NextResponse.json({ couriers }, { status: 201 });
}