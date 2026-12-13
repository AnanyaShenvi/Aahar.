# Aahar

A mobile-friendly web app that reads packaged food labels in plain language and puts what matters to each shopper first (allergens, sugar per pack, avoided ingredients). Starting with packaged foods in India.

## Files
- `index.html` the whole front end (landing, Scan, Shop, My Profile, results, photo reading, similar products).
- `api/product.js` barcode lookup: India snapshot first, then live Open Food Facts.
- `api/similar.js` similar products in the same category, compared on the same quantity.
- `api/read-label.js` reads label photos with Google Gemini.
- `api/saved.js` optional shared store for products shoppers have read, with a trust system.
- `api/_india.js` loads the snapshot (files starting with `_` are not web addresses).
- `scripts/build-india.js` builds `data/india.json.gz` from the Open Food Facts export.
- `.github/workflows/update-india-data.yml` runs that script monthly, or on demand, and commits the result.
- `vercel.json` gives the photo reader 30 seconds and bundles the data with the functions.

## Vercel setup
Environment variables (Settings > Environment Variables, tick Production, then Redeploy):
- `GEMINI_API_KEY` (required for photo reading).
- `GEMINI_MODEL` (optional; tried first if set).
- `OFF_CONTACT` (optional; your email, for Open Food Facts).
- Optional shared store: in Vercel open Storage, add an Upstash Redis database and connect it to this project. That adds `KV_REST_API_URL` and `KV_REST_API_TOKEN` (or the `UPSTASH_REDIS_REST_*` pair).

## Building the India data (one click)
In GitHub open Actions > "Update India product data" > Run workflow. It downloads the Open Food Facts export, keeps the India products, writes `data/india.json.gz` and commits it. Vercel then redeploys with the data. It runs again on the 1st of each month. If the run cannot push, open Settings > Actions > General > Workflow permissions and choose Read and write.

Without the data file everything still works through live Open Food Facts; only "similar products" needs the data.

## Trust rules for shopper-added products
- First confirmed read of a barcode: shown as unverified.
- A second, different shopper whose read matches (same allergens, near-identical ingredients): verified.
- A conflicting read never overwrites; it is kept aside for review.
- Two different people reporting an entry as wrong: disputed (shown with a red warning).
Submitter identities are stored only as short salted hashes and are never returned by the API. Set `AAHAR_SALT` to your own secret text to make them private.

## Health guidance on the result page
- **Health score (0 to 100):** built from sugar, sodium, saturated fat, fibre and processing (additives), scored per 100 g or ml, with caps so one very high nutrient cannot be hidden by good numbers elsewhere. Allergy alerts never depend on it.
- **How much is OK:** compares one pack (or 100 g for big packs, one teaspoon for fats) with an adult's daily limits, then suggests how often and a moderate portion.
- **Worth limiting or avoiding:** high sugar, salt or saturated fat, hardened fat (possible trans fat), azo colours, non-sugar sweeteners, sugar alcohols, sulphites, caffeine, and notes for conditions the shopper listed.
- **What's in it, explained:** each ingredient and INS number in plain language.
- **Limits used (adult, 2,000 kcal):** sugar 25 g (ICMR-NIN 2024: added sugar under 5% of energy), salt 5 g (ICMR-NIN 2024), saturated fat 22 g (WHO: under 10% of energy). Labels give total sugar, not added sugar.
- This is general guidance from published limits, not medical advice. The score and portion rules are Aahar's own rules of thumb.

## Checking it works
- `/api/read-label?check=1` shows whether the Gemini key is present and which models will be tried. Add `&ping=1` for a speed test.
- `/api/product?code=3017624010701` should return a product.
- `/api/similar?code=<a barcode from the snapshot>` returns similar products once the data exists.
- `/api/saved?code=3017624010701` returns 501 until a database is connected, then 404 for unknown codes.

Data: Open Food Facts, licensed under the Open Database Licence (ODbL). Credit Open Food Facts.
