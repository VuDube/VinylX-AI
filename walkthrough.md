# VinylX-AI — Audit, Hardening & Verification Walkthrough

## 1. Architecture & Product Remediation Summary

1. **Single-Source Configuration & Data Plane**
   - `config/stores.yaml`, `config/forwarders.yaml`, and `config/tax.yaml` compile into `shared/config-bundle.json` and typed `shared/config.ts` via `scripts/sync-config.mjs` (enforced by `scripts/config-audit.mjs`).
   - Replaced client-side hardcoded popular catalog arrays with `GET /api/shard/popular` synced into Dexie (`syncPopularCatalogFromShard()`), backed by `worker/lib/manifest.ts` (Zod-validated `ManifestSchema`, jsDelivr CDN primary + `raw.githubusercontent.com` fallback, 15m manifest cache, 24h popular shard cache).
   - Wired optional capabilities cleanly behind default-OFF config flags: Whisper voice search (`ENABLE_VOICE_SEARCH`), eBay Buy Browse OAuth (`EBAY_CLIENT_ID`/`EBAY_CLIENT_SECRET`), Browser Rendering (`ENABLE_BROWSER_RUN`), and VAPID Web Push (`ENABLE_WEB_PUSH`).

2. **Graceful Demo Boundary (Zero Fake Runtime Data)**
   - Removed `?demo=1`, `buildDemoFixtureListings`, `Demo breakdown fixture`, and hardcoded demo catalog arrays from production runtime (`worker/` and `src/`).
   - Retained solely the explicitly labeled `Demo barcode (5060162575605)` flow returning a structured C16 zero-match response (`noMatch: true, isDemoFixture: true`) and an empty-state Alert CTA.

3. **Frontend UX, Accessibility & Bundle Optimization**
   - Centralized 100% of visible UI text, ARIA labels, iTunes C9 attribution, and SARS C14 disclaimer into `src/copy.ts` (enforced by `scripts/copy-audit.mjs`).
   - Modularized `src/pages/Results.tsx` (`298` lines) and `worker/lib/ai.ts` (`281` lines) so every source file under `src/`, `worker/`, and `shared/` is strictly `<= 300` lines.
   - Wired bounded client-side sleeve OCR (`extractSleeveTextOcr` -> `PhotoCropModal` -> `App.tsx` `identifyRecord` `text` hint), unconditional `@zxing/browser` fallback on barcode misses (`src/lib/barcode.ts`), and `ENABLE_BROWSER_RUN`-gated search spot refresh (`applySpotRefreshToListings` in `worker/routes/search.ts`).
   - Remediated `@axe-core/playwright` WCAG violations (`label-content-name-mismatch` in `Header.tsx`, `<input type="file">` missing `aria-label` in `SearchBar.tsx` and `ScannerOverlay.tsx`), enforced `>= 44x44px` hit targets across all 6 tested viewports, and eager-loaded `Saved` & `Settings` routes for seamless offline transitions.
   - Configured Rolldown function `manualChunks`, forced `NODE_ENV=production` in `npm run build`, and injected font `<link rel="preload" as="font" crossorigin>` tags for Playfair Display 700 and Inter 400. Measured initial JS payload at **151.32 KB gzip** (`<= 170 KB` budget).

---

# Security Summary

- **SSRF & Open Proxy Prevention (`worker/routes/img.ts`, `worker/lib/security.ts`, `worker/connectors/shopify.ts`):**
  - Enforced strict HTTPS + 4-domain allowlist (`coverartarchive.org`, `*.archive.org`, `i.discogs.com`, `*.mzstatic.com`) alongside explicit `isPrivateOrLoopbackHost` rejection for RFC1918 IPv4 (`10/8`, `172.16/12`, `192.168/16`), loopback (`127/8`, `::1`, `localhost`), link-local / cloud metadata (`169.254.169.254`, `fe80::`), CGNAT (`100.64/10`), and numeric/hex IP literals.
  - Checked Shopify product image URLs via `isAllowedImageHost` before generating proxy URLs.
- **Anti-Bot & Abuse Controls (`worker/lib/turnstile.ts`, `worker/routes/identify.ts`):**
  - Verified Cloudflare Turnstile server-side with both `outcome.success === true` and `outcome.action === expectedAction` checks (plus explicit `force-fail` rejection).
  - Enforced strict Zod input validation (`IdentifyRequest`, `PushSubscribeSchema`, `ManifestSchema`, `ShardRecordSchema`) with 400/403/503 fail-closed responses.
- **PII & IP Privacy (`worker/lib/security.ts`, `worker/routes/dispatch.ts`):**
  - Replaced raw client IP usage with salted daily `coarseIpHash` (`SHA-256` 16-char hex digest over `vinylx-ip:<UTC-day>:<ip>`) for deep-scan per-IP rate limiting.
- **Transport, CSP & Secret Hygiene (`public/_headers`, `worker/index.ts`, `server.ts`):**
  - Applied `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(self), microphone=(self), geolocation=()`, and `Cross-Origin-Opener-Policy: same-origin` on standalone Cloudflare Worker builds (`public/_headers`, `worker/lib/security.ts`), while configuring `server.ts` preview responses to permit AI Studio iframe embedding (`frame-ancestors 'self' https: http://localhost:* http://127.0.0.1:*` + `same-origin-allow-popups`) so the live preview panel renders without blocked-frame errors.
  - Audited repository via `scripts/secret-scan.mjs` confirming zero committed API keys, tokens, or `.dev.vars`.

## PoC Verification

All checks below ran cleanly against the workspace and live server on `http://127.0.0.1:3000`:

1. **Live HTTP Security & API Probes (`curl`):**
   - `GET /` & `HEAD /` headers: verified `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `Cross-Origin-Opener-Policy: same-origin-allow-popups`, `Referrer-Policy: strict-origin-when-cross-origin`, and iframe-compatible `frame-ancestors`.
   - `GET /api/img?u=https://169.254.169.254/latest/meta-data` -> `HTTP 403` (blocked).
   - `GET /api/img?u=http://127.0.0.1:3000/` -> `HTTP 403` (blocked).
   - `GET /api/img?u=https://evil.example.com/a.jpg` -> `HTTP 403` (blocked).
   - `POST /api/identify` (`turnstile_token: "force-fail"`) -> `HTTP 403` `{"error":"Busy right now — try again in a few seconds."}`.
   - `POST /api/identify` (`kind: "voice"` while disabled) -> `HTTP 503` `{"error":"Voice search is disabled on this server."}`.
   - `POST /api/identify` + `GET /api/search?fp=fp:ean:5060162575605` -> `200` `isDemoFixture: true, noMatch: true` -> SSE emits `fingerprint`, `progress`, and `done {"total":0,"hidden":0}`.
   - `GET /api/fx` -> `200` live ECB Frankfurter rates (`base: "ZAR"`, `USD: 17.6791`, `stale: false`).

2. **Automated Audits, Unit Tests, Browser & Lighthouse Verification:**
   - `npm run audit:config`, `npm run audit:secrets`, `npm run audit:copy`: all **PASSED**.
   - `npm run typecheck` & `npm run lint` (`eslint .`) & `npm run format:check`: **PASSED** (0 errors, 0 warnings).
   - `npm test` (`vitest run`): **8/8 suites, 37/37 tests PASSED** (`landed-cost`, `ean`, `grades`, `matching`, `quota.budget`, `connectors.policy`, `scripts.data-plane`, `workbox.config`).
   - `PLAYWRIGHT_NO_SERVER=1 npx playwright test --project=chromium`: **18/18 E2E tests PASSED** (`fixture`, `scan`, `search`, `preview`, `offline`, 6-viewport `responsive` + `reducedMotion` + CSP header + cross-origin preview iframe rendering, `a11y` `@axe-core/playwright`).
   - `npx @lhci/cli collect --staticDistDir=./dist` + `assert`: **PASSED** (`Performance: 0.98`, `Accessibility: 1.00`, `Best Practices: 0.96`, `SEO: 1.00`).
   - `WebKit (iPhone 14)`: **NOT RUN** (WebKit browser binary not present in container; configured for CI).
   - **Cloudflare Workers / GitHub Actions remote deployment:** **NOT RUN** (requires owner's Cloudflare account, KV namespace ID, and GitHub repository connection).
