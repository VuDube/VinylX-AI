import { normalizeGrade } from '../../shared/grades';
import { landedCost } from '../../shared/landed-cost';
import { assessListingMatch } from '../../shared/matching';
import type { FingerprintData, FxRatesData, ListingData } from '../../shared/types';
import type { Env } from '../env';
import { runPooled } from '../lib/pool';
import { canContinueOptional, consumeSubrequest, sharedGovernor, type RequestBudget } from '../lib/quota';
import { buildImageProxyUrl } from './coverart';
import { convertToZar } from './fx';

export interface StoreConfigEntry {
  id: string;
  name: string;
  base_url: string;
  country: string;
  platform: 'shopify' | 'woo' | 'custom' | 'linkout';
  status: 'unknown' | 'ok' | 'blocked';
  ships_to_za: 'yes' | 'no' | 'unknown';
  shipping_flat_zar: number | null;
  default_currency: string;
  default_shipping_orig: number;
}

export const STORE_REGISTRY: StoreConfigEntry[] = [
  {
    id: 'record-mad',
    name: 'Record Mad',
    base_url: 'https://recordmad.co.za',
    country: 'ZA',
    platform: 'woo',
    status: 'unknown',
    ships_to_za: 'yes',
    shipping_flat_zar: 100,
    default_currency: 'ZAR',
    default_shipping_orig: 100,
  },
  {
    id: 'turntable-lab',
    name: 'Turntable Lab',
    base_url: 'https://www.turntablelab.com',
    country: 'US',
    platform: 'shopify',
    status: 'unknown',
    ships_to_za: 'yes',
    shipping_flat_zar: null,
    default_currency: 'USD',
    default_shipping_orig: 28,
  },
  {
    id: 'stranger-than-paradise',
    name: 'Stranger Than Paradise',
    base_url: 'https://www.strangerthanparadiserecords.com',
    country: 'GB',
    platform: 'shopify',
    status: 'unknown',
    ships_to_za: 'yes',
    shipping_flat_zar: null,
    default_currency: 'GBP',
    default_shipping_orig: 18,
  },
  {
    id: 'honest-jons',
    name: "Honest Jon's",
    base_url: 'https://honestjons.com',
    country: 'GB',
    platform: 'custom',
    status: 'unknown',
    ships_to_za: 'yes',
    shipping_flat_zar: null,
    default_currency: 'GBP',
    default_shipping_orig: 16,
  },
  {
    id: 'afrosynth',
    name: 'Afrosynth Records',
    base_url: 'https://www.afrosynth.co.za',
    country: 'ZA',
    platform: 'custom',
    status: 'unknown',
    ships_to_za: 'yes',
    shipping_flat_zar: 95,
    default_currency: 'ZAR',
    default_shipping_orig: 95,
  },
  {
    id: 'mr-vinyl',
    name: 'Mr Vinyl',
    base_url: 'https://mrvinyl.co.za',
    country: 'ZA',
    platform: 'custom',
    status: 'unknown',
    ships_to_za: 'yes',
    shipping_flat_zar: 99,
    default_currency: 'ZAR',
    default_shipping_orig: 99,
  },
];

export interface StoreProbeOutcome {
  storeId: string;
  status: 'ok' | 'blocked';
  httpStatus?: number;
  listings: ListingData[];
  excluded: Array<{ listing: ListingData; reason: string }>;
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

export async function markStoreBlocked(env: Env, storeId: string): Promise<void> {
  await sharedGovernor.putKv(
    env.VINYLX_CACHE,
    `store:status:${storeId}`,
    JSON.stringify({ status: 'blocked', ts: Date.now() }),
    { expirationTtl: 21600, mandatory: false },
  );
}

export async function isStoreBlocked(env: Env, storeId: string): Promise<boolean> {
  const rec = await env.VINYLX_CACHE.get<{ status?: string }>(`store:status:${storeId}`, 'json');
  return rec?.status === 'blocked';
}

function buildListingFromCandidate(
  store: StoreConfigEntry,
  fp: FingerprintData,
  fx: FxRatesData,
  raw: {
    id: string;
    title: string;
    url: string;
    price: number;
    currency: string;
    inStock: boolean;
    format: string;
    conditionRaw: string | null;
    image: string | null;
    catalogNo?: string | null;
    barcode?: string | null;
    label?: string | null;
  },
): { accepted: boolean; excludedReason: string | null; listing: ListingData } {
  const match = assessListingMatch(fp, {
    title: raw.title,
    format: raw.format,
    catalog_no: raw.catalogNo ?? null,
    barcode: raw.barcode ?? null,
    label: raw.label ?? null,
  });

  const grade = normalizeGrade(raw.conditionRaw, raw.title);
  const priceZar = convertToZar(raw.price, raw.currency, fx);
  const shipZar =
    store.shipping_flat_zar !== null
      ? store.shipping_flat_zar
      : convertToZar(store.default_shipping_orig, store.default_currency, fx);

  const isLocal = store.country === 'ZA';
  const landed = landedCost({
    itemZar: priceZar,
    shipZar,
    local: isLocal,
  });

  const listing: ListingData = {
    id: `${store.id}:${raw.id}`,
    store: store.name,
    store_country: store.country,
    url: raw.url,
    title: raw.title,
    format: raw.format,
    condition_raw: raw.conditionRaw,
    condition_goldmine: grade.goldmine,
    grade_flags: grade.flags,
    price: raw.price,
    currency: raw.currency,
    price_zar: Math.round(priceZar * 100) / 100,
    in_stock: raw.inStock,
    ships_to: isLocal ? 'local' : store.ships_to_za === 'yes' ? 'direct' : 'unknown',
    shipping_zar: Math.round(shipZar * 100) / 100,
    image: raw.image,
    match_score: match.score,
    landed: {
      customs: landed.customs,
      duty: landed.duty,
      atv: landed.atv,
      import_vat: landed.importVat,
      clearance: landed.clearance,
      total: landed.total,
      regime: landed.regime,
    },
    fetched_at: new Date().toISOString(),
    excluded_reason: match.excludedReason,
  };

  return {
    accepted: match.accepted,
    excludedReason: match.excludedReason,
    listing,
  };
}

export async function probeStore(
  store: StoreConfigEntry,
  fp: FingerprintData,
  fx: FxRatesData,
  env: Env,
  budget?: RequestBudget,
): Promise<StoreProbeOutcome> {
  if (await isStoreBlocked(env, store.id)) {
    return { storeId: store.id, status: 'blocked', listings: [], excluded: [] };
  }
  if (budget && !canContinueOptional(budget)) {
    return { storeId: store.id, status: 'ok', listings: [], excluded: [] };
  }

  const queryTerm = `${fp.artist !== 'Unknown Artist' ? fp.artist : ''} ${fp.title}`.trim();

  if (store.platform === 'shopify') {
    if (budget && !consumeSubrequest(budget)) {
      return { storeId: store.id, status: 'ok', listings: [], excluded: [] };
    }
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(`${store.base_url}/products.json?limit=50`, {
        signal: controller.signal,
        headers: { 'User-Agent': 'VinylX-AI/1.0', Accept: 'application/json' },
      });
      clearTimeout(timer);

      if (res.status === 403 || res.status === 429 || res.status === 404) {
        await markStoreBlocked(env, store.id);
        return { storeId: store.id, status: 'blocked', httpStatus: res.status, listings: [], excluded: [] };
      }
      if (!res.ok) return { storeId: store.id, status: 'ok', httpStatus: res.status, listings: [], excluded: [] };

      const json = (await res.json()) as { products?: ShopifyProduct[] };
      const products = json.products ?? [];
      const listings: ListingData[] = [];
      const excluded: Array<{ listing: ListingData; reason: string }> = [];

      for (const p of products) {
        const variant = p.variants?.[0];
        const priceNum = Number(variant?.price ?? 0);
        if (!(priceNum > 0)) continue;
        const rawImage = p.images?.[0]?.src ?? null;
        const proxiedImage = rawImage && rawImage.startsWith('https://') ? buildImageProxyUrl(rawImage) : null;
        const format = p.product_type || (Array.isArray(p.tags) ? p.tags.join(' ') : p.tags ?? '') || 'Vinyl';

        const assessed = buildListingFromCandidate(store, fp, fx, {
          id: String(p.id),
          title: p.title,
          url: `${store.base_url}/products/${p.handle}`,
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

  if (store.platform === 'woo') {
    if (budget && !consumeSubrequest(budget)) {
      return { storeId: store.id, status: 'ok', listings: [], excluded: [] };
    }
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(
        `${store.base_url}/wp-json/wc/store/v1/products?search=${encodeURIComponent(queryTerm)}&per_page=10`,
        {
          signal: controller.signal,
          headers: { 'User-Agent': 'VinylX-AI/1.0', Accept: 'application/json' },
        },
      );
      clearTimeout(timer);

      if (res.status === 403 || res.status === 429 || res.status === 404) {
        await markStoreBlocked(env, store.id);
        return { storeId: store.id, status: 'blocked', httpStatus: res.status, listings: [], excluded: [] };
      }
      if (!res.ok) return { storeId: store.id, status: 'ok', httpStatus: res.status, listings: [], excluded: [] };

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

  return { storeId: store.id, status: 'ok', listings: [], excluded: [] };
}

export async function fanOutLiveStores(
  fp: FingerprintData,
  fx: FxRatesData,
  env: Env,
  budget?: RequestBudget,
): Promise<{ listings: ListingData[]; excluded: Array<{ listing: ListingData; reason: string }> }> {
  const candidates = STORE_REGISTRY.slice(0, 30);
  const outcomes = await runPooled(candidates, 6, (store) => probeStore(store, fp, fx, env, budget));

  const listings: ListingData[] = [];
  const excluded: Array<{ listing: ListingData; reason: string }> = [];
  for (const out of outcomes) {
    listings.push(...out.listings);
    excluded.push(...out.excluded);
  }
  return { listings, excluded };
}
