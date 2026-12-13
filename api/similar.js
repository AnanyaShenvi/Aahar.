// Similar products from the India snapshot: same specific category, sorted by least sugar.
// The shopper's profile never leaves the browser; the page filters allergens itself.
const { load, shape } = require("./_india");
module.exports = async (req, res) => {
  const db = load();
  if (!db) return res.status(501).json({ ok: false, error: "no_data" });
  const code = String((req.query && req.query.code) || "").replace(/\D/g, "");
  const own = db.byCode.get(code);
  let cats = own ? (own.k || []) : String((req.query && req.query.cats) || "").split(",").map(s => s.trim()).filter(c => /^en:[a-z0-9-]{2,60}$/.test(c)).slice(0, 6);
  let chosen = null;
  for (let i = cats.length - 1; i >= 0; i--) { const m = db.byCat.get(cats[i]); if (m && m.length >= 6) { chosen = cats[i]; break; } }
  if (!chosen) return res.status(404).json({ ok: false, error: "no_category" });
  const all = db.byCat.get(chosen).filter(c => c !== code).map(c => db.byCode.get(c)).filter(p => p && p.n && p.i && p.s != null);
  all.sort((a, b) => a.s - b.s);
  res.setHeader("Cache-Control", "s-maxage=86400, stale-while-revalidate=604800");
  return res.status(200).json({ ok: true, category: chosen.replace(/^en:/, "").replace(/-/g, " "), count: all.length, items: all.slice(0, 40).map(p => shape(p, db.meta.built)) });
};
