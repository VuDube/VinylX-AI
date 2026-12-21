# VinylX-AI Deployment & Operations Runbook

## 1. Initial Setup (Dashboard-First, Public Repo)

1. **GitHub Public Repository (C17):** Ensure the repository on GitHub is set to **Public** so GitHub Actions free minutes apply without billing and jsDelivr/raw shards remain accessible.
2. **GitHub Secrets:** Under *Settings -> Secrets and variables -> Actions*, add `DISCOGS_TOKEN` (from `discogs.com -> Settings -> Developers -> Generate token`). Create a fine-grained PAT scoped only to this repository with **Contents: Read and write** and save it for Worker setup (`GH_DISPATCH_TOKEN`).
3. **Cloudflare KV Namespace:** In the Cloudflare Dashboard, navigate to *Storage & Databases -> KV*, confirm namespace `VinylX-AI` (`3cf0ae53812644eb803706c5e1cf103e`) is bound to `VINYLX_CACHE` in `wrangler.jsonc`.
4. **Cloudflare Turnstile:** Create widget `vinylx` (mode: **Managed**) for `<app>.<subdomain>.workers.dev`. Copy the **Site Key** (`VITE_TURNSTILE_SITE_KEY` build var) and **Secret Key** (`TURNSTILE_SECRET_KEY` Worker secret).
5. **Cloudflare AI Gateway:** Under *AI -> AI Gateway*, create gateway `vinylx`. Enable **Caching** (24 h TTL) and **Rate Limiting** (60 req/min per IP). Confirm `AI_GATEWAY_ID="vinylx"` in `wrangler.jsonc`.
6. **Workers Builds Import:** Under *Workers & Pages -> Create -> Import from GitHub*, connect `vinylx-ai`, set branch `main`, build command `npm run build`, deploy command `npx wrangler deploy`, Node version `24`. Ensure `bun.lock` / `bun.lockb` are **not** tracked in GitHub (`git rm -f bun.lock`) so Workers Builds uses `npm ci` against `package-lock.json` (`packageManager: "npm@10.9.2"`). If replacing an older Worker that exported `GlobalDurableObject`, `wrangler.jsonc` includes a `state: "deleted"` tombstone under `exports` to clear it once (safe to remove after a green deploy prints a stale-tombstone notice). *Optional safeguard:* set build env var `SKIP_DEPENDENCY_INSTALL=true` and build command `npm ci && npm run build`.
7. **Worker Variables & Secrets:** Set `DISCOGS_TOKEN`, `GH_DISPATCH_TOKEN`, `TURNSTILE_SECRET_KEY`, and optional `GROQ_API_KEY` / `GEMINI_API_KEY` in Cloudflare Dashboard (*Worker -> Settings -> Variables and Secrets*). Confirm `GH_OWNER="VuDube"` in `wrangler.jsonc`, then check `GET /api/health` (`capabilities` booleans) after deploy to verify each secret is active.
8. **Enable Workflows:** Under GitHub *Actions*, enable workflows and trigger `fx-daily`, `stores-sync`, and `discogs-dumps-monthly` once via *Run workflow*.

## 2. Production Smoke Checklist

```bash
curl -s https://<app>.<subdomain>.workers.dev/api/health
curl -s https://<app>.<subdomain>.workers.dev/api/fx
curl -sI https://<app>.<subdomain>.workers.dev/saved | head -n1
curl -sI https://<app>.<subdomain>.workers.dev/ | grep -i content-security-policy
```

Verify in browser: PWA installability, offline reload, scanner Demo barcode no-match flow, Goldmine guide, ReceiptSheet SARS disclaimer, and zero forbidden terms in visible UI.

## 3. Secret Rotation & Rollback

- **Secret Rotation:** Update the secret in Cloudflare Dashboard (*Worker -> Settings -> Variables & Secrets*) and/or GitHub Actions Secrets; new Worker invocations pick up rotated secrets immediately without code changes.
- **Rollback:** Open *Workers -> Deployments -> Versions* in Cloudflare Dashboard and promote any prior passing version (Cloudflare retains up to 100 recent versions / 30 days).

## 4. Risk Register & Failure-Mode Playbook

| Risk | Evidence / Trigger | Mitigation |
|---|---|---|
| MusicBrainz throttling | HTTP 503 observed | 1 req/s KV lock, exponential backoff (1s/2s/4s), Discogs API fallback |
| Discogs auth tightening | HTTP 401 without token | Mandatory `DISCOGS_TOKEN`, CC0 bulk dumps for offline lookup, link-out |
| Store WAF / `products.json` disabled | HTTP 403 / 429 / 404 | Capability detection (`detect-platform.mjs`), `blocked` state, link-out fallback |
| KV daily write limit (1,000/day) | Governor reaches 950 writes | Automatic downgrade to Cache-API-only mode; mandatory writes reserved |
| Workers AI neuron cap (10,000/day) | Governor reaches 9,500 neurons | Cached fingerprints still served; friendly busy prompt for uncached AI |
| Gemini / external free tier cuts | Quota errors or missing key | Optional fallback only; zero-card core runs without Gemini/Groq |
| jsDelivr 20 MB limit / stale branch | File > 20 MB | `shard.mjs` & `publish.mjs` fail build/publish above 20 MB; releases tagged uniquely |
| Apple / iTunes preview legal bounds | Caching audio streams | Workbox `NetworkOnly` enforced + unit-tested; iTunes badge + attribution shown |
| Scheduled GitHub cron auto-disable | 60 days without repo commits | `gh-data` orphan force-push commits keep workflow schedule active |
