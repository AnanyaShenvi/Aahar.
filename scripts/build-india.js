#!/usr/bin/env node
// Builds data/india.json.gz: the India slice of the Open Food Facts database.
//
//   node scripts/build-india.js                    downloads the full daily export and filters it (streamed)
//   node scripts/build-india.js some-file.jsonl.gz  uses a file you already downloaded (.jsonl or .jsonl.gz)
//
// Data: Open Food Facts, licensed under the Open Database Licence (ODbL). Credit Open Food Facts.
// No dependencies; needs Node 18 or newer.
const fs = require("fs"), zlib = require("zlib"), https = require("https"), readline = require("readline"), path = require("path");
const SRC = process.argv[2] || process.env.OFF_JSONL_URL || "https://static.openfoodfacts.org/data/openfoodfacts-products.jsonl.gz";
const OUT = path.join(__dirname, "..", "data", "india.json.gz");

const IMG = /^https:\/\/images\.openfoodfacts\.(org|net)\/images\/products\/[A-Za-z0-9_\/.\-]+\.(jpe?g|png|webp)$/;
const num = (v, hi) => { const x = (v === "" || v == null) ? NaN : Number(v); return isFinite(x) && x >= 0 && x <= hi ? x : undefined; };
const txt = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
const tag = t => String(t).replace(/^[a-z]{2}:/, "").replace(/-/g, " ").slice(0, 40);
const r1 = v => v === undefined ? undefined : Math.round(v * 10) / 10;

function pickImg(p, kind) {                    // the export has either flat *_url fields or a selected_images object
  let u = p["image_" + kind + "_url"];
  if (!u && p.selected_images && p.selected_images[kind] && p.selected_images[kind].display) {
    const d = p.selected_images[kind].display; u = d.en || d[Object.keys(d)[0]];
  }
  return (typeof u === "string" && u.length < 300 && !u.includes("..") && IMG.test(u)) ? u : null;
}
function map(p) {
  const code = String(p.code || "").replace(/\D/g, "");
  if (code.length < 8 || code.length > 14) return null;
  const name = txt(p.product_name_en || p.product_name, 120);
  if (!name) return null;
  const n = p.nutriments || {}, o = { c: code, n: name };
  const brand = txt(String(p.brands || "").split(",")[0], 80); if (brand) o.b = brand;
  let qty = num(p.product_quantity, 50000), unit = String(p.product_quantity_unit || "").toLowerCase();
  if (qty === undefined && p.quantity) { const m = String(p.quantity).match(/([\d.,]+)\s*(kg|g|ml|l)\b/i); if (m) { qty = num(parseFloat(m[1].replace(",", ".")), 50000); unit = m[2].toLowerCase(); } }
  if (qty !== undefined) { if (unit === "kg") { qty *= 1000; unit = "g"; } else if (unit === "l") { qty *= 1000; unit = "ml"; } else if (unit !== "ml") unit = "g"; if (qty > 0) { o.qt = qty; o.u = unit; } }
  if (p.quantity) o.q = txt(p.quantity, 40);
  const ing = txt(p.ingredients_text_en || p.ingredients_text, 3000); if (ing) o.i = ing;
  const a = (p.allergens_tags || []).slice(0, 15).map(tag); if (a.length) o.a = a;
  const t = (p.traces_tags || []).slice(0, 15).map(tag); if (t.length) o.t = t;
  const s = num(n.sugars_100g, 100), f = num(n["saturated-fat_100g"], 100), r = num(n.fiber_100g, 100), e = num(n["energy-kcal_100g"], 950);
  let so = num(n.sodium_100g, 40); so = so !== undefined ? so * 1000 : (num(n.salt_100g, 100) !== undefined ? num(n.salt_100g, 100) / 2.5 * 1000 : undefined);
  if (s !== undefined) o.s = r1(s); if (f !== undefined) o.f = r1(f); if (so !== undefined) o.o = Math.round(so); if (r !== undefined) o.r = r1(r); if (e !== undefined) o.e = Math.round(e);
  const k = (p.categories_tags || []).filter(c => /^en:[a-z0-9-]{2,60}$/.test(c)).slice(-4); if (k.length) o.k = k;
  const im = [pickImg(p, "ingredients"), pickImg(p, "nutrition")]; if (im[0] || im[1]) o.im = im;
  return o;
}
function open(src, hops = 0) {
  return new Promise((ok, bad) => {
    if (!/^https?:/.test(src)) return ok(fs.createReadStream(src));
    https.get(src, { headers: { "User-Agent": "Aahar-data-builder/1.0" } }, r => {
      if ([301, 302, 307, 308].includes(r.statusCode) && r.headers.location && hops < 5) { r.resume(); return ok(open(new URL(r.headers.location, src).href, hops + 1)); }
      if (r.statusCode !== 200) return bad(new Error("HTTP " + r.statusCode + " for " + src));
      ok(r);
    }).on("error", bad);
  });
}
(async () => {
  console.log("Reading", SRC);
  let stream = await open(SRC);
  if (/\.gz$/.test(SRC)) stream = stream.pipe(zlib.createGunzip());
  const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });
  const out = new Map(); let lines = 0, india = 0;
  for await (const line of rl) {
    if (++lines % 500000 === 0) console.log(lines.toLocaleString(), "lines read,", out.size.toLocaleString(), "India products kept");
    if (!line.includes("en:india")) continue;               // cheap check before parsing
    let p; try { p = JSON.parse(line); } catch (e) { continue; }
    if (!(p.countries_tags || []).includes("en:india")) continue;
    india++; const m = map(p); if (m) out.set(m.c, m);
  }
  const products = [...out.values()].sort((a, b) => a.c < b.c ? -1 : 1);
  if (products.length < 5) { console.error("Only", products.length, "India products found. Not writing a file."); process.exit(1); }
  const pct = f => Math.round(100 * products.filter(f).length / products.length);
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, zlib.gzipSync(JSON.stringify({ meta: { built: new Date().toISOString().slice(0, 10), count: products.length, source: "Open Food Facts (ODbL)" }, products }), { level: 9 }));
  console.log("Done. " + lines.toLocaleString() + " lines, " + india.toLocaleString() + " tagged India, " + products.length.toLocaleString() + " kept.");
  console.log("With ingredients: " + pct(p => p.i) + "%. With sugar: " + pct(p => p.s !== undefined) + "%. With categories: " + pct(p => p.k) + "%. File: " + (fs.statSync(OUT).size / 1e6).toFixed(1) + " MB");
})().catch(e => { console.error("Build failed:", e.message); process.exit(1); });
