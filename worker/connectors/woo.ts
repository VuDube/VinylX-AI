import type { StoreConfigItem } from '../../shared/config';
import type { FingerprintData, FxRatesData, ListingData } from '../../shared/types';
import type { Env } from '../env';
import { consumeSubrequest, type RequestBudget } from '../lib/quota';
import {
  buildListingFromCandidate,
  markStoreBlocked,
  type StoreProbeOutcome,
} from './store-listing';

interface WooProduct {
  id: number | string;
  name: string;
  permalink: string;
  is_in_stock?: boolean;
  prices?: { price?: string; currency_code?: string; currency_minor_unit?: number };
  images?: Array<{ src?: string }>;
  categories?: Array<{ name?: string }>;
  sku?: string;
}

export async function probeWooStore(
  store: StoreConfigItem,
  fp: FingerprintData,
  fx: FxRatesData,
  env: Env,
  budget?: RequestBudget,
): Promise<StoreProbeOutcome> {
  if (budget && !consumeSubrequest(budget)) {
    return { storeId: store.id, status: 'ok', listings: [], excluded: [] };
  }

  const queryTerm = `${fp.artist !== 'Unknown Artist' ? fp.artist : ''} ${fp.title}`.trim();

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const base = store.base_url.replace(/\/$/, '');
    const res = await fetch(
      `${base}/wp-json/wc/store/v1/products?search=${encodeURIComponent(queryTerm)}&per_page=10`,
      {
        signal: controller.signal,
        headers: { 'User-Agent': 'VinylX-AI/1.0', Accept: 'application/json' },
      },
    );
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

    const products = (await res.json()) as WooProduct[];
    const listings: ListingData[] = [];
    const excluded: Array<{ listing: ListingData; reason: string }> = [];

    for (const p of Array.isArray(products) ? products : []) {
      const minor = p.prices?.currency_minor_unit ?? 2;
      const rawPrice = Number(p.prices?.price ?? 0) / 10 ** minor;
      if (!(rawPrice > 0)) continue;
      const format = (p.categories ?? []).map((c) => c.name ?? '').join(' ') || 'Vinyl';

      const assessed = buildListingFromCandidate(store, fp, fx, {
        id: String(p.id),
        title: p.name,
        url: p.permalink,
        price: rawPrice,
        currency: p.prices?.currency_code ?? store.default_currency,
        inStock: p.is_in_stock ?? true,
        format,
        conditionRaw: 'New',
        image: null,
        catalogNo: p.sku ?? null,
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
