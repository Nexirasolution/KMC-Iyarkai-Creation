import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import Settings from "@/models/Settings";

// Only these fields can be saved from the Settings page.
const TEXT_FIELDS = [
  "storeName",
  "email",
  "phone",
  "whatsapp",
  "address",
  "deliveryTime",
  "instagram",
  "facebook",
  "youtube",
  "seoTitle",
  "seoDescription",
];
const NUMBER_FIELDS = ["shippingFee", "freeShipping"];
const BOOL_FIELDS = ["maintenanceMode"];

async function getOrCreateSettings() {
  let settings = await Settings.findOne();
  if (!settings) settings = await Settings.create({});
  return settings;
}

export async function GET() {
  try {
    await connectDB();
    const settings = await getOrCreateSettings();
    return NextResponse.json({ settings });
  } catch (err) {
    console.error("Fetch settings error:", err);
    return NextResponse.json({ error: "Failed to fetch settings." }, { status: 500 });
  }
}

export async function POST(req) {
  try {
    await connectDB();
    const body = await req.json();

    const update = {};
    for (const key of TEXT_FIELDS) {
      if (typeof body[key] === "string") update[key] = body[key].trim();
    }
    for (const key of NUMBER_FIELDS) {
      if (body[key] !== undefined) {
        const n = Number(body[key]);
        update[key] = Number.isFinite(n) && n >= 0 ? n : 0;
      }
    }
    for (const key of BOOL_FIELDS) {
      if (body[key] !== undefined) update[key] = !!body[key];
    }

    let settings = await Settings.findOne();
    if (settings) {
      Object.assign(settings, update);
      await settings.save();
    } else {
      settings = await Settings.create(update);
    }
    return NextResponse.json({ settings });
  } catch (err) {
    console.error("Save settings error:", err);
    return NextResponse.json({ error: "Failed to save settings." }, { status: 500 });
  }
}