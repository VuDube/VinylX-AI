# VinylX-AI 

An AI-assisted vinyl-record search engine for South African buyers that turns text queries, natural language descriptions, barcodes, and sleeve/label photos into verified vinyl listings with deterministic door-to-door landed cost in ZAR.

> **Important Repository Requirement (C17):** This repository **must remain public** on GitHub so GitHub Actions scheduled/dispatch minutes remain on the unlimited public free tier and static index shards can be served via GitHub Releases / jsDelivr at zero cost.

## Quickstart (Local Development)

```bash
npm ci
npm run dev
```

Open `http://localhost:3000`. All API routes (`/api/*`) run through the local bridge in `server.ts` backed by the same Hono Worker application (`worker/index.ts`).

## Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Start Express + Vite dev server on port 3000 (`tsx server.ts`) |
| `npm run build` | Build production SPA + Workbox service worker into `dist/` |
| `npm run typecheck` | Run strict TypeScript check (`tsc --noEmit`) |
| `npm test` | Run unit & integration suite (`vitest run`) |
| `npm run audit:config` | Verify `wrangler.jsonc` single-Worker shape and zero forbidden bindings |
| `npm run audit:secrets` | Scan workspace for leaked API keys or secret token patterns |
| `npm run audit:copy` | Verify zero backend/technology jargon in UI copy (`src/copy.ts` & `.tsx` literals) and mandatory SARS/iTunes disclosures |

## Architecture Summary

- **Frontend / PWA:** React 19, Vite 8, React Router 8, Tailwind CSS v4, Dexie (IndexedDB), Zustand, MiniSearch (Web Worker), ZXing + `barcode-detector` polyfill, lazy `tesseract.js`, `vite-plugin-pwa`.
- **Edge Compute (`wrangler.jsonc`):** Single Cloudflare Worker (`vinylx-ai`) serving `./dist` via Workers Static Assets and handling `/api/*`, Workers AI, Workers KV (`VINYLX_CACHE`), Turnstile, and AI Gateway. No R2, D1, Vectorize, or paid tiers.
- **Batch & Indexing Plane (`.github/workflows/`):** Public GitHub Actions workflows publish daily FX rates (`gh-data`), 6-hourly store shards, monthly Discogs CC0 vinyl shards (<=20 MB each for jsDelivr), and `repository_dispatch` deep scans.

## Deployment Summary

1. Push this **public** repository to GitHub (`main`). Keep `package-lock.json` as the sole lockfile (never commit `bun.lock` / `bun.lockb`; all workflows and Workers Builds run Node 24 + `npm ci`).
2. Follow `docs/RUNBOOK.md` to confirm the KV namespace (`VinylX-AI`), Turnstile widget, AI Gateway (`vinylx`), and Workers Builds Git import inside the Cloudflare Dashboard (no CLI required).
3. Enable GitHub Actions and add `DISCOGS_TOKEN` (repository secret) plus `GH_DISPATCH_TOKEN` (Worker secret).

## License

[MIT](./LICENSE)
