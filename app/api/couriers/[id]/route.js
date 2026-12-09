import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import Courier from "@/models/Courier";
import { requireAdmin } from "@/lib/courierAuth";
import { sanitizeCourier } from "@/lib/courierServer";

export async function PUT(req, { params }) {
  const denied = await requireAdmin(req);
  if (denied) return denied;
  try {
    const { id } = await params;
    const body = await req.json();
    await connectDB();

    // Quick enable/disable toggle
    if (Object.keys(body).length === 1 && "isActive" in body) {
      const c = await Courier.findByIdAndUpdate(id, { isActive: !!body.isActive }, { new: true });
      if (!c) return NextResponse.json({ error: "Courier not found." }, { status: 404 });
      return NextResponse.json({ courier: c });
    }

    const { data, error } = sanitizeCourier(body);
    if (error) return NextResponse.json({ error }, { status: 400 });
    const c = await Courier.findByIdAndUpdate(id, data, { new: true, runValidators: true });
    if (!c) return NextResponse.json({ error: "Courier not found." }, { status: 404 });
    return NextResponse.json({ courier: c });
  } catch (err) {
    if (err?.code === 11000) {
      return NextResponse.json({ error: "A courier with this name already exists." }, { status: 409 });
    }
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

// Default = deactivate (keeps history). ?hard=true removes it permanently.
// Existing orders are unaffected either way: they store their own snapshot.
export async function DELETE(req, { params }) {
  const denied = await requireAdmin(req);
  if (denied) return denied;
  const { id } = await params;
  await connectDB();
  const hard = new URL(req.url).searchParams.get("hard") === "true";
  const c = hard
    ? await Courier.findByIdAndDelete(id)
    : await Courier.findByIdAndUpdate(id, { isActive: false }, { new: true });
  if (!c) return NextResponse.json({ error: "Courier not found." }, { status: 404 });
  return NextResponse.json({ ok: true, hard });
}