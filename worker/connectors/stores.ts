import { STORES_CONFIG, type StoreConfigItem } from '../../shared/config';
import type { FingerprintData, FxRatesData, ListingData } from '../../shared/types';
import type { Env } from '../env';
import { runPooled } from '../lib/pool';
import { canContinueOptional, type RequestBudget } from '../lib/quota';
import { probeShopifyStore } from './shopify';
import { getBlockedStoreSet, isStoreBlocked, type StoreProbeOutcome } from './store-listing';
import { probeWooStore } from './woo';

export const STORE_REGISTRY: StoreConfigItem[] = STORES_CONFIG;
export { getBlockedStoreSet, isStoreBlocked, markStoreBlocked } from './store-listing';

export async function probeStore(
  store: StoreConfigItem,
  fp: FingerprintData,
  fx: FxRatesData,
  env: Env,
  budget?: RequestBudget,
  preloadedBlocked?: Set<string>,
): Promise<StoreProbeOutcome> {
  const blocked = preloadedBlocked
    ? preloadedBlocked.has(store.id)
    : await isStoreBlocked(env, store.id, budget);
  if (store.status === 'blocked' || blocked) {
    return { storeId: store.id, status: 'blocked', listings: [], excluded: [] };
  }
  if (budget && !canContinueOptional(budget)) {
    return { storeId: store.id, status: 'ok', listings: [], excluded: [] };
  }

  if (store.platform === 'shopify') {
    return probeShopifyStore(store, fp, fx, env, budget);
  }
  if (store.platform === 'woo') {
    return probeWooStore(store, fp, fx, env, budget);
  }

  return { storeId: store.id, status: 'ok', listings: [], excluded: [] };
}

export async function fanOutLiveStores(
  fp: FingerprintData,
  fx: FxRatesData,
  env: Env,
  budget?: RequestBudget,
): Promise<{ listings: ListingData[]; excluded: Array<{ listing: ListingData; reason: string }> }> {
  const blockedSet = await getBlockedStoreSet(env, budget);
  const candidates = STORE_REGISTRY.filter(
    (s) =>
      s.status !== 'blocked' &&
      !blockedSet.has(s.id) &&
      (s.platform === 'shopify' || s.platform === 'woo'),
  ).slice(0, 30);

  const outcomes = await runPooled(candidates, 6, (store) =>
    probeStore(store, fp, fx, env, budget, blockedSet),
  );

  const listings: ListingData[] = [];
  const excluded: Array<{ listing: ListingData; reason: string }> = [];
  for (const out of outcomes) {
    listings.push(...out.listings);
    excluded.push(...out.excluded);
  }
  return { listings, excluded };
}
