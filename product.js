// Vercel serverless function: looks up a barcode on Open Food Facts and returns a clean product.
// Optional: set OFF_CONTACT in Vercel (your email) so Open Food Facts can identify the app.
const FIELDS = ["code","product_name","brands","quantity","product_quantity","product_quantity_unit",
  "ingredients_text","ingredients_text_en","allergens_tags","traces_tags","nutriments"].join(",");
const tag = t => String(t).replace(/^[a-z]{2}:/, "").replace(/-/g, " ");
const num = v => (v === undefined || v === null || v === "" || isNaN(Number(v))) ? null : Number(v);

module.exports = async (req, res) => {
  const code = String((req.query && req.query.code) || "").replace(/\D/g, "");
  if (code.length < 8 || code.length > 14) return res.status(400).json({ found: false, error: "bad_code" });
  const ua = "Aahar/1.0 (" + (process.env.OFF_CONTACT || "https://github.com/AnanyaShenvi/Aahar") + ")";
  try {
    const r = await fetch("https://world.openfoodfacts.org/api/v2/product/" + code + ".json?fields=" + FIELDS,
      { headers: { "User-Agent": ua } });
    if (r.status === 503 || r.status === 429) return res.status(503).json({ found: false, error: "busy" });
    const d = await r.json();
    if (!d || d.status !== 1 || !d.product) return res.status(404).json({ found: false });
    const p = d.product, n = p.nutriments || {};

    let qty = num(p.product_quantity), unit = String(p.product_quantity_unit || "").toLowerCase();
    if (qty === null && p.quantity) {
      const m = String(p.quantity).match(/([\d.,]+)\s*(kg|g|ml|l)\b/i);
      if (m) { qty = parseFloat(m[1].replace(",", ".")); unit = m[2].toLowerCase(); }
    }
    if (qty !== null) {
      if (unit === "kg") { qty *= 1000; unit = "g"; }
      else if (unit === "l") { qty *= 1000; unit = "ml"; }
      else if (unit !== "ml") unit = "g";
    }
    let sod = num(n.sodium_100g); sod = sod !== null ? sod * 1000 : null;
    if (sod === null && num(n.salt_100g) !== null) sod = num(n.salt_100g) / 2.5 * 1000;

    res.setHeader("Cache-Control", "s-maxage=86400, stale-while-revalidate=604800");
    return res.status(200).json({
      found: true, code: p.code || code,
      name: p.product_name || "",
      brand: (p.brands || "").split(",")[0].trim(),
      quantity: p.quantity || "",
      qty: qty && qty > 0 ? qty : null, unit,
      ingredients: (p.ingredients_text_en || p.ingredients_text || "").trim(),
      allergens: (p.allergens_tags || []).map(tag),
      traces: (p.traces_tags || []).map(tag),
      per: {
        sugar: num(n.sugars_100g), sat: num(n["saturated-fat_100g"]),
        sod, fib: num(n.fiber_100g), kcal: num(n["energy-kcal_100g"])
      }
    });
  } catch (e) {
    return res.status(502).json({ found: false, error: "upstream" });
  }
};
