// Vercel serverless function: Aahar's shared product store with a trust system (optional).
// Uses an Upstash Redis database (Vercel > Storage). Works with either variable pair:
//   UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN   or   KV_REST_API_URL / KV_REST_API_TOKEN
// Trust rules: first submission is "unverified". A second, different shopper whose read matches makes it
// "verified". A conflicting read is kept aside for review. Two reports mark an entry "disputed".
const crypto = require("crypto");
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
const tokens = s => Array.from(new Set(String(s).toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter(w => w.length > 2).map(w => w.length > 3 ? w.replace(/s$/, "") : w))).sort().slice(0, 200);
function similar(a, b) {                              // same label read twice: tolerant of small OCR differences
  const A = new Set(a.tok || []), B = new Set(b.tok || []); if (!A.size || !B.size) return false;
  let inter = 0; A.forEach(x => { if (B.has(x)) inter++; });
  const j = inter / (A.size + B.size - inter);
  const al = x => (x.allergens || []).map(s => s.toLowerCase()).sort().join(",");
  return j >= 0.8 && al(a) === al(b);
}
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
const limited = ip => { const n = Date.now(), a = (hits.get(ip) || []).filter(t => n - t < 3600e3); a.push(n); hits.set(ip, a); return a.length > 30; };
const who = ip => crypto.createHash("sha256").update(ip + (process.env.AAHAR_SALT || "aahar")).digest("hex").slice(0, 12);
const pub = p => { const { by, rb, tok, ...rest } = p; return rest; };

module.exports = async (req, res) => {
  if (!URL_() || !TOK()) return res.status(501).json({ found: false, error: "no_db" });
  try {
    if (req.method === "GET") {
      const code = String((req.query && req.query.code) || "").replace(/\D/g, "");
      if (code.length < 8 || code.length > 14) return res.status(400).json({ found: false, error: "bad_code" });
      const v = await cmd(["GET", "aahar:p:" + code]);
      if (!v) return res.status(404).json({ found: false });
      let p; try { p = JSON.parse(v); } catch (e) { return res.status(404).json({ found: false }); }
      return res.status(200).json({ found: true, shared: true, status: p.status || "unverified", ...pub(p) });
    }
    if (req.method !== "POST") return res.status(405).json({ ok: false });
    const ip = String((req.headers && req.headers["x-forwarded-for"]) || "x").split(",")[0].trim();
    if (limited(ip)) return res.status(429).json({ ok: false, error: "slow_down" });
    const me = who(ip);
    let b = req.body; if (typeof b === "string") { try { b = JSON.parse(b); } catch (e) { b = null; } }

    if (b && b.report === true) {                                   // "this is wrong"
      const code = String(b.code || "").replace(/\D/g, "");
      if (code.length < 8 || code.length > 14) return res.status(400).json({ ok: false, error: "bad_code" });
      const v = await cmd(["GET", "aahar:p:" + code]); if (!v) return res.status(404).json({ ok: false });
      const p = JSON.parse(v); p.rb = p.rb || [];
      if (!p.rb.includes(me)) { p.rb.push(me); p.reports = p.rb.length; if (p.reports >= 2) p.status = "disputed"; await cmd(["SET", "aahar:p:" + code, JSON.stringify(p)]); }
      return res.status(200).json({ ok: true, status: p.status });
    }

    const p = san(b); if (!p) return res.status(400).json({ ok: false, error: "bad_product" });
    p.tok = tokens(p.ingredients);
    const key = "aahar:p:" + p.code, v = await cmd(["GET", key]);
    if (!v) {
      const rec = { ...p, by: [me], votes: 1, status: "unverified", reports: 0, rb: [] };
      const done = await cmd(["SET", key, JSON.stringify(rec), "NX"]);
      return res.status(200).json({ ok: true, saved: done === "OK", status: "unverified", votes: 1 });
    }
    const ex = JSON.parse(v);
    if (similar(ex, p)) {
      ex.by = ex.by || [];
      if (!ex.by.includes(me)) { ex.by.push(me); ex.votes = ex.by.length; if (ex.votes >= 2 && ex.status === "unverified") ex.status = "verified"; await cmd(["SET", key, JSON.stringify(ex)]); }
      return res.status(200).json({ ok: true, saved: false, status: ex.status, votes: ex.votes });
    }
    await cmd(["LPUSH", "aahar:a:" + p.code, JSON.stringify({ ...p, by: me })]);   // conflicting read: kept for review
    await cmd(["LTRIM", "aahar:a:" + p.code, 0, 4]);
    return res.status(200).json({ ok: true, saved: false, conflict: true, status: ex.status });
  } catch (e) { return res.status(502).json({ found: false, error: "db_error" }); }
};
