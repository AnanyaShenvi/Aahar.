// Vercel serverless function: looks up a barcode on Open Food Facts and returns a clean product.
// Optional env: OFF_CONTACT (your email) so Open Food Facts can identify the app.
const { load, shape } = require("./_india");
const FIELDS = ["code","product_name","product_name_en","brands","quantity","product_quantity","product_quantity_unit",
  "ingredients_text","ingredients_text_en","allergens_tags","traces_tags","nutriments","image_ingredients_url","image_nutrition_url","image_front_url","categories_tags"].join(",");
const tag = t => String(t).replace(/^[a-z]{2}:/, "").replace(/-/g, " ").slice(0, 40);
const IMG = /^https:\/\/images\.openfoodfacts\.(org|net)\/images\/products\/[A-Za-z0-9_\/.\-]+\.(jpe?g|png|webp)$/;
const img = u => (typeof u === "string" && u.length < 300 && !u.includes("..") && IMG.test(u)) ? u : null;
const num = (v, hi) => { const x = (v === "" || v == null) ? NaN : Number(v); return isFinite(x) && x >= 0 && x <= hi ? x : null; };
const txt = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);

async function off(code, ua) {
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), 7000);
  try { return await fetch("https://world.openfoodfacts.org/api/v2/product/" + code + ".json?fields=" + FIELDS, { headers: { "User-Agent": ua }, signal: ac.signal }); }
  finally { clearTimeout(t); }
}
module.exports = async (req, res) => {
  const code = String((req.query && req.query.code) || "").replace(/\D/g, "");
  if (code.length < 8 || code.length > 14) return res.status(400).json({ found: false, error: "bad_code" });
  const ua = "Aahar/1.0 (" + (process.env.OFF_CONTACT || "https://github.com/AnanyaShenvi/Aahar") + ")";
  const variants = code.length === 12 ? ["0" + code, code] : (code.length === 13 && code[0] === "0") ? [code, code.slice(1)] : [code];
  const snap = load();                               // India snapshot first: instant, no rate limits
  if (snap) for (const v of variants) {
    const hit = snap.byCode.get(v);
    if (hit) { res.setHeader("Cache-Control", "s-maxage=86400, stale-while-revalidate=604800"); return res.status(200).json(shape(hit, snap.meta.built)); }
  }
  try {
    let p = null, busy = false;
    for (const v of variants) {
      const r = await off(v, ua);
      if (r.status === 503 || r.status === 429) { busy = true; continue; }
      let d = null; try { d = await r.json(); } catch (e) { continue; }
      if (d && d.status === 1 && d.product) { p = d.product; break; }
    }
    if (!p) return res.status(busy ? 503 : 404).json({ found: false, error: busy ? "busy" : undefined });
    const n = p.nutriments || {};
    let qty = num(p.product_quantity, 50000), unit = String(p.product_quantity_unit || "").toLowerCase();
    if (qty === null && p.quantity) {
      const m = String(p.quantity).match(/([\d.,]+)\s*(kg|g|ml|l)\b/i);
      if (m) { qty = num(parseFloat(m[1].replace(",", ".")), 50000); unit = m[2].toLowerCase(); }
    }
    if (qty !== null) { if (unit === "kg") { qty *= 1000; unit = "g"; } else if (unit === "l") { qty *= 1000; unit = "ml"; } else if (unit !== "ml") unit = "g"; }
    if (!(qty > 0)) qty = null;
    let sod = num(n.sodium_100g, 40); sod = sod !== null ? sod * 1000 : null;
    if (sod === null && num(n.salt_100g, 100) !== null) sod = num(n.salt_100g, 100) / 2.5 * 1000;
    res.setHeader("Cache-Control", "s-maxage=86400, stale-while-revalidate=604800");
    return res.status(200).json({
      found: true, code: txt(p.code, 14) || code,
      name: txt(p.product_name_en || p.product_name, 120), brand: txt((p.brands || "").split(",")[0], 80),
      quantity: txt(p.quantity, 40), qty, unit,
      ingredients: txt(p.ingredients_text_en || p.ingredients_text, 4000),
      images: { ingredients: img(p.image_ingredients_url), nutrition: img(p.image_nutrition_url), front: img(p.image_front_url) },
      categories: (p.categories_tags || []).filter(c => /^en:[a-z0-9-]{2,60}$/.test(c)).slice(-3),
      allergens: (p.allergens_tags || []).slice(0, 20).map(tag), traces: (p.traces_tags || []).slice(0, 20).map(tag),
      per: { sugar: num(n.sugars_100g, 100), sat: num(n["saturated-fat_100g"], 100), sod, fib: num(n.fiber_100g, 100), kcal: num(n["energy-kcal_100g"], 950) }
    });
  } catch (e) {
    return res.status(502).json({ found: false, error: "upstream" });
  }
};
