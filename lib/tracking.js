// lib/tracking.js
// Builds the customer-facing tracking link from a courier's URL template.
// Template example: https://www.delhivery.com/track/package/{trackingNumber}
export function buildTrackingUrl(template, trackingNumber) {
  const num = String(trackingNumber || "").trim();
  if (!template || !num) return "";
  // A template without the placeholder can't point to this shipment,
  // so return no link instead of the same link for every order.
  if (!template.includes("{trackingNumber}")) return "";
  return template.replace(/\{trackingNumber\}/g, encodeURIComponent(num));
}