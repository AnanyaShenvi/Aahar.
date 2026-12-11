# Aahar

A mobile-friendly web app that reads packaged food labels in plain language and puts what matters to each shopper first (allergens, sugar per pack, avoided ingredients). Starting with packaged foods in India.

## Files
- `index.html` the whole front end (landing, Scan, Shop, My Profile, results, photo reading).
- `api/product.js` barcode lookup on Open Food Facts.
- `api/read-label.js` reads label photos with Google Gemini.
- `api/saved.js` optional shared store for products shoppers have read and confirmed.
- `vercel.json` gives the photo reader up to 30 seconds.

## Vercel setup
Environment variables (Settings > Environment Variables, tick Production, then Redeploy):
- `GEMINI_API_KEY` (required for photo reading).
- `GEMINI_MODEL` (optional; tried first if set).
- `OFF_CONTACT` (optional; your email, for Open Food Facts).
- Optional shared store: in Vercel open Storage, add an Upstash Redis database and connect it to this project. That adds `KV_REST_API_URL` and `KV_REST_API_TOKEN` (or `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`) automatically.

## Checking it works
- `/api/read-label?check=1` shows whether the Gemini key is present and which models will be tried.
- `/api/product?code=3017624010701` should return a product.
- `/api/saved?code=3017624010701` returns 501 until a database is connected, then 404 for unknown codes.
