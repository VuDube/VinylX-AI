import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { detectStorePlatform } from './detect-platform.mjs';
import { normalizeShopifyProduct, normalizeWooProduct } from './normalize.mjs';

const UA = 'VinylX-AI/1.0 (+https://github.com/vinylx-ai)';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function parseChunkArg() {
  const arg = process.argv.find((a) => a.startsWith('--chunk='));
  return arg ? Number(arg.split('=')[1]) : 0;
}

async function syncStore(store) {
  const detected = await detectStorePlatform(store);
  const effectivePlatform = detected.status === 'ok' ? detected.platform : store.platform;
  if (detected.status === 'blocked' || effectivePlatform === 'linkout' || effectivePlatform === 'custom') {
    return {
      storeId: store.id,
      platform: detected.platform,
      status: detected.status === 'ok' ? 'linkout' : 'blocked',
      robots_checked_at: detected.robots_checked_at,
      items: [],
    };
  }

  const items = [];
  const delayMs = Math.max(1000 / Number(store.rate_limit_rps || 0.5), 2000);

  if (effectivePlatform === 'shopify') {
    for (let page = 1; page <= 3; page += 1) {
      if (page > 1) await sleep(delayMs);
      const url = `${store.base_url.replace(/\/$/, '')}/products.json?limit=250&page=${page}`;
      const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(8000) });
      if (res.status === 403 || res.status === 429 || res.status === 404) {
        return { storeId: store.id, platform: 'shopify', status: 'blocked', items };
      }
      if (!res.ok) break;
      const json = await res.json();
      const products = Array.isArray(json?.products) ? json.products : [];
      if (products.length === 0) break;
      for (const p of products) {
        const norm = normalizeShopifyProduct(p, store);
        if (!norm.excluded) items.push(norm);
      }
      if (products.length < 250) break;
    }
  } else if (effectivePlatform === 'woo') {
    for (let page = 1; page <= 3; page += 1) {
      if (page > 1) await sleep(delayMs);
      const url = `${store.base_url.replace(/\/$/, '')}/wp-json/wc/store/v1/products?per_page=100&page=${page}`;
      const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(8000) });
      if (res.status === 403 || res.status === 429 || res.status === 404) {
        return { storeId: store.id, platform: 'woo', status: 'blocked', items };
      }
      if (!res.ok) break;
      const products = await res.json();
      if (!Array.isArray(products) || products.length === 0) break;
      for (const p of products) {
        const norm = normalizeWooProduct(p, store);
        if (!norm.excluded) items.push(norm);
      }
      if (products.length < 100) break;
    }
  }

  return { storeId: store.id, platform: effectivePlatform, status: 'ok', items };
}

async function main() {
  const chunkIdx = parseChunkArg();
  const cfg = YAML.parse(fs.readFileSync('config/stores.yaml', 'utf8'));
  const stores = Array.isArray(cfg?.stores) ? cfg.stores : [];
  const totalChunks = 10;
  const assigned = stores.filter((_, idx) => idx % totalChunks === chunkIdx);

  const report = {
    chunk: chunkIdx,
    generated_at: new Date().toISOString(),
    stores: [],
    listings: [],
  };

  for (const store of assigned) {
    try {
      const res = await syncStore(store);
      report.stores.push({ id: res.storeId, platform: res.platform, status: res.status, count: res.items.length });
      report.listings.push(...res.items);
    } catch {
      report.stores.push({ id: store.id, platform: store.platform, status: 'blocked', count: 0 });
    }
  }

  fs.mkdirSync('out/shards', { recursive: true });
  const outPath = path.join('out/shards', `stores-chunk-${chunkIdx}.json`);
  fs.writeFileSync(outPath, JSON.stringify(report), 'utf8');
  console.log(`Synced chunk ${chunkIdx}: ${report.stores.length} stores, ${report.listings.length} vinyl listings -> ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
