import mongoose from "mongoose";

const StateRateSchema = new mongoose.Schema(
  {
    state: { type: String, required: true, trim: true },
    rate: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const CourierSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, unique: true },
    isActive: { type: Boolean, default: true },

    // per_block: rate × CEILING(weight / blockWeightKg)   (Shadowfax)
    // per_kg:    rate × weight                              (ST Courier)
    pricingType: { type: String, enum: ["per_block", "per_kg"], default: "per_kg" },
    blockWeightKg: { type: Number, default: 6, min: 0.001 }, // per_block only
    maxWeightKg: { type: Number, default: 0, min: 0 }, // 0 = no limit
    minBillableKg: { type: Number, default: 0, min: 0 }, // per_kg only; 0 = bill exact weight

    // Rate for any state not listed below. null = courier does NOT deliver elsewhere.
    defaultRate: { type: Number, default: null, min: 0 },
    stateRates: { type: [StateRateSchema], default: [] },

    deliveryTime: { type: String, default: "" }, // e.g. "7–15 Days"
    trackingUrlTemplate: { type: String, default: "", trim: true }, // {trackingNumber} placeholder
    sortOrder: { type: Number, default: 0 },
  },
  { timestamps: true }
);

export default mongoose.models.Courier || mongoose.model("Courier", CourierSchema);