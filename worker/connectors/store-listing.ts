import { TAX_CONFIG, type StoreConfigItem } from '../../shared/config';
import { normalizeGrade } from '../../shared/grades';
import { landedCost } from '../../shared/landed-cost';
import { assessListingMatch } from '../../shared/matching';
import type { FingerprintData, FxRatesData, ListingData } from '../../shared/types';
import type { Env } from '../env';
import { sharedGovernor } from '../lib/quota';
import { convertToZar } from './fx';

export interface StoreProbeOutcome {
  storeId: string;
  status: 'ok' | 'blocked';
  httpStatus?: number;
  listings: ListingData[];
  excluded: Array<{ listing: ListingData; reason: string }>;
}

export interface RawStoreCandidate {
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

export function buildListingFromCandidate(
  store: StoreConfigItem,
  fp: FingerprintData,
  fx: FxRatesData,
  raw: RawStoreCandidate,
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
    dutyRate: TAX_CONFIG.vinyl_duty_rate,
    uplift: TAX_CONFIG.uplift_rate,
    vat: TAX_CONFIG.vat_rate,
    clearance: TAX_CONFIG.clearance_fee_default_zar,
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
