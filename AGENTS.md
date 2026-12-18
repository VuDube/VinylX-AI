# VinylX-AI — Repository Engineering Contract

## Non-Negotiable Constraints

1. **Single Cloudflare Worker (`C1`):** One Worker (`vinylx-ai`, entry `worker/index.ts`) serving `./dist` via Workers Static Assets with `not_found_handling: "single-page-application"` and `run_worker_first: ["/api/*"]`.
2. **Forbidden Storage / Paid Tiers (`C2`–`C3`):** Never bind or depend on R2, D1, Vectorize, Queues, Workflows, Durable Objects, or paid SaaS services. Public GitHub repository (`C17`) + free Cloudflare tier + free GitHub Actions (`C18`) only.
3. **Budget Discipline (`C4`, `C13`):** Subrequests `<= 50/req` (stop optional work at `45`), outbound concurrency pool `<= 6`, KV writes `<= 1,000/day` (batch every 10 ops, cache-only above `950`), Workers AI neurons `<= 10,000/day` (client barcode/OCR first, stop uncached AI at `9,500`), deep-scan `<= 50/day` global and `<= 3/IP/day`.
4. **Deterministic Pure Domain Core (`C5`, `C20`):** All ZAR landed-cost math (`shared/landed-cost.ts`), Goldmine grade mapping (`shared/grades.ts`), EAN validation (`shared/ean.ts`), and matching scores (`shared/matching.ts`) reside in pure TypeScript — never delegated to AI models.
5. **Copy Hygiene (`C6`, `C14`):** Never expose technical/backend names (`Cloudflare`, `Workers`, `GitHub`, `KV`, `AI Studio`, `Groq`, `OpenRouter`, `Crawl4AI`, `Playwright`, `API`, `scraping`, `prompt`, `LLM`, `JSON`, `rate limit`, `token`, `Discogs`, `MusicBrainz`, `jsDelivr`, `Actions`, `Worker`, `neuron`) in `src/copy.ts` or JSX string literals. Always render the SARS estimate disclaimer in both the ReceiptSheet and Footer.
6. **Barcode & Camera Policy (`C7`):** Default to `@zxing/browser` + `barcode-detector` polyfill; use native `BarcodeDetector` only on Android.
7. **Connector & Media Compliance (`C8`, `C9`, `C19`):** Authenticated Discogs API + CC0 monthly dumps + link-out only (zero HTML scraping). iTunes 30-second previews must be `NetworkOnly` with `iTunes` badge + `"provided courtesy of iTunes"`. Stores returning `403`/`429`/`404` move to `blocked` / link-out.
8. **Security & Privacy (`C10`):** Zero accounts, zero PII, local-only Dexie storage, strict CSP, Turnstile verification on `/api/identify` and `/api/search`, SSRF-allowlisted `/api/img` proxy.
9. **Truthful Fixtures (`C16`):** Demo barcode (`5060162575605`) must remain explicitly labeled `"Demo barcode"` and display the graceful no-match state unless demo mode is explicitly requested.
