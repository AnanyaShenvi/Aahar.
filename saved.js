// Vercel serverless function: Aahar's own shared product store (optional).
// Uses an Upstash Redis database (add it from Vercel > Storage). Works with either variable pair:
//   UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN   or   KV_REST_API_URL / KV_REST_API_TOKEN
// Without a database this function answers 501 and the site simply skips it.
const URL_ = () => process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const TOK = () => process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
async function cmd(args) {
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), 5000);
  try {
    const r = await fetch(URL_(), { method: "POST", signal: ac.signal, headers: { Authorization: "Bearer " + TOK(), "Content-Type": "application/json" }, body: JSON.stringify(args) });
    const d = await r.json(); if (d.error) throw new Error(d.error); return d.result;
  } finally { clearTimeout(t); }
}
const txt = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
const num = (v, hi) => (typeof v === "number" && isFinite(v) && v >= 0 && v <= hi) ? v : null;
const list = (a, n, m) => (Array.isArray(a) ? a : []).slice(0, n).map(x => txt(x, m)).filter(Boolean);
function san(b) {
  if (!b || typeof b !== "object") return null;
  const code = String(b.code || "").replace(/\D/g, "");
  if (code.length < 8 || code.length > 14) return null;
  const ing = txt(b.ingredients, 4000); if (ing.length < 3) return null;
  const pr = b.per || {};
  return { code, name: txt(b.name, 120), brand: txt(b.brand, 80), quantity: txt(b.quantity, 40),
    qty: (b.qty > 0 && b.qty <= 50000) ? Number(b.qty) : null, unit: b.unit === "ml" ? "ml" : "g", ingredients: ing,
    allergens: list(b.allergens, 20, 40), traces: list(b.traces, 20, 40),
    per: { sugar: num(pr.sugar, 100), sat: num(pr.sat, 100), sod: num(pr.sod, 40000), fib: num(pr.fib, 100) }, at: Date.now() };
}
const hits = new Map();
const limited = ip => { const n = Date.now(), a = (hits.get(ip) || []).filter(t => n - t < 3600e3); a.push(n); hits.set(ip, a); return a.length > 20; };

module.exports = async (req, res) => {
  if (!URL_() || !TOK()) return res.status(501).json({ found: false, error: "no_db" });
  try {
    if (req.method === "GET") {
      const code = String((req.query && req.query.code) || "").replace(/\D/g, "");
      if (code.length < 8 || code.length > 14) return res.status(400).json({ found: false, error: "bad_code" });
      const v = await cmd(["GET", "aahar:p:" + code]);
      if (!v) return res.status(404).json({ found: false });
      let p; try { p = JSON.parse(v); } catch (e) { return res.status(404).json({ found: false }); }
      return res.status(200).json({ found: true, shared: true, ...p });
    }
    if (req.method === "POST") {
      const ip = String((req.headers && req.headers["x-forwarded-for"]) || "x").split(",")[0].trim();
      if (limited(ip)) return res.status(429).json({ ok: false, error: "slow_down" });
      let b = req.body; if (typeof b === "string") { try { b = JSON.parse(b); } catch (e) { b = null; } }
      const p = san(b); if (!p) return res.status(400).json({ ok: false, error: "bad_product" });
      const done = await cmd(["SET", "aahar:p:" + p.code, JSON.stringify(p), "NX"]);   // first submission wins
      return res.status(200).json({ ok: true, saved: done === "OK" });
    }
    return res.status(405).json({ ok: false });
  } catch (e) { return res.status(502).json({ found: false, error: "db_error" }); }
};
