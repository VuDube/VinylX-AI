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

## Entry #003 — 2026-12-18 — Deep Forensic Audit, Hardening & Production-Readiness Remediation
- **Demo Fixtures & Optional Capabilities (User-Confirmed):**
  - Removed all synthetic runtime demo fixtures (`?demo=1`, `buildDemoFixtureListings`, `Demo breakdown fixture`, `SEED_POPULAR_CATALOG`) from `worker/` and `src/`. Retained ONLY the labeled `"Demo barcode (5060162575605)"` graceful zero-match path (`C16`).
  - Wired optional adapters cleanly gated and default-OFF (`voice` via `@cf/openai/whisper-large-v3-turbo`, `ebay` OAuth Browse, `browserRun`, and `push` VAPID Web Push) exposed via `GET /api/health` capabilities flags.
  - Preserved `<CREATE_VIA_DASHBOARD_RUNBOOK_STEP_3>` and `<github-owner>` placeholders in `wrangler.jsonc`.
- **Single-Source Config, Security & Performance Fixes:**
  - Consolidated `config/stores.yaml`, `config/forwarders.yaml`, and `config/tax.yaml` -> `shared/config-bundle.json` + `shared/config.ts` via `scripts/sync-config.mjs` (`12` real stores verified).
  - Enforced strict 4-host `/api/img` allowlist + explicit IPv4/IPv6 loopback/link-local/RFC1918 SSRF blocks (`isPrivateOrLoopbackHost`), 7-day Cache API caching, SHA-256 daily `coarseIpHash` (no raw IP stored), strict Zod validation (`audio_b64`, manifests, shards, push subscriptions), `Content-Security-Policy` + security headers on `worker/index.ts`, `public/_headers`, and `server.ts`, plus Workers AI JSON Schema `response_format` + AI Gateway `cacheTtl: 86400` + actual neuron accounting.
  - Refactored all source modules (`Results.tsx` -> 294 lines, `worker/lib/ai.ts` -> 274 lines) under `<= 300` lines/file, centralized all UI strings in `src/copy.ts` enforced by `scripts/copy-audit.mjs`, and fixed `WCAG 2.5.3` / `WCAG 4.1.2` / `>= 44x44px` hit targets surfaced by `@axe-core/playwright`.
  - Fixed `NODE_ENV=production` in `package.json` build script and configured Rolldown function `manualChunks` + font `<link rel="preload">` tags; measured initial JS bundle at **149.18 KB gzip** (`152,760` bytes <= 170 KB budget).
- **Verified Checks (Observed Run Output):**
  - `npm run audit:config`: PASSED
  - `npm run audit:secrets`: PASSED
  - `npm run audit:copy`: PASSED
  - `npm run typecheck` (`tsc --noEmit`): PASSED (side-by-side `@typescript/typescript6` + `@typescript/native`)
  - `npm run lint` (`eslint .`): PASSED (0 errors, 0 warnings)
  - `npm run format:check`: PASSED
  - `npm test` (`vitest run`): **8/8 files, 36/36 tests PASSED**
  - `PLAYWRIGHT_NO_SERVER=1 npx playwright test --project=chromium`: **17/17 tests PASSED** (`fixture`, `scan`, `search`, `preview`, `offline`, 6-viewport `responsive`, `a11y` `@axe-core/playwright`)
  - Live `curl` probes against `http://127.0.0.1:3000`: verified `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `Cross-Origin-Opener-Policy: same-origin`, `403` SSRF rejections (`169.254.169.254`, `127.0.0.1`, `evil.example.com`), `403` Turnstile fail-closed, `503` disabled voice endpoint, `200` `/api/fx` (`ECB · Frankfurter`), and `200` C16 Demo barcode SSE zero-match.
- **Not Run (Environment Scope):**
  - `Playwright WebKit (iPhone 14)`: `NOT RUN — webkit binary not present in container (/ms-playwright contains chromium_headless_shell-1247 only; runs in GitHub Actions CI)`.
  - `Cloudflare Workers / GitHub Actions remote deploy & Lighthouse CI`: `NOT RUN — requires owner Cloudflare account, KV namespace ID, and GitHub repository dashboard linking`.

## Entry #004 — 2026-12-18 — End-to-End Adapter Wiring, OCR/ZXing Fallbacks & Lighthouse CI Verification
- **Gap Closures Completed:**
  - `worker/routes/search.ts`: Wired `applySpotRefreshToListings` (`spotRefreshWithBrowserRun` + `convertToZar` + `landedCost` recalculation & re-sort) gated behind `ENABLE_BROWSER_RUN === 'true'` and request subrequest budgets; unit-tested in `tests/connectors.policy.test.ts` (zero fetches when disabled, live recalculation + re-sort when enabled).
  - `src/components/PhotoCropModal.tsx` & `src/App.tsx`: Wired `extractSleeveTextOcr` (`tesseract.js`) with a bounded 1200ms timeout and cleanup into `PhotoCropModal`, forwarding `ocrHint` as `text` into `POST /api/identify` (`kind: 'photo'`).
  - `src/lib/barcode.ts`: Extracted `decodeWithZxingBrowser` so `@zxing/browser` pure-JS `BrowserMultiFormatReader` fallback runs whenever `barcode-detector` throws OR returns no valid barcode hit.
  - `vite.config.ts`: Added `react-router`, `@tanstack/react-query`, `dexie`, `zustand`, `barcode-detector`, `@zxing/browser`, and `tesseract.js` to `optimizeDeps.include` so lazy imports cannot trigger runtime dep-cache re-bundling when `DISABLE_HMR=true`.
  - `src/pages/Results.tsx`: Trimmed formatting to `298` lines so all files across `src/`, `worker/`, and `shared/` are strictly `<= 300` lines.
  - `server.ts`, `src/lib/store.ts`, `src/main.tsx` (Live Preview Iframe Sad-Face Fix): Identified root cause of AI Studio preview panel showing blocked sad-face page (`chrome-error://chromewebdata/`): `server.ts` inherited `frame-ancestors 'none'` and `Cross-Origin-Opener-Policy: same-origin` from standalone Cloudflare Worker CSP constants on both dev and preview builds. Updated `server.ts` to permit `frame-ancestors 'self' https: http://localhost:* http://127.0.0.1:*` and `Cross-Origin-Opener-Policy: same-origin-allow-popups` (plus dev WebSocket `connect-src` and plain-HTTP `upgrade-insecure-requests` stripping), while preserving strict `frame-ancestors 'none'` in `public/_headers` and `worker/lib/security.ts` for Cloudflare Workers production deployment. Wrapped `localStorage` access in `safeLocalStorage` and `registerSW` error callback for restricted iframe sandboxes.
- **Final Verified Checks:**
  - `npm run sync:config`, `audit:config`, `audit:secrets`, `audit:copy`, `typecheck`, `lint`, `format:check`: **PASSED** (0 errors, 0 warnings).
  - `npm test` (`vitest run`): **8/8 files, 37/37 tests PASSED**.
  - `npm run build`: **151.32 KB** initial JS gzip (`<= 170 KB`), `inter-latin-400` + `playfair-display-latin-700` `.woff2` `<link rel="preload">` tags verified in `dist/index.html`, Workbox precache `64` entries.
  - `PLAYWRIGHT_NO_SERVER=1 npx playwright test --project=chromium`: **18/18 tests PASSED** (including cross-origin preview iframe rendering with zero console/page errors).
  - `npx @lhci/cli collect --staticDistDir=./dist` + `assert`: **PASSED** (`Performance: 0.98`, `Accessibility: 1.00`, `Best Practices: 0.96`, `SEO: 1.00`).
- **Not Run (Environment Scope):**
  - `Playwright WebKit (iPhone 14)`: `NOT RUN — webkit binary not present in container (/ms-playwright contains chromium_headless_shell-1247 only; configured for CI)`.
  - `Cloudflare Workers / GitHub Actions remote deployment`: `NOT RUN — requires owner Cloudflare account, KV namespace ID, and GitHub repository dashboard linking`.
