# VinylX-AI Security, Legal & Compliance Posture

## 1. South African Import Tax & SARS Basis

- **Pure Deterministic Calculation (`shared/landed-cost.ts`):** All ZAR landed-cost figures are computed strictly in TypeScript (`float64` intermediates, half-up rounding only on returned display fields). AI models never calculate currency conversions, duties, or VAT.
- **Regimes Implemented:**
  - **Local SA Seller:** Item price + domestic courier (`Pudo` / `Courier Guy` configurable defaults); `R0` import duty, `R0` import VAT, `R0` clearance fee.
  - **Standard Import (`customs > R500`):** Vinyl LP tariff default `0%` (`HS 8523.80`), configurable optional `5%` conservative duty buffer, `10%` Added Tax Value uplift outside SACU (`ATV = customs * 1.10 + duty`), `15%` import VAT on `ATV`, plus configurable courier clearance buffer (`R150` default).
  - **De Minimis (`customs <= R500`):** Simplified `20%` flat duty + `15%` VAT estimate aligned with SARS September 2024 / 2026 rules.
- **Mandatory Disclosure (C14):** Rendered in both the itemized `ReceiptSheet` and global `Footer`:
  > *"All import tax and shipping figures are estimates for comparison. Final duties and VAT are confirmed by customs upon arrival in South Africa."*

## 2. Apple / iTunes Media Terms (C9)

- 30-second audio previews play strictly via `<audio>` streaming (`NetworkOnly` rule enforced in Workbox and verified by `tests/workbox.config.test.ts`).
- `PreviewPlayer` displays the `iTunes` badge and `"provided courtesy of iTunes"` alongside every active preview.
- iTunes artwork URLs are never used outside iTunes-attributed release context.

## 3. Marketplace & Storefront ToS Boundaries (C8, C19)

- **Discogs:** Authenticated REST API + CC0 monthly bulk data dumps + external link-out only. Zero HTML scraping of `discogs.com/sell` or seller pages.
- **Public Storefronts:** `detect-platform.mjs` verifies `robots.txt` and probes public `/products.json` or `/wp-json/wc/store/v1/products` endpoints cleanly. Any `403`, `429`, or `404` flips the store to `blocked` / link-out only.

## 4. Privacy (POPIA / GDPR)

- VinylX-AI requires **no user accounts** and collects **no PII**.
- Saved crates, restock alerts, recently checked records, and delivery/tax preferences live strictly on the user's browser (`IndexedDB` via Dexie and `localStorage`).
- Server-side logs do not persist user search queries linked to IP addresses beyond ephemeral coarse per-day IP rate hashes.

## 5. Edge Security & SSRF Protection

- Strict Content Security Policy (`public/_headers` + Worker response headers) restricts `script-src`, `frame-src`, `connect-src`, `img-src`, and `media-src`.
- `/api/img` enforces `https:` only, exact host allowlist (`coverartarchive.org`, `*.archive.org`, `i.discogs.com`, `*.mzstatic.com`), manual redirect rejection against off-allowlist targets, `<= 2 MB` payload limit, and `image/*` content-type validation.
- Secrets reside exclusively in Cloudflare Worker Secrets and GitHub Actions Secrets (`scripts/secret-scan.mjs` enforces zero leaked patterns in CI).
