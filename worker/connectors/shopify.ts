import type { StoreConfigItem } from '../../shared/config';
import type { FingerprintData, FxRatesData, ListingData } from '../../shared/types';
import type { Env } from '../env';
import { canContinueOptional, consumeSubrequest, type RequestBudget } from '../lib/quota';
import { isAllowedImageHost } from '../routes/img';
import { buildImageProxyUrl } from './coverart';
import {
  buildListingFromCandidate,
  markStoreBlocked,
  type StoreProbeOutcome,
} from './store-listing';

interface ShopifySuggestProduct {
  id: number | string;
  title: string;
  handle: string;
  url?: string;
  vendor?: string;
  type?: string;
  tags?: string[] | string;
  price?: string | number;
  available?: boolean;
  image?: string;
  featured_image?: { url?: string };
}

interface ShopifyProduct {
  id: number | string;
  title: string;
  handle: string;
  vendor?: string;
  product_type?: string;
  tags?: string[] | string;
  images?: Array<{ src?: string }>;
  variants?: Array<{
    price?: string;
    available?: boolean;
    title?: string;
    sku?: string;
    barcode?: string;
  }>;
}

function safeProxiedImage(rawImage: string | null | undefined): string | null {
  if (!rawImage || !rawImage.startsWith('https://')) return null;
  try {
    if (isAllowedImageHost(new URL(rawImage).hostname)) {
      return buildImageProxyUrl(rawImage);
    }
  } catch {
    return null;
  }
  return null;
}

function buildSearchTerm(fp: FingerprintData): string {
  const parts: string[] = [];
  if (fp.artist && fp.artist !== 'Unknown Artist') parts.push(fp.artist);
  if (fp.title) parts.push(fp.title);
  return parts.join(' ').trim() || fp.catalog_no || fp.barcode_ean || '';
}

function detectConditionFromText(title: string, tags: string): string | null {
  const hay = `${title} ${tags}`.toLowerCase();
  if (/\bsealed\b/.test(hay)) return 'Sealed';
  if (/\bused\b/.test(hay)) return null;
  return null;
}

export async function probeShopifyStore(
  store: StoreConfigItem,
  fp: FingerprintData,
  fx: FxRatesData,
  env: Env,
  budget?: RequestBudget,
): Promise<StoreProbeOutcome> {
  if (budget && !consumeSubrequest(budget)) {
    return { storeId: store.id, status: 'ok', listings: [], excluded: [] };
  }

  const base = store.base_url.replace(/\/$/, '');
  const queryTerm = buildSearchTerm(fp);
  const listings: ListingData[] = [];
  const excluded: Array<{ listing: ListingData; reason: string }> = [];

  try {
    // Primary: query-aware Shopify predictive search endpoint
    if (queryTerm) {
      const suggestUrl = `${base}/search/suggest.json?q=${encodeURIComponent(queryTerm)}&resources%5Btype%5D=product&resources%5Blimit%5D=10`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const suggestRes = await fetch(suggestUrl, {
        signal: controller.signal,
        headers: { 'User-Agent': 'VinylX-AI/1.0', Accept: 'application/json' },
      });
      clearTimeout(timer);

      if (suggestRes.status === 403 || suggestRes.status === 429) {
        await markStoreBlocked(env, store.id, budget);
        return {
          storeId: store.id,
          status: 'blocked',
          httpStatus: suggestRes.status,
          listings: [],
          excluded: [],
        };
      }

      if (suggestRes.ok) {
        const json = (await suggestRes.json()) as {
          resources?: { results?: { products?: ShopifySuggestProduct[] } };
        };
        const products = json.resources?.results?.products ?? [];
        for (const p of products) {
          const priceNum = Number(p.price ?? 0);
          if (!(priceNum > 0)) continue;
          const tagsText = Array.isArray(p.tags) ? p.tags.join(' ') : (p.tags ?? '');
          const format = [p.type, tagsText].filter(Boolean).join(' ') || 'Vinyl';
          const cleanPath = p.url ? p.url.split('?')[0] : `/products/${p.handle}`;
          const rawUrl = cleanPath?.startsWith('http') ? cleanPath : `${base}${cleanPath}`;

          const assessed = buildListingFromCandidate(store, fp, fx, {
            id: String(p.id),
            title: p.title,
            url: rawUrl,
            price: priceNum,
            currency: store.default_currency,
            inStock: p.available ?? true,
            format,
            conditionRaw: detectConditionFromText(p.title, tagsText),
            image: safeProxiedImage(p.featured_image?.url ?? p.image),
            label: p.vendor ?? null,
          });

          if (assessed.accepted) {
            listings.push(assessed.listing);
          } else if (assessed.excludedReason && assessed.excludedReason.startsWith('Hidden')) {
            excluded.push({ listing: assessed.listing, reason: assessed.excludedReason });
          }
        }
        return { storeId: store.id, status: 'ok', listings, excluded };
      }

      // Non-404 errors (e.g., 5xx) do not permanently block; fall back only if budget permits
      if (suggestRes.status !== 404 && budget && !canContinueOptional(budget)) {
        return {
          storeId: store.id,
          status: 'ok',
          httpStatus: suggestRes.status,
          listings: [],
          excluded: [],
        };
      }
    }

    // Fallback: newest vinyl catalog slice when suggest.json is unavailable
    if (budget && !canContinueOptional(budget)) {
      return { storeId: store.id, status: 'ok', listings: [], excluded: [] };
    }
    if (budget && !consumeSubrequest(budget)) {
      return { storeId: store.id, status: 'ok', listings: [], excluded: [] };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(`${base}/products.json?limit=50`, {
      signal: controller.signal,
      headers: { 'User-Agent': 'VinylX-AI/1.0', Accept: 'application/json' },
    });
    clearTimeout(timer);

    if (res.status === 403 || res.status === 429 || res.status === 404) {
      await markStoreBlocked(env, store.id, budget);
      return {
        storeId: store.id,
        status: 'blocked',
        httpStatus: res.status,
        listings: [],
        excluded: [],
      };
    }
    if (!res.ok) {
      return {
        storeId: store.id,
        status: 'ok',
        httpStatus: res.status,
        listings: [],
        excluded: [],
      };
    }

    const json = (await res.json()) as { products?: ShopifyProduct[] };
    for (const p of json.products ?? []) {
      const variant = p.variants?.[0];
      const priceNum = Number(variant?.price ?? 0);
      if (!(priceNum > 0)) continue;

      const tagsText = Array.isArray(p.tags) ? p.tags.join(' ') : (p.tags ?? '');
      const format = [p.product_type, tagsText].filter(Boolean).join(' ') || 'Vinyl';

      const assessed = buildListingFromCandidate(store, fp, fx, {
        id: String(p.id),
        title: p.title,
        url: `${base}/products/${p.handle}`,
        price: priceNum,
        currency: store.default_currency,
        inStock: variant?.available ?? true,
        format,
        conditionRaw: detectConditionFromText(p.title, tagsText),
        image: safeProxiedImage(p.images?.[0]?.src),
        catalogNo: variant?.sku ?? null,
        barcode: variant?.barcode ?? null,
        label: p.vendor ?? null,
      });

      if (assessed.accepted) {
        listings.push(assessed.listing);
      } else if (assessed.excludedReason && assessed.excludedReason.startsWith('Hidden')) {
        excluded.push({ listing: assessed.listing, reason: assessed.excludedReason });
      }
    }

    return { storeId: store.id, status: 'ok', listings, excluded };
  } catch {
    return { storeId: store.id, status: 'ok', listings: [], excluded: [] };
  }
}
