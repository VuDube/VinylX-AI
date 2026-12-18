# VinylX-AI Free-Tier Quotas & Governor Design

## Free-Tier Caps & Reset Schedules

| Resource | Hard Platform Cap | VinylX-AI Governor Guardrail | Reset Window |
|---|---|---|---|
| **Cloudflare Worker Requests** | `100,000 / day` (static assets unlimited free) | Edge caching (`caches.default`) + SSE single connection per search | `00:00 UTC` |
| **Worker Subrequests** | `50 / request`, `6` concurrent outbound fetches | Stop optional fetches at `45`; outbound semaphore `6` (`worker/lib/pool.ts`) | Per request |
| **Worker CPU Time** | `10 ms / request` | Pure pre-built JSON shards & lightweight Zod validation (`>90%` work client-side) | Per request |
| **Workers KV Writes** | `1,000 / day` | Batch budget write every 10 ops; skip optional KV writes at `>= 950/day` | `00:00 UTC` |
| **Workers KV Reads** | `100,000 / day` | Hot edge `Cache API` primary + `cacheTtl: 30` min | `00:00 UTC` |
| **Workers AI Neurons** | `10,000 / day` | Client barcode/OCR first (`0` neurons); block uncached AI at `>= 9,500/day` | `00:00 UTC` |
| **Deep Scan Actions Dispatch** | Public GitHub Actions free tier | `<= 50 / day` global and `<= 3 / IP / day` enforced in KV | `00:00 UTC` |
| **Gemini Free Tier (optional)** | Variable RPD (`20+ RPD` observed Dec 2025) | Optional server-side fallback only (`server.ts` / secret present); never required | `00:00 PT` |

## Workers AI Neuron Cost Ledger (`worker/lib/quota.ts`)

| Model | In / Out per 1M Tokens | Typical VinylX Call | Est. Neurons |
|---|---|---|---|
| `@cf/qwen/qwen3-30b-a3b-fp8` | `4,625 / 30,475` | `800 in / 150 out` | `8.27` |
| `@cf/meta/llama-4-scout-17b-16e-instruct` | `24,545 / 77,273` | `1,500 in / 200 out` (vision) | `52.27` |
| `@cf/openai/whisper-large-v3-turbo` | `46.63 / audio min` | Optional voice clip | `46.63 / min` |

When daily neuron or KV-write thresholds are hit, `quota.ts` degrades gracefully: cached fingerprints and deterministic local/shard search continue functioning normally, while uncached AI calls return HTTP `429` mapped in the UI to `"Busy right now — try again in a few seconds."` (zero leaked technical terms).
