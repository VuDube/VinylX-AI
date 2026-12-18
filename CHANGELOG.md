# Changelog

All notable changes to VinylX-AI are documented in this file using [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) conventions.

## [1.0.0] - 2026-12-18

### Added
- Shared pure TypeScript domain core (`shared/`): deterministic South African SARS landed-cost calculator (`landed-cost.ts` with local, de minimis `<= R500`, and standard `> R500` regimes), Goldmine condition normalization (`grades.ts`), EAN/UPC checksum validation (`ean.ts`), vinyl-only matching guard (`matching.ts`), and Zod schemas (`schemas.ts`).
- Single Cloudflare Worker + Static Assets runtime (`worker/`) with Hono 5 API routes (`/api/health`, `/api/fx`, `/api/img`, `/api/identify`, `/api/search` SSE, `/api/scan`), quota/subrequest/KV/neuron governor, AI chain via AI Gateway, Turnstile verification, SSRF-guarded image proxy, and two scheduled cron handlers (`fx-daily`, `popular-refresh`).
- Express + Vite development server bridge (`server.ts`) executing the Worker router locally and optionally calling Gemini via `@google/genai` server-side when `GEMINI_API_KEY` is configured.
- Mobile-first installable PWA (`src/` + `vite.config.ts`) featuring dark-gold editorial design tokens, client-side barcode/OCR scanning (`@zxing/browser`, `barcode-detector` polyfill, lazy `tesseract.js`), local IndexedDB crate/alert persistence (`dexie`), MiniSearch Web Worker offline catalog, itemized SARS receipt drawer, international forwarder comparison modal, and stream-only iTunes 30-second audio preview dock (`NetworkOnly`).
- Public GitHub Actions zero-cost data plane (`.github/workflows/` + `scripts/`) for daily FX rates, 6-hourly store shard syncing, on-demand deep scans, monthly Discogs CC0 dump indexing, and automated CI verification (`config-audit`, `secret-scan`, `copy-audit`, `typecheck`, `vitest`, `vite build`).
- Architecture, deployment runbook, data sources, compliance, and quota documentation (`docs/`).
