"use client";

import { useEffect, useState } from "react";

const DEFAULT_SETTINGS = {
  storeName: "KMC Iyarkai Creation",
  email: "admin@kmcorganicfarm.com",
  phone: "",
  whatsapp: "",
  address: "",
  shippingFee: "49",
  freeShipping: "999",
  deliveryTime: "2-4 Days",
  instagram: "",
  facebook: "",
  youtube: "",
  seoTitle: "KMC Iyarkai Creation",
  seoDescription: "",
  maintenanceMode: false,
};

export default function SettingsPage() {
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  async function loadSettings() {
    setLoading(true);
    try {
      const res = await fetch("/api/settings");
      const data = await res.json();
      if (data.settings) {
        const s = data.settings;
        // Only keep the fields this page edits.
        const next = { ...DEFAULT_SETTINGS };
        for (const key of Object.keys(DEFAULT_SETTINGS)) {
          if (s[key] !== undefined && s[key] !== null) next[key] = s[key];
        }
        next.shippingFee = String(s.shippingFee ?? "49");
        next.freeShipping = String(s.freeShipping ?? "999");
        setSettings(next);
      }
    } catch (err) {
      console.error("Failed to load settings", err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadSettings();
  }, []);

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setSettings((prev) => ({
      ...prev,
      [name]: type === "checkbox" ? checked : value,
    }));
  };

  const handleReset = () => {
    setSettings(DEFAULT_SETTINGS);
  };

  const saveSettings = async () => {
    setSaving(true);
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...settings,
          shippingFee: Number(settings.shippingFee) || 0,
          freeShipping: Number(settings.freeShipping) || 0,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save settings.");
      alert("Settings Saved Successfully!");
      loadSettings();
    } catch (err) {
      alert(err.message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F8F7F2] p-5 md:p-8">
        <p className="text-muted">Loading settings...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8F7F2] p-5 md:p-8">
      <div className="max-w-6xl mx-auto">

        <h1 className="text-3xl md:text-4xl font-bold text-green-700 mb-8">
          Store Settings
        </h1>

        <div className="bg-white rounded-3xl shadow-xl p-6 md:p-10">

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">

            <div className="md:col-span-2">
              <label className="font-semibold block mb-2">Store Name</label>
              <input
                type="text"
                name="storeName"
                value={settings.storeName}
                onChange={handleChange}
                className="w-full border rounded-xl px-4 py-3 focus:ring-2 focus:ring-green-600 outline-none"
              />
            </div>

            <div>
              <label className="font-semibold block mb-2">Email</label>
              <input
                type="email"
                name="email"
                value={settings.email}
                onChange={handleChange}
                className="w-full border rounded-xl px-4 py-3"
              />
            </div>

            <div>
              <label className="font-semibold block mb-2">Phone Number</label>
              <input
                type="text"
                name="phone"
                value={settings.phone}
                onChange={handleChange}
                className="w-full border rounded-xl px-4 py-3"
              />
              <p className="mt-1 text-xs text-gray-500">
                Shown on the order confirmation page for immediate enquiries.
              </p>
            </div>

            <div>
              <label className="font-semibold block mb-2">WhatsApp Number</label>
              <input
                type="text"
                name="whatsapp"
                value={settings.whatsapp}
                onChange={handleChange}
                placeholder="919876543210"
                className="w-full border rounded-xl px-4 py-3"
              />
              <p className="mt-1 text-xs text-gray-500">
                Optional. Adds a WhatsApp link next to the phone number on the order confirmation page.
              </p>
            </div>

            <div>
              <label className="font-semibold block mb-2">Delivery Time</label>
              <input
                type="text"
                name="deliveryTime"
                value={settings.deliveryTime}
                onChange={handleChange}
                placeholder="7 to 10 days"
                className="w-full border rounded-xl px-4 py-3"
              />
              <p className="mt-1 text-xs text-gray-500">
                Shown on the order confirmation page as &quot;delivered within …&quot; when the
                chosen courier has no delivery time of its own.
              </p>
            </div>

            <div className="md:col-span-2">
              <label className="font-semibold block mb-2">Address</label>
              <textarea
                rows={3}
                name="address"
                value={settings.address}
                onChange={handleChange}
                className="w-full border rounded-xl px-4 py-3"
              />
            </div>

            <div>
              <label className="font-semibold block mb-2">Default Shipping Fee (₹)</label>
              <input
                type="number"
                name="shippingFee"
                value={settings.shippingFee}
                onChange={handleChange}
                className="w-full border rounded-xl px-4 py-3"
              />
              <p className="mt-1 text-xs text-gray-500">
                Used only when there is no active courier. Courier rates, state rates, weight limits
                and tracking links are managed in <strong>Courier Partners</strong>.
              </p>
            </div>

            <div>
              <label className="font-semibold block mb-2">Free Shipping Above (₹)</label>
              <input
                type="number"
                name="freeShipping"
                value={settings.freeShipping}
                onChange={handleChange}
                className="w-full border rounded-xl px-4 py-3"
              />
              <p className="mt-1 text-xs text-gray-500">
                Applies to the default shipping fee above (when no active courier exists).
              </p>
            </div>

            <div>
              <label className="font-semibold block mb-2">Instagram</label>
              <input
                type="url"
                name="instagram"
                value={settings.instagram}
                onChange={handleChange}
                className="w-full border rounded-xl px-4 py-3"
              />
            </div>

            <div>
              <label className="font-semibold block mb-2">Facebook</label>
              <input
                type="url"
                name="facebook"
                value={settings.facebook}
                onChange={handleChange}
                className="w-full border rounded-xl px-4 py-3"
              />
            </div>

            <div className="md:col-span-2">
              <label className="font-semibold block mb-2">YouTube</label>
              <input
                type="url"
                name="youtube"
                value={settings.youtube}
                onChange={handleChange}
                className="w-full border rounded-xl px-4 py-3"
              />
            </div>

            <div className="md:col-span-2">
              <label className="font-semibold block mb-2">SEO Title</label>
              <input
                type="text"
                name="seoTitle"
                value={settings.seoTitle}
                onChange={handleChange}
                className="w-full border rounded-xl px-4 py-3"
              />
            </div>

            <div className="md:col-span-2">
              <label className="font-semibold block mb-2">SEO Description</label>
              <textarea
                rows={4}
                name="seoDescription"
                value={settings.seoDescription}
                onChange={handleChange}
                className="w-full border rounded-xl px-4 py-3"
              />
            </div>

            <div className="md:col-span-2 flex items-center gap-3">
              <input
                type="checkbox"
                name="maintenanceMode"
                checked={settings.maintenanceMode}
                onChange={handleChange}
                className="h-5 w-5"
              />
              <label className="font-semibold">Enable Maintenance Mode</label>
            </div>

          </div>

          <div className="mt-10 flex flex-wrap gap-4">
            <button
              onClick={saveSettings}
              disabled={saving}
              className="rounded-xl bg-green-700 px-8 py-3 font-semibold text-white transition hover:bg-green-800 disabled:opacity-60"
            >
              {saving ? "Saving..." : "Save Settings"}
            </button>

            <button
              onClick={handleReset}
              className="rounded-xl border border-gray-300 bg-white px-8 py-3 font-semibold hover:bg-gray-100"
            >
              Reset
            </button>
          </div>

        </div>
      </div>
    </div>
  );
}