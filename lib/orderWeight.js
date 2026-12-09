import Product from "@/models/Product";

// Picks the first image URL from a product's media array.
// Tolerates both `type` and `mediaType` field names.
function firstImageUrl(media) {
  if (!Array.isArray(media)) return "";
  const img =
    media.find((m) => (m.type || m.mediaType) === "image" && m.url) ||
    media.find((m) => m.url);
  return img?.url || "";
}

// Returns a plain order object whose items each have:
//  - `weight` {value, unit}: uses the weight saved on the order item if
//    present (snapshot), otherwise looks it up from the current Product.
//  - `image`: uses the image saved on the order item if present, otherwise
//    falls back to the current Product's first image.
export async function attachWeights(order) {
  const obj = order.toObject ? order.toObject() : order;

  const ids = (obj.items || []).map((i) => i.product).filter(Boolean);
  const products = ids.length
    ? await Product.find({ _id: { $in: ids } })
        .select("weight media")
        .lean()
    : [];
  const map = new Map(products.map((p) => [String(p._id), p]));

  obj.items = (obj.items || []).map((i) => {
    const product = map.get(String(i.product));
    const w = i.weight?.value ? i.weight : product?.weight;

    return {
      ...i,
      image: i.image || firstImageUrl(product?.media),
      weight: w?.value
        ? { value: w.value, unit: w.unit || "g" }
        : { value: 0, unit: "g" },
    };
  });

  return obj;
}