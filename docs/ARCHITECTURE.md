# VinylX-AI Architecture

## Overview

VinylX-AI uses a two-plane zero-cost architecture:
1. **Serving & Interactive Edge Plane:** One Cloudflare Worker (`vinylx-ai`) with Workers Static Assets (`./dist`), Hono 5 API routes (`/api/*`), Workers AI via AI Gateway, Turnstile protection, and one KV namespace (`VINYLX_CACHE`).
2. **Async Batch & Sharded Data Plane:** Public GitHub Actions workflows running scheduled jobs (`fx-daily`, `stores-sync`, `discogs-dumps-monthly`) and on-demand `repository_dispatch` jobs (`deep-scan`), publishing bounded JSON shards (<=20 MB) to GitHub Releases + jsDelivr and ephemeral scan/FX payloads to the pruned orphan `gh-data` branch.

*(In local AI Studio preview, `server.ts` mounts Vite middleware alongside an Express bridge that forwards `/api/*` directly into `workerApp.fetch` with an in-memory KV adapter and optional server-side Gemini `@google/genai` resolution.)*

## Request Flow

```
Browser / PWA (React 19 + ZXing + Tesseract + Dexie + MiniSearch Worker)
  │
  ├── Client-first identification (EAN/UPC check-digit or OCR text extraction)
  │
  ├── POST /api/identify (with Turnstile token)
  │     └── Cache API -> KV fingerprint cache -> Workers AI (Qwen3 / Llama 4 Scout)
  │           -> MusicBrainz (1 req/s) + Discogs API -> Canonical Vinyl Fingerprint
  │
  ├── GET /api/search (SSE progressive stream)
  │     ├── Immediate: Local/SA store lookup + Discogs marketplace + iTunes 30s preview
  │     ├── Guard: Vinyl-only filter + Goldmine normalization + pure TS LandedCost (ZAR)
  │     └── Optional: dispatch GitHub Actions `deep-scan` (if budget permits)
  │
  └── GET /api/img?u=... (SSRF-allowlisted cover-art proxy, <=2 MB, 7-day cache)
```

## Pure Domain Core (`shared/`)

- `shared/landed-cost.ts`: Single source of truth for ZAR door-to-door calculations (`local`, `de_minimis <= R500`, `standard > R500`). Rounding (`r2`) occurs strictly on returned fields.
- `shared/grades.ts`: Goldmine normalization (`M`, `NM`, `VG+`, `VG`, `G+`, `G`, `F`, `P`) with conflict detection when opened/played copies claim `Mint`.
- `shared/matching.ts`: Deterministic pressing score (`100` barcode exact, `80` catalog exact, fuzzy threshold `>= 70`) and hard exclusion of non-vinyl formats (`CD`, `CDr`, `digital`, `DVD`, `cassette`).

## Storage & Caching Tiers

1. **Browser (Dexie + Cache API via Workbox):** Saved crates, restock alerts, popular offline catalog shard, static shell assets, cover-art proxy cache (`StaleWhileRevalidate`). Apple/iTunes audio previews are strictly `NetworkOnly`.
2. **Worker Cache API (`caches.default`):** Primary hot cache for search results (15 min), fingerprints (24 h), FX (24 h), and proxied cover art (7 d). Does **not** count against KV writes.
3. **Workers KV (`VINYLX_CACHE`):** Reserved for coarse quota counters, rate-limit timestamps, daily FX (`fx:latest`), deep-scan job state, and high-value cached fingerprints.
