// app/api/couriers/quote/route.js
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import Courier from "@/models/Courier";
import { quoteAll } from "@/lib/courier"; // <- must match the filename of your pricing file

// Always compute fresh quotes. Never let Next.js cache this route.
export const dynamic = "force-dynamic";

export async function GET(req) {
  try {
    const { searchParams } = new URL(req.url);

    const state = String(searchParams.get("state") || "").trim();
    const rawWeight = Number(searchParams.get("weightKg"));
    const weightKg = Number.isFinite(rawWeight) && rawWeight > 0 ? rawWeight : 0;

    await connectDB();
    const couriers = await Courier.find({ isActive: true })
      .sort({ sortOrder: 1, name: 1 })
      .lean();

    const quotes = quoteAll(couriers, { state, weightKg });

    return NextResponse.json(
      { hasCouriers: couriers.length > 0, quotes },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("Courier quote error:", err);
    return NextResponse.json({ error: "Failed to load couriers." }, { status: 500 });
  }
}