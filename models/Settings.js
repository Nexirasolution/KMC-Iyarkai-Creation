import mongoose from "mongoose";

const StateShippingRateSchema = new mongoose.Schema(
  {
    state: { type: String, required: true, trim: true },
    fee: { type: Number, required: true, default: 0 },
  },
  { _id: false }
);

const SettingsSchema = new mongoose.Schema(
  {
    storeName: { type: String, default: "KMC Iyarkai Creation" },
    email: { type: String, default: "" },
    phone: { type: String, default: "" },
    whatsapp: { type: String, default: "" },
    address: { type: String, default: "" },

    // Fallback fee, used only when there is no active courier in the
    // Couriers section.
    shippingFee: { type: Number, default: 49 },
    // Subtotal (₹) at or above which the fallback shipping fee is free.
    freeShipping: { type: Number, default: 999 },

    // DEPRECATED: no longer editable anywhere. Kept only so lib/shipping.js
    // keeps working if it still reads this. Safe to delete once that file
    // no longer references it.
    stateShippingRates: { type: [StateShippingRateSchema], default: [] },

    deliveryTime: { type: String, default: "2-4 Days" },

    instagram: { type: String, default: "" },
    facebook: { type: String, default: "" },
    youtube: { type: String, default: "" },

    seoTitle: { type: String, default: "KMC Iyarkai Creation" },
    seoDescription: { type: String, default: "" },

    maintenanceMode: { type: Boolean, default: false },
  },
  { timestamps: true }
);

export default mongoose.models.Settings || mongoose.model("Settings", SettingsSchema);