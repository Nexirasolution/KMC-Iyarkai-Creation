"use client";

import { useEffect, useMemo, useState } from "react";
import Script from "next/script";
import { useRouter } from "next/navigation";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { useCart } from "@/context/CartContext";
import { INDIAN_STATES } from "@/lib/indianStates";
import { calculateShippingFee, cartWeightKg, HEAVY_CART_KG } from "@/lib/shipping";
import { toGrams, formatWeight } from "@/lib/weight"; // NEW

function toDigits(phone) {
  const digits = String(phone || "").replace(/\D/g, "");
  return digits.length === 10 ? `91${digits}` : digits;
}

function last10(phone) {
  return String(phone || "").replace(/\D/g, "").slice(-10);
}

export default function CheckoutPage() {
  const { items, subtotal, clearCart, hydrated } = useCart();
  const router = useRouter();
  const [form, setForm] = useState({
    name: "",
    phone: "",
    alternatePhone: "",
    email: "",
    address: "",
    city: "",
    state: "Tamil Nadu",
    pincode: "",
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [placedOrder, setPlacedOrder] = useState(null);
  const [settings, setSettings] = useState({
    shippingFee: 49,
    freeShipping: 999,
    stateShippingRates: [],
    storeName: "KMC Iyarkai Creation",
  });

  const [weights, setWeights] = useState({});
  const [weightsReady, setWeightsReady] = useState(false);

  // Courier partners
  const [quotes, setQuotes] = useState([]);
  const [hasCouriers, setHasCouriers] = useState(false);
  const [quotesReady, setQuotesReady] = useState(false);
  const [courierId, setCourierId] = useState("");

  useEffect(() => {
    fetch("/api/settings")
      .then((res) => res.json())
      .then((data) => {
        if (data.settings) setSettings(data.settings);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    const missing = items.filter((i) => !(i.productId in weights)).map((i) => i.productId);
    if (missing.length === 0) {
      setWeightsReady(true);
      return;
    }
    setWeightsReady(false);
    let cancelled = false;
    Promise.all(
      missing.map((id) =>
        fetch(`/api/products/${id}`)
          .then((r) => r.json())
          .then((d) => [id, d.product?.weight || null])
          .catch(() => [id, null])
      )
    ).then((entries) => {
      if (cancelled) return;
      setWeights((prev) => ({ ...prev, ...Object.fromEntries(entries) }));
      setWeightsReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [items, hydrated, weights]);

  const restrictedToConfigured = useMemo(() => {
    const configured = new Set(
      (settings.stateShippingRates || [])
        .map((r) => r.state?.trim().toLowerCase())
        .filter(Boolean)
    );
    return configured.size > 0 && INDIAN_STATES.some((s) => configured.has(s.toLowerCase()));
  }, [settings.stateShippingRates]);

  const availableStates = useMemo(() => {
    if (!restrictedToConfigured) return INDIAN_STATES;
    const configured = new Set(
      (settings.stateShippingRates || []).map((r) => r.state?.trim().toLowerCase())
    );
    return INDIAN_STATES.filter((s) => configured.has(s.toLowerCase()));
  }, [settings.stateShippingRates, restrictedToConfigured]);

  useEffect(() => {
    if (availableStates.length > 0 && !availableStates.includes(form.state)) {
      setForm((f) => ({ ...f, state: availableStates[0] }));
    }
  }, [availableStates, form.state]);

  const weightKg = useMemo(
    () =>
      cartWeightKg(
        items.map((i) => ({ weight: weights[i.productId], quantity: i.quantity }))
      ),
    [items, weights]
  );

  // NEW: total parcel weight in grams, for display
  const totalGrams = useMemo(
    () => items.reduce((sum, i) => sum + toGrams(weights[i.productId]) * i.quantity, 0),
    [items, weights]
  );

  // Load courier quotes for the chosen state + cart weight
  useEffect(() => {
    if (!hydrated || !weightsReady) return;
    let cancelled = false;
    setQuotesReady(false);
    fetch(`/api/couriers/quote?state=${encodeURIComponent(form.state)}&weightKg=${weightKg}`)
      .then((r) => r.json())
      .then((d) => {
        if (cancelled) return;
        const list = d.quotes || [];
        setQuotes(list);
        setHasCouriers(!!d.hasCouriers);
        setCourierId((prev) => {
          if (list.some((q) => q.courierId === prev && q.available)) return prev;
          const first = list.find((q) => q.available);
          return first ? first.courierId : "";
        });
        setQuotesReady(true);
      })
      .catch(() => {
        if (cancelled) return;
        setQuotes([]);
        setHasCouriers(false);
        setQuotesReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [hydrated, weightsReady, weightKg, form.state]);

  // Legacy shipping logic (used only when no active couriers exist)
  const shipping = useMemo(
    () => calculateShippingFee({ subtotal, weightKg, settings, state: form.state }),
    [subtotal, weightKg, settings, form.state]
  );

  const selectedQuote = quotes.find((q) => q.courierId === courierId && q.available) || null;
  const shippingFee = hasCouriers ? selectedQuote?.charge ?? 0 : shipping.fee;
  const total = subtotal + shippingFee;

  function update(field, value) {
    setForm((f) => ({ ...f, [field]: value }));
  }

  function validate() {
    if (items.length === 0) {
      setError("Your cart is empty.");
      return false;
    }
    if (!availableStates.includes(form.state)) {
      setError("Sorry, we don't deliver to the selected state. Please choose another state.");
      return false;
    }
    if (!/^\d{10}$/.test(last10(form.phone))) {
      setError("Enter a valid 10-digit phone number.");
      return false;
    }
    if (form.alternatePhone.trim()) {
      if (!/^\d{10}$/.test(last10(form.alternatePhone))) {
        setError("Enter a valid 10-digit alternate mobile number, or leave it blank.");
        return false;
      }
      if (last10(form.alternatePhone) === last10(form.phone)) {
        setError("Alternate mobile number must be different from your phone number.");
        return false;
      }
    }
    if (hasCouriers && !selectedQuote) {
      setError("Please choose a courier partner for delivery.");
      return false;
    }
    return true;
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    if (!validate()) return;

    if (!window.Razorpay) {
      setError("Payment gateway not loaded yet. Please try again.");
      return;
    }

    setLoading(true);
    try {
      const customer = {
        ...form,
        alternatePhone: form.alternatePhone.trim() ? last10(form.alternatePhone) : "",
      };

      // The server recomputes the courier charge and rejects the request
      // if this amount doesn't match.
      const orderRes = await fetch("/api/razorpay/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: total,
          customer,
          items,
          courierId: hasCouriers ? courierId : undefined,
        }),
      });
      const orderData = await orderRes.json();
      if (!orderRes.ok) throw new Error(orderData.error || "Failed to start payment.");

      const rzpOrder = orderData.order;

      const rzp = new window.Razorpay({
        key: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID,
        amount: rzpOrder.amount,
        currency: rzpOrder.currency,
        name: settings.storeName || "KMC Iyarkai Creation",
        description: "Order Payment",
        order_id: rzpOrder.id,
        prefill: {
          name: form.name,
          contact: form.phone,
          email: form.email,
        },
        theme: { color: "#1f3d2b" },
        handler: async function (response) {
          try {
            const verifyRes = await fetch("/api/razorpay/verify", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
              }),
            });
            const verifyData = await verifyRes.json();
            if (!verifyRes.ok) throw new Error(verifyData.error || "Payment verification failed.");

            setPlacedOrder(verifyData.order);
            clearCart();
          } catch (err) {
            setError(err.message);
          } finally {
            setLoading(false);
          }
        },
        modal: {
          ondismiss: function () {
            setLoading(false);
          },
        },
      });

      rzp.on("payment.failed", function () {
        setError("Payment failed. Please try again.");
        setLoading(false);
      });

      rzp.open();
    } catch (err) {
      setError(err.message);
      setLoading(false);
    }
  }

  if (!hydrated) return null;

  if (placedOrder) {
    const deliveryTime = placedOrder.shippingInfo?.deliveryTime || settings.deliveryTime;
    return (
      <>
        <Navbar settings={settings} />
        <section className="mx-auto max-w-xl px-5 py-20 text-center md:px-8">
          <span className="badge-stamp mx-auto flex h-16 w-16 items-center justify-center border-gold/40 bg-forest text-ivory">
            ✓
          </span>
          <h1 className="mt-6 font-display text-3xl font-bold text-forest">Order Placed!</h1>
          <p className="mt-3 text-muted">
            Thank you for choosing {settings.storeName || "KMC Iyarkai Creation"}. Your order number is:
          </p>
          <p className="mt-2 font-display text-xl font-bold text-terracotta">{placedOrder.orderNumber}</p>
          <p className="mt-4 text-sm text-muted">
            Save this number, or use your phone number, to track your order anytime.
          </p>

          {(deliveryTime || settings.phone || settings.whatsapp) && (
            <div className="mt-6 rounded-xl2 border border-gold/20 bg-champagne/50 p-5 text-sm text-ink/80">
              {placedOrder.shippingInfo?.name && (
                <p>
                  Courier partner:{" "}
                  <span className="font-semibold text-forest">{placedOrder.shippingInfo.name}</span>
                </p>
              )}
              {deliveryTime && (
                <p className={placedOrder.shippingInfo?.name ? "mt-2" : ""}>
                  Your order will be delivered within{" "}
                  <span className="font-semibold text-forest">{deliveryTime}</span>.
                </p>
              )}
              {(settings.phone || settings.whatsapp) && (
                <p className={deliveryTime ? "mt-2" : ""}>
                  For any immediate enquiry, contact us
                  {settings.phone && (
                    <>
                      {" "}at{" "}
                      <a
                        href={`tel:+${toDigits(settings.phone)}`}
                        className="font-semibold text-forest hover:underline"
                      >
                        {settings.phone}
                      </a>
                    </>
                  )}
                  {settings.phone && settings.whatsapp && " or"}
                  {settings.whatsapp && (
                    <>
                      {" "}on{" "}
                      <a
                        href={`https://wa.me/${toDigits(settings.whatsapp)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-forest hover:underline"
                      >
                        WhatsApp
                      </a>
                    </>
                  )}
                  .
                </p>
              )}
            </div>
          )}
          <div className="mt-8 flex justify-center gap-4">
            <a
              href="/track-order"
              className="rounded-full border border-forest/30 px-8 py-3 text-sm font-semibold text-forest hover:bg-champagne"
            >
              Track Order
            </a>
            <a
              href="/products"
              className="rounded-full bg-forest px-8 py-3 text-sm font-semibold text-ivory shadow-soft hover:bg-forest-light"
            >
              Continue Shopping
            </a>
          </div>
        </section>
        <Footer />
      </>
    );
  }

  return (
    <>
      <Script src="https://checkout.razorpay.com/v1/checkout.js" strategy="lazyOnload" />
      <Navbar settings={settings} />
      <section className="mx-auto max-w-4xl px-5 py-12 md:px-8">
        <h1 className="font-display text-3xl font-bold text-forest">Checkout</h1>

        {items.length === 0 ? (
          <p className="mt-8 text-muted">
            Your cart is empty. <a href="/products" className="text-forest underline">Shop now</a>
          </p>
        ) : (
          <form onSubmit={handleSubmit} className="mt-8 grid gap-10 md:grid-cols-3">
            <div className="space-y-4 md:col-span-2">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Full Name" required value={form.name} onChange={(v) => update("name", v)} />
                <Field label="Phone Number" required value={form.phone} onChange={(v) => update("phone", v)} type="tel" />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  label="Alternate Mobile Number (optional)"
                  value={form.alternatePhone}
                  onChange={(v) => update("alternatePhone", v)}
                  type="tel"
                  placeholder="Another number to reach you"
                />
                <Field label="Email (optional)" value={form.email} onChange={(v) => update("email", v)} type="email" />
              </div>
              <Field label="Delivery Address" required value={form.address} onChange={(v) => update("address", v)} textarea />
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label="City" value={form.city} onChange={(v) => update("city", v)} />
                <label className="block">
                  <span className="mb-1 block text-xs font-semibold text-ink/70">
                    State <span className="text-terracotta">*</span>
                  </span>
                  <select
                    required
                    value={form.state}
                    onChange={(e) => update("state", e.target.value)}
                    className="w-full rounded-xl border border-gold/30 bg-white px-4 py-2.5 text-sm outline-none focus:border-forest"
                  >
                    {availableStates.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </label>
                <Field label="Pincode" value={form.pincode} onChange={(v) => update("pincode", v)} />
              </div>

              {restrictedToConfigured && (
                <p className="text-xs text-muted">
                  We currently deliver to: {availableStates.join(", ")}.
                </p>
              )}

              {hasCouriers && (
                <div>
                  <p className="mb-2 text-sm font-semibold text-ink">
                    Courier Partner <span className="text-terracotta">*</span>
                  </p>
                  {!quotesReady ? (
                    <p className="text-xs text-muted">Loading courier options...</p>
                  ) : (
                    <div className="space-y-2">
                      {quotes.map((q) => (
                        <label
                          key={q.courierId}
                          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
                            !q.available
                              ? "cursor-not-allowed border-gold/20 bg-gray-50 opacity-60"
                              : courierId === q.courierId
                              ? "cursor-pointer border-forest bg-champagne/50"
                              : "cursor-pointer border-gold/30 bg-white"
                          }`}
                        >
                          <span className="flex items-center gap-3">
                            <input
                              type="radio"
                              name="courier"
                              disabled={!q.available}
                              checked={courierId === q.courierId}
                              onChange={() => setCourierId(q.courierId)}
                            />
                            <span>
                              <span className="block font-semibold text-forest">{q.name}</span>
                              <span className="block text-xs text-muted">
                                {q.available
                                  ? `${q.deliveryTime || ""}${q.deliveryTime ? " · " : ""}${q.rateLabel}`
                                  : q.reason}
                              </span>
                            </span>
                          </span>
                          {q.available && (
                            <span className="font-semibold text-forest">₹{q.charge}</span>
                          )}
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div>
                <p className="mb-2 text-sm font-semibold text-ink">Payment Method</p>
                <p className="text-xs text-muted">
                  You'll be redirected to Razorpay's secure checkout to complete payment.
                </p>
              </div>

              {error && <p className="text-sm text-terracotta">{error}</p>}
            </div>

            <div className="h-fit rounded-xl2 border border-gold/15 bg-white p-6 shadow-card">
              <h2 className="font-display text-lg font-bold text-forest">Order Summary</h2>

              {/* NEW: each item now shows its weight */}
              <div className="mt-4 space-y-2">
                {items.map((item) => {
                  const unitGrams = toGrams(weights[item.productId]);
                  return (
                    <div key={item.productId} className="flex justify-between gap-3 text-sm text-ink/80">
                      <div className="min-w-0">
                        <span>{item.name} × {item.quantity}</span>
                        {weightsReady && unitGrams > 0 && (
                          <p className="text-xs text-muted">
                            {formatWeight(unitGrams)} each · {formatWeight(unitGrams * item.quantity)}
                          </p>
                        )}
                      </div>
                      <span className="shrink-0">₹{item.price * item.quantity}</span>
                    </div>
                  );
                })}
              </div>
              <div className="leaf-divider my-4" />
              <div className="flex justify-between text-sm text-ink/80">
                <span>Subtotal</span>
                <span>₹{subtotal}</span>
              </div>

              {/* NEW: total weight */}
              <div className="flex justify-between text-sm text-ink/80">
                <span>Total weight</span>
                <span>{!weightsReady ? "..." : totalGrams > 0 ? formatWeight(totalGrams) : "—"}</span>
              </div>

              <div className="flex justify-between text-sm text-ink/80">
                <span>
                  Shipping ({hasCouriers && selectedQuote ? selectedQuote.name : form.state})
                </span>
                <span>
                  {!weightsReady || !quotesReady ? "..." : shippingFee === 0 ? "Free" : `₹${shippingFee}`}
                </span>
              </div>
              {!hasCouriers && weightsReady && shipping.isHeavy && !shipping.isFree && (
                <p className="mt-1 text-xs text-gold-dark">
                  Heavy order ({weightKg} kg): orders of {HEAVY_CART_KG} kg or more have double
                  shipping (₹{shipping.baseFee} × 2).
                </p>
              )}
              <div className="mt-2 flex justify-between font-display text-base font-bold text-forest">
                <span>Total</span>
                <span>₹{total}</span>
              </div>
              <button
                type="submit"
                disabled={loading || !weightsReady || !quotesReady || (hasCouriers && !selectedQuote)}
                className="mt-6 w-full rounded-full bg-forest px-8 py-3.5 text-sm font-semibold text-ivory shadow-soft transition hover:bg-forest-light disabled:opacity-60"
              >
                {loading ? "Processing..." : "Pay & Place Order"}
              </button>
            </div>
          </form>
        )}
      </section>
      <Footer />
    </>
  );
}

function Field({ label, value, onChange, required, type = "text", textarea, placeholder }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-semibold text-ink/70">
        {label} {required && <span className="text-terracotta">*</span>}
      </span>
      {textarea ? (
        <textarea
          required={required}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          rows={3}
          placeholder={placeholder}
          className="w-full rounded-xl border border-gold/30 bg-white px-4 py-2.5 text-sm outline-none focus:border-forest"
        />
      ) : (
        <input
          required={required}
          type={type}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="w-full rounded-xl border border-gold/30 bg-white px-4 py-2.5 text-sm outline-none focus:border-forest"
        />
      )}
    </label>
  );
}