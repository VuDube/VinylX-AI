# VinylX-AI Engineering Journal (Append-Only)

## Entry #001 — 2026-12-17 — P0: Environment Reconnaissance & Fact Re-Verification
- **Phase Goal:** Establish repository structure, pin verified dependencies, and verify live §4.4 endpoints.
- **Binding Constraints:** C1 (single Worker), C2 (no R2/D1/Vectorize), C4 (free-tier budgets), C5 (pure TS money math), C6 (copy hygiene), C10 (server-side secrets), C15 (exact pins).
- **Re-Verification Results (§4.4):**
  - `node -v`: `v22.24.0`, `npm -v`: `10.9.9`
  - `vite-plugin-pwa@2.0.0` peerDependencies explicitly support `vite: ^8.0.0` (no Workbox postbuild fallback required).
  - Package versions confirmed on npm: `react-router@8.5.5`, `hono@5.0.3`, `zod@4.6.7`, `@zxing/browser@0.2.1`, `@zxing/library@0.23.0`, `barcode-detector@3.2.6`, `tesseract.js@7.0.0`, `dexie@4.4.7`, `idb-keyval@6.3.0`, `zustand@5.1.0`, `@tanstack/react-query@5.108.8`, `minisearch@7.2.0`, `fuse.js@7.5.0`, `vitest@5.1.2`, `saxes@6.0.0`, `yaml@2.9.1`, `@fontsource/inter@5.3.2`, `@fontsource/playfair-display@5.3.1`.
  - Live `https://api.frankfurter.dev/v1/latest?base=USD&symbols=ZAR` -> `200`, `{"amount":1.0,"base":"USD","date":"2026-12-17","rates":{"ZAR":17.6791}}`.
  - Live `https://itunes.apple.com/search?term=dave+lee&entity=album&limit=1&country=ZA` -> `200`, returned Dave Lee & The Sunburst Band collection JSON.
  - Live `https://api.discogs.com/releases/249504` (unauthenticated) -> `401` (confirms auth mandatory per C8).
- **Architecture Note (AI Studio Preview Bridge):** In addition to the Cloudflare Worker (`worker/index.ts`) and `wrangler.jsonc`, `server.ts` mounts Vite middleware on port 3000 and bridges `/api/*` directly into `workerApp.fetch` with local in-memory KV/Cache adapters and server-side `@google/genai` (`ai.interactions.create`) when `GEMINI_API_KEY` is provided.

## Entry #002 — 2026-12-17 — P1–P6: Full Core, Edge Router, Client PWA & Data Plane Verification
- **Domain & Golden Vectors:** `tests/landed-cost.golden.test.ts` verified V1 (`1653.52`), V2 (`1550.54`), V3 (`1727.73`), V4 (`910.00`), V5 (`771.00`) to the exact cent with FX `17.6791`, plus de minimis (`<= R500`) and local-SA boundaries.
- **Compliance & Guards:**
  - `tests/ean.test.ts`: EAN-13/UPC-A/EAN-8 check-digit verification + invalid rejection passed.
  - `tests/grades.test.ts`: Goldmine normalization (`M`, `NM`, `VG+`, `VG`, `EX->VG+`, opened+played `M` downgrade flag, unknown `null`) passed.
  - `tests/matching.test.ts`: Score `100`/`80`/`60+`, `>=70` display floor, and hard CD/CDr/digital/cassette/DVD exclusions passed.
  - `tests/quota.budget.test.ts`: Subrequest `45` soft stop / `50` hard cap, semaphore pool `6`, KV `950/1000` cache-only fallback, AI neuron `9500/10000` ceiling, deep-scan `50/day` global & `3/IP/day` limits passed.
  - `tests/connectors.policy.test.ts`: SSRF host allowlist regex fixed for multi-label `*.archive.org` subdomains (`ia800100.us.archive.org`), non-HTTPS/off-allowlist rejection verified, and `403`/`429` store blocking verified.
  - `tests/workbox.config.test.ts`: Verified Workbox `NetworkOnly` for Apple/iTunes audio (`C9`) and PWA manifest `any` + `maskable` icons (`C12`).
  - `tests/scripts.data-plane.test.ts`: Caught and fixed `saxes` `closetag` argument (`tag.name` vs string) in `scripts/discogs-dumps.mjs`; verified vinyl-only XML parsing and `<= 20 MB` jsDelivr shard limits.
- **Audits & Typecheck:** `config-audit.mjs` PASSED, `secret-scan.mjs` PASSED, `copy-audit.mjs` PASSED, `tsc --noEmit` PASSED.
- **Live Dev Smoke (`http://localhost:3000`):**
  - `GET /api/health` -> `200` `{ok:true, version:"1.0.0"}`
  - `GET /api/fx` -> `200` `USD: 17.6791`, `ECB · Frankfurter`
  - `GET /saved` -> `200` SPA HTML
  - `POST /api/identify` (`5060162575605`) -> `200` `noMatch:true, isDemoFixture:true` (C16)
  - `GET /api/search?q=Dave%20Lee&demo=1` -> SSE stream emitted `fingerprint`, 3 vinyl listings (`1653.52`, `1550.54`, `910`), 1 `excluded` CD listing, `done`
  - `GET /api/img?u=https://evil.example.com/x.jpg` -> `403` SSRF blocked
- **Not Run (Environment Scope):** Cloudflare Dashboard remote deployment (`wrangler deploy`), GitHub remote `workflow_dispatch` live execution, and Playwright E2E/Lighthouse CI runs require external browser/Cloudflare/GitHub credentials.
