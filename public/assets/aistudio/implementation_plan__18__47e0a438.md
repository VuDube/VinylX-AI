# VinylX-AI — Production Readiness & Compliance Upgrade Plan

Deliver a 100% directive-compliant, zero-mock, dark-gold editorial vinyl search and South African landed-cost platform deployed on a single Cloudflare Worker with GitHub Actions data shards, hardened security controls, cleanly gated optional integrations, and full end-to-end verification.

---

## User Review & Critical Decisions

> [!IMPORTANT] The three foundational product decisions confirmed during review take highest precedence and govern every phase below.

- **Confirmed Decision 1 — Demo Fixtures & Zero-Mock Runtime**: Keep the labeled `"Demo barcode"` (`5060162575605`) graceful no-match verification path in the scanner overlay, and completely remove all synthetic listing previews, sample storefront results, and fallback mock listings from live search and UI screens. All test fixtures will exist strictly inside automated test suites.
- **Confirmed Decision 2 — Optional Capabilities Safely Flagged**: Wire real, production-grade adapters for Voice search (`whisper-large-v3-turbo`), eBay Browse OAuth discovery, Browser Run spot-refresh, and Web Push restock alerts — all default **OFF** and cleanly gated by environment configuration flags so the zero-card core runs safely without paid dependencies.
- **Confirmed Decision 3 — Safe Deployment Placeholders**: Keep repository owner and KV namespace ID placeholders intact in Worker configuration until your live GitHub repository and Cloudflare dashboard IDs are provisioned.

---

## 1. Overview & Core Concept

- **What It Does**: VinylX-AI turns text queries, natural-language descriptions, physical barcodes, sleeve/label photos, and optional short voice clips into verified, exact-pressing vinyl listings across local South African and international record stores, calculating a deterministic door-to-door ZAR landed cost (item price, international or forwarder freight, South African customs valuation, 15% import VAT, ≤R500 de-minimis rules, and courier clearance estimates).
- **Target Audience & Persona**: South African vinyl collectors, DJs, and first-time record buyers on mobile phones in record shops or desktop setups at home who want transparent, all-in ZAR pricing without surprise customs bills or confusing CD/digital listings mixed into results.
- **Key Value**: Eliminates hidden shipping shock, filters out non-vinyl formats automatically, normalizes seller condition grades into plain English, works offline for saved crates and popular pressings, and strictly keeps all backend infrastructure invisible in user-facing copy.

---

## 2. User Experience & Visual Design

- **Key User Flows**:
  1. **Search & Identify**: From the minimalist dark-gold hero screen, buyers type an album/catalog number/natural description, tap the camera button to scan a barcode (`@zxing/browser` cross-browser primary path with Android hardware fast-path) or photograph a record sleeve/label, upload a sleeve photo, or record an optional short voice query (when enabled). An edge Turnstile challenge runs silently (`interaction-only`) when configured before dispatching identification.
  2. **Graceful Demo No-Match Flow**: Inside the full-screen scanner, choosing the explicitly labeled `"Demo barcode"` (`5060162575605`) exercises barcode validation and routes to a calm, honest no-match empty state with Clear Filters and Save Restock Alert actions — zero fabricated listings.
  3. **Live Progressive Results & Filtering**: Verified listings stream in progressively sorted by lowest total ZAR to your door. A sticky filter bar locks Vinyl Only ON, filters by Goldmine grade floor, in-stock status, and South African shipping availability, and relegates CDs/digital/sold-out matches into a collapsed explanation accordion.
  4. **Interactive Landed-Cost Receipt & Forwarder Switcher**: Selecting any listing opens a spring-animated bottom sheet (mobile) or side drawer (desktop) with swipe-to-dismiss, focus trapping, Escape/return-focus handling, exact line-by-line ZAR breakdown, FX rate date/source attribution, mandatory SARS estimate disclaimer, and one-tap parcel-forwarding hub comparison.
  5. **Audio Preview, Saved Crate & Offline Mode**: Release pages stream 30-second previews (never cached offline) alongside the required `"provided courtesy of iTunes"` attribution badge. Collectors save pressings and set price alerts locally in IndexedDB, browse the cached popular pressing catalog offline, and tune VAT/duty/clearance/city preferences in Settings.
- **Visual Identity & Theme**:
  - *Aesthetic Direction*: Dark-gold collector editorial — tactile warmth inspired by audiophile sleeves paired with crisp financial clarity.
  - *Color Palette & Mood*: Deep charcoal surface (`#1A1A1A` via `--background`), elevated dark slate cards (`#252422` via `--card`), warm ivory typography (`#F1EEE7` via `--foreground`), muted stone metadata (`#A39E94` via `--muted-foreground`), brushed antique gold primary accents (`#D1A84B` via `--primary`), trust emerald badges for local/direct shipping (`#00A76C` via `--trust`), and crimson warnings for blocked destinations (`#E6443D` via `--destructive`).
  - *Typography & Hierarchy*: Self-hosted `Playfair Display` display headlines (`clamp(2.25rem, 6vw, 4.5rem)` with preloaded display face), `Inter` clean body/navigation text, and strict `tabular-nums` monospace lining for all prices, exchange rates, catalog codes, and breakdowns.
  - *Component Styling & Layout*: Flat elevated cards with subtle 1px translucent borders, pure CSS spinning vinyl groove emblem, peeking record sleeve micro-interaction on card hover, 56px universal command search bar, 5-tab thumb-zone mobile bottom dock with elevated scan button, and full responsive density from 320px phones up to 1920px ultrawide screens with ≥44px touch targets throughout.
- **Interactive Feedback & Motion**:
  - Exact-dimension card skeletons preventing layout shift (`CLS <= 0.1`), 240ms slide-over receipt sheets supporting touch swipe dismissal, discreet gold/emerald toasts, offline preview banner, and full `prefers-reduced-motion` support disabling disc rotation, scanner pulses, and spring transitions.

---

## 3. Key Product Decisions & Trade-Offs

- **Single-Source Configuration & Dual-Plane Data Loading**:
  - *Chosen Approach*: Consolidate store registries, parcel-forwarding hub tables, packed weights, and South African tax constants into normalized shared configuration bundles read by both edge connectors and UI calculators, while wiring the manifest resolver and version-pinned shard fetcher directly into live search.
  - *Why*: Eliminates duplicated hardcoded rates across UI modals and edge routes so updating tax or hub pricing propagates deterministically everywhere, and ensures search leverages pre-indexed shards before opening concurrent live store probes.
  - *Alternatives Considered*: Keeping inline arrays inside components and connectors risks numeric drift and fails strict configuration hygiene checks.
- **Strict Modularization & Initial Bundle Diet (≤170 KB gzip)**:
  - *Chosen Approach*: Split oversized route/connector/page modules into crisp, focused components below 300 lines each, self-host font faces with display preloading, isolate search indexing inside a dedicated Web Worker, and lazy-load heavy OCR/scanner/route modules on demand.
  - *Why*: Guarantees fast initial mobile paint (`LCP <= 2.5s`, `TBT <= 200ms`, Lighthouse Performance/A11y ≥ 0.95) while preserving clean TypeScript strictness and maintainability.
  - *Alternatives Considered*: Eager-bundling scanner and font packages in the entry chunk pushed the bundle above 215 KB gzip.
- **Gated Optional Integrations Over Silent Stubs**:
  - *Chosen Approach*: Implement real production-compatible adapters for Voice Whisper transcription, eBay Browse OAuth token exchange + search, Browser Run spot-refresh, and Web Push notification registration, each strictly inactive unless its feature flag/secret is configured.
  - *Why*: Satisfies every capability in the master specification without introducing paid dependencies, dummy responses, or runtime errors on zero-cost tiers.
  - *Alternatives Considered*: Leaving placeholder stubs violates the zero-mock guarantee; enabling them unconditionally breaks zero-card quota safety.
- **Local-First Persistence & Privacy-Preserving Edge Quotas**:
  - *Chosen Approach*: Store saved crates, alerts, preferences, and synced popular index shards locally in browser IndexedDB (Dexie), while using Edge Cache API as the primary hot cache and batched KV counters strictly governed below 1,000 daily writes and 10,000 daily AI neurons with hashed coarse IP keys.
  - *Why*: Zero user PII touches the server, South African privacy compliance stays straightforward with zero accounts required, and free-tier quotas remain resilient under burst traffic.

---

## 4. Technical Architecture & Data Strategy

### Architecture & Component Diagram

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ CLIENT PWA (React 19 · Static Assets · Offline Shell + Dexie IndexedDB)      │
│  ┌─────────────┐ ┌──────────────┐ ┌────────────────┐ ┌────────────────────┐  │
│  │ Search Bar  │ │ Barcode/OCR  │ │ Results +      │ │ Landed Cost Sheet  │  │
│  │ Text/Voice* │ │ Camera Modal │ │ Filter + Audio │ │ & Forwarder Modal  │  │
│  └──────┬──────┘ └──────┬───────┘ └───────┬────────┘ └─────────┬──────────┘  │
│         │               │                 │                    │             │
│  ┌──────▼───────────────▼─────────────────▼────────────────────▼──────────┐  │
│  │ Service Worker · MiniSearch Web Worker · Turnstile Widget · Prefs Store│  │
│  └──────────────────────────────────┬─────────────────────────────────────┘  │
└─────────────────────────────────────┼────────────────────────────────────────┘
                                      │ HTTPS (/api/* + SSE Stream)
┌─────────────────────────────────────▼────────────────────────────────────────┐
│ EDGE API WORKER (Hono Router · Subrequest Cap ≤50 · Outbound Pool ≤6)        │
│  ┌─────────────────┐  ┌──────────────────┐  ┌─────────────────────────────┐  │
│  │ Quota & Neuron  │  │ Turnstile Verify │  │ Pure Landed-Cost & Matching │  │
│  │ Governor (KV)   │  │ + Zod Strict I/O │  │ Deterministic Engine (ZAR)  │  │
│  └────────┬────────┘  └────────┬─────────┘  └──────────────┬──────────────┘  │
│           │                    │                           │                 │
│  ┌────────▼────────────────────▼───────────────────────────▼──────────────┐  │
│  │ Resolution & Listing Fan-Out Pipeline                                  │  │
│  │  • Edge Cache API + Manifest Resolver + Pinned Catalog Shards          │  │
│  │  • Workers AI (Text / Vision / Auditor JSON Schema + Voice*)           │  │
│  │  • Connectors: MusicBrainz · Cover Art · iTunes · Discogs · FX Chain   │  │
│  │  • Store Probes (Shopify/Woo/Link-Out) + eBay* + Browser Spot-Refresh* │  │
│  │  • Deep-Scan Job Dispatch & Polling · Web Push Alert Adapter*          │  │
│  └────────┬────────────────────────────────────────────────┬──────────────┘  │
└───────────┼────────────────────────────────────────────────┼─────────────────┘
            ▼                                                ▼
┌───────────────────────────────┐        ┌─────────────────────────────────────┐
│ EDGE STORES & GATEWAY         │        │ SCHEDULED BACKGROUND PIPELINES      │
│ • KV Cache & Budget Counters  │        │ • Daily FX Sync & Nightly Shards    │
│ • Workers AI Gateway          │        │ • Monthly CC0 Discogs Release Index │
│ • Deep-Scan & Store Jobs      │        │ • Released Immutable Catalog Shards │
└───────────────────────────────┘        └─────────────────────────────────────┘
* Flagged optional capabilities: Voice Whisper, eBay Browse OAuth, Browser Run, Web Push
```

### Data Model & State
- **Pressing Fingerprint**: Canonical metadata (`artist`, `title`, `"Vinyl"` format lock, `press_year`, `label`, `catalog_no`, `barcode_ean`, release identifiers, confidence score, market ZAR range, non-cached iTunes preview stream URL, and proxied cover artwork URL).
- **Verified Listing & Exclusion Bucket**: Store identity, country, normalized Goldmine grade with automatic flag downgrades (`Opened Mint -> NM`, `EX -> VG+`), stock/shipping policy (`local`, `direct`, `forwarder`, `unknown`, `blocked`), deterministic ZAR landed receipt (`standard`, `de_minimis`, or `local`), match score (`>= 70`), and separate excluded reasons for CD/digital/sold-out items.
- **Deterministic Money & FX Ledger**: Live FX rate snapshots refreshed via daily cron and on-miss fallback chain (`Frankfurter -> ExchangeRate-API -> Currency CDN`), driving pure TypeScript ZAR tax calculations before display conversion into ZAR/USD/EUR/GBP/AUD.
- **Local Browser Vault**: Persistent IndexedDB collections for Saved Crates (target ZAR caps), Restock Alerts, Recent Checks, and dynamically synced Offline Popular Pressings indexed in a Web Worker.

### Interactive Component & State Mapping
- **Search & Identification Flow**: Submitting text, barcode, cropped photo, or gated voice audio requests a fresh Turnstile token (resetting the widget afterward), posts strictly validated payloads to the identification route, receives a cached or AI-extracted + MusicBrainz/Discogs-enriched fingerprint, triggers SSE progressive search streaming across cached shards + ≤6-concurrent live store probes + Discogs/eBay connectors, and optionally kicks off a rate-limited background deep scan if live results are empty.
- **AI Auditor Integrity Pass**: Candidate marketplace listings with ambiguous titles or formats pass through a lightweight schema-enforced AI auditor verdict (`accept` / `flag` / `reject`) governed by the daily neuron budget, without ever delegating arithmetic or grading math to a language model.
- **Offline Index Hydration & Reactivity**: App boot loads cached FX rates, refreshes dynamic popular pressing shards when online without hardcoding synthetic records, seeds the MiniSearch Web Worker, and toggles reactive offline UI indicators cleanly whenever connectivity drops or preview mode is toggled.

### Security, Privacy & Quality Gates
- **Strict Boundary Protection & Zero Secret Exposure**: All API payloads reject unknown fields via strict schemas; private keys exist solely in server secrets; rate-limit keys hash client IP addresses (`SHA-256` coarse digest) rather than persisting raw IPs; and static/dynamic responses emit strict Content-Security-Policy, `nosniff`, and framing headers.
- **SSRF, Proxy & Legal Safeguards**: Image proxying strictly validates `https:`, enforces an exact origin host allowlist, rejects private/loopback IP literals and unsafe redirects, bounds payload size to ≤2 MB images, and uses Edge Cache to stay within subrequest caps. Audio previews stream strictly `NetworkOnly` alongside visible iTunes attribution, and all customs/tax totals display mandatory SARS estimate disclaimers.
- **Automated Quality & End-to-End Verification**: Upgraded tooling adds strict ESLint + Prettier checks, enforced copy-hygiene scans preventing technical jargon in UI copy, budget/policy unit tests (including FX fallback chain and manifest resolution), full Chromium + WebKit Playwright E2E coverage across 320px–1920px viewports (`axe-core` WCAG 2.2 AA zero serious violations, offline mode, barcode polyfill, iTunes attribution, receipt golden math, CSP headers), and Lighthouse mobile score gates (`>= 0.95` Performance & Accessibility).
