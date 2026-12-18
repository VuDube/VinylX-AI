# VinylX-AI Data Sources & Connectors

*Last verified: 18 December 2026*

| Source | Purpose | Auth | Rate & Politeness Rules | License / Attribution Posture |
|---|---|---|---|---|
| **MusicBrainz WS/2** | Barcode (`EAN`/`UPC`), catalog number, and release lookup | None (unique `VinylX-AI/1.0` User-Agent required) | Global `1 req/sec` throttle in KV; max 3 exponential backoff retries on `503`; 24 h cache | CC0 / CC-BY-SA per entity; source release metadata only |
| **Cover Art Archive** | Front release cover images (`front-500`) | None | `404` maps to clean fallback placeholder; 7-day `/api/img` edge cache | Per-release licenses; images linked back to release context |
| **iTunes Search API** | Canonical album metadata & 30-second audio previews (`country=ZA`) | None | Self-throttled `<= 20 req/min`; metadata cached 24 h; **audio streams never cached** (`NetworkOnly`) | Displayed strictly with `iTunes` badge + `"provided courtesy of iTunes"` |
| **Discogs API** | Release details (`curr_abbr=ZAR`) & authorized database/inventory endpoints | Mandatory `DISCOGS_TOKEN` + unique User-Agent | `60 req/min` window honoring `X-Discogs-Ratelimit-*`; signed image URLs proxied via `/api/img`; **no HTML scraping** | Link-out to Discogs marketplace pages |
| **Discogs Monthly Dumps** | Bulk vinyl-only pressing index shards | None | Constant-memory `saxes` XML stream parse once monthly in GitHub Actions; shards `<= 20 MB` | **CC0 Public Domain** monthly dump attribution (`data.discogs.com`) |
| **Shopify & WooCommerce Stores** | Live SA & international vinyl store stock & prices | None (public storefront JSON only) | Capability-probed (`detect-platform.mjs`), `robots.txt` respected, `403`/`429`/`404` permanently marked `blocked`, `<= 0.5 req/s` per store | Direct link-out to store product URLs |
| **eBay Browse API (optional)** | Secondary international vinyl listings | OAuth client-credentials (free tier) | Cached ~2 h token; `ships_to: 'unknown'` paired with forwarder estimate when ZA shipping absent | Official API link-out |
| **FX Cascade** | Daily ZAR exchange rates (`USD`, `EUR`, `GBP`, `AUD`, `JPY`) | None | Frankfurter (ECB) -> `open.er-api.com` -> Fawaz Currency API CDN; cached 24 h (48 h SWR) | Public reference rates; rate date & source displayed in receipt |
