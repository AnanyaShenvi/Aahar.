// Loads the India product snapshot (data/india.json.gz, built by scripts/build-india.js).
// Files starting with "_" are not exposed as web addresses by Vercel.
const fs = require("fs"), path = require("path"), zlib = require("zlib");
let DB = null;
function load() {
  if (DB !== null) return DB;
  try {
    const raw = zlib.gunzipSync(fs.readFileSync(path.join(__dirname, "..", "data", "india.json.gz"))).toString("utf8");
    const j = JSON.parse(raw), byCode = new Map(), byCat = new Map();
    for (const p of j.products) {
      byCode.set(p.c, p);
      for (const c of p.k || []) { let a = byCat.get(c); if (!a) { a = []; byCat.set(c, a); } a.push(p.c); }
    }
    DB = { meta: j.meta || {}, byCode, byCat };
  } catch (e) { DB = false; }
  return DB;
}
const nz = v => (v === undefined ? null : v);
function shape(p, asOf) {
  return { found: true, code: p.c, name: p.n || "", brand: p.b || "", quantity: p.q || "", qty: p.qt || null, unit: p.u || "g",
    ingredients: p.i || "", allergens: p.a || [], traces: p.t || [], categories: (p.k || []).slice(-3),
    images: { ingredients: (p.im && p.im[0]) || null, nutrition: (p.im && p.im[1]) || null, front: null },
    per: { sugar: nz(p.s), sat: nz(p.f), sod: nz(p.o), fib: nz(p.r), kcal: nz(p.e) }, source: "india-snapshot", asOf: asOf || null };
}
module.exports = { load, shape };
