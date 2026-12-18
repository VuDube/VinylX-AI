import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { normalizeShopifyProduct, normalizeWooProduct } from './normalize.mjs';

const UA = 'VinylX-AI/1.0 (+https://github.com/vinylx-ai)';

async function main() {
  const jobId = process.env.JOB_ID || `scan-${Date.now()}`;
  const query = (process.env.QUERY || '').trim().toLowerCase();
  const fingerprintRaw = process.env.FINGERPRINT || '{}';
  const fingerprint = (() => {
    try {
      return JSON.parse(fingerprintRaw);
    } catch {
      return {};
    }
  })();

  const cfg = YAML.parse(fs.readFileSync('config/stores.yaml', 'utf8'));
  const stores = Array.isArray(cfg?.stores) ? cfg.stores : [];
  const matches = [];
  const terms = [query, fingerprint.artist, fingerprint.title, fingerprint.catalog_no, fingerprint.barcode_ean]
    .filter(Boolean)
    .map((s) => String(s).toLowerCase());

  for (const store of stores.slice(0, 30)) {
    if (store.platform === 'shopify') {
      try {
        const res = await fetch(`${store.base_url.replace(/\/$/, '')}/products.json?limit=100`, {
          headers: { 'User-Agent': UA },
          signal: AbortSignal.timeout(7000),
        });
        if (!res.ok) continue;
        const json = await res.json();
        for (const p of json?.products ?? []) {
          const norm = normalizeShopifyProduct(p, store);
          if (norm.excluded) continue;
          const hay = `${norm.title} ${norm.artist} ${norm.barcode ?? ''} ${norm.sku ?? ''}`.toLowerCase();
          if (terms.some((t) => hay.includes(t))) matches.push(norm);
        }
      } catch {
        // Ignore individual store failure in deep scan
      }
    } else if (store.platform === 'woo') {
      try {
        const res = await fetch(`${store.base_url.replace(/\/$/, '')}/wp-json/wc/store/v1/products?per_page=50`, {
          headers: { 'User-Agent': UA },
          signal: AbortSignal.timeout(7000),
        });
        if (!res.ok) continue;
        const products = await res.json();
        for (const p of Array.isArray(products) ? products : []) {
          const norm = normalizeWooProduct(p, store);
          if (norm.excluded) continue;
          const hay = `${norm.title} ${norm.sku ?? ''}`.toLowerCase();
          if (terms.some((t) => hay.includes(t))) matches.push(norm);
        }
      } catch {
        // Ignore individual store failure
      }
    }
  }

  fs.mkdirSync('out/scans', { recursive: true });
  const outPath = path.join('out/scans', `${jobId}.json`);
  fs.writeFileSync(
    outPath,
    JSON.stringify({
      jobId,
      status: 'complete',
      generated_at: new Date().toISOString(),
      listings: matches,
    }),
    'utf8',
  );
  console.log(`Deep scan ${jobId} complete: ${matches.length} matches written to ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
