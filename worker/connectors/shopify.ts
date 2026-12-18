import type { StoreConfigItem } from '../../shared/config';
import type { FingerprintData, FxRatesData, ListingData } from '../../shared/types';
import type { Env } from '../env';
import { consumeSubrequest, type RequestBudget } from '../lib/quota';
import { buildImageProxyUrl } from './coverart';
import { isAllowedImageHost } from '../routes/img';
import {
  buildListingFromCandidate,
  markStoreBlocked,
  type StoreProbeOutcome,
} from './store-listing';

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

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(`${store.base_url.replace(/\/$/, '')}/products.json?limit=50`, {
      signal: controller.signal,
      headers: { 'User-Agent': 'VinylX-AI/1.0', Accept: 'application/json' },
    });
    clearTimeout(timer);

    if (res.status === 403 || res.status === 429 || res.status === 404) {
      await markStoreBlocked(env, store.id);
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
    const listings: ListingData[] = [];
    const excluded: Array<{ listing: ListingData; reason: string }> = [];

    for (const p of json.products ?? []) {
      const variant = p.variants?.[0];
      const priceNum = Number(variant?.price ?? 0);
      if (!(priceNum > 0)) continue;

      const rawImage = p.images?.[0]?.src ?? null;
      let proxiedImage: string | null = null;
      if (rawImage && rawImage.startsWith('https://')) {
        try {
          if (isAllowedImageHost(new URL(rawImage).hostname)) {
            proxiedImage = buildImageProxyUrl(rawImage);
          }
        } catch {
          proxiedImage = null;
        }
      }
      const format =
        p.product_type || (Array.isArray(p.tags) ? p.tags.join(' ') : (p.tags ?? '')) || 'Vinyl';

      const assessed = buildListingFromCandidate(store, fp, fx, {
        id: String(p.id),
        title: p.title,
        url: `${store.base_url.replace(/\/$/, '')}/products/${p.handle}`,
        price: priceNum,
        currency: store.default_currency,
        inStock: variant?.available ?? true,
        format,
        conditionRaw: 'Sealed',
        image: proxiedImage,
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
