import { TAX_CONFIG } from '../../shared/config';
import { normalizeGrade } from '../../shared/grades';
import { landedCost } from '../../shared/landed-cost';
import { assessListingMatch } from '../../shared/matching';
import type { FingerprintData, FxRatesData, ListingData } from '../../shared/types';
import type { Env } from '../env';
import { cacheGetJson, cachePutJson } from '../lib/cache';
import { canContinueOptional, consumeSubrequest, type RequestBudget } from '../lib/quota';
import { convertToZar } from './fx';

interface EbaySearchItem {
  itemId?: string;
  title?: string;
  itemWebUrl?: string;
  price?: { value?: string; currency?: string };
  condition?: string;
  shippingOptions?: Array<{
    shippingCost?: { value?: string; currency?: string };
  }>;
  itemLocation?: { country?: string };
}

function getEbayHosts(env: Env) {
  const sandbox = env.EBAY_ENV === 'sandbox';
  return {
    tokenUrl: sandbox
      ? 'https://api.sandbox.ebay.com/identity/v1/oauth2/token'
      : 'https://api.ebay.com/identity/v1/oauth2/token',
    browseUrl: sandbox
      ? 'https://api.sandbox.ebay.com/buy/browse/v1/item_summary/search'
      : 'https://api.ebay.com/buy/browse/v1/item_summary/search',
  };
}

async function getEbayAccessToken(env: Env, budget?: RequestBudget): Promise<string | null> {
  if (!env.EBAY_CLIENT_ID || !env.EBAY_CLIENT_SECRET) return null;
  const cacheKey = `ebay:token:${env.EBAY_ENV ?? 'production'}`;
  const cached = await cacheGetJson<{ access_token: string }>(cacheKey, budget);
  if (cached?.access_token) return cached.access_token;

  if (budget && !consumeSubrequest(budget)) return null;
  const { tokenUrl } = getEbayHosts(env);
  const creds = btoa(`${env.EBAY_CLIENT_ID}:${env.EBAY_CLIENT_SECRET}`);

  try {
    const res = await fetch(tokenUrl, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${creds}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: 'grant_type=client_credentials&scope=https%3A%2F%2Fapi.ebay.com%2Foauth%2Fapi_scope',
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { access_token?: string; expires_in?: number };
    if (!json.access_token) return null;
    const ttl = Math.max(60, Math.min(7000, Number(json.expires_in ?? 7200) - 120));
    await cachePutJson(cacheKey, { access_token: json.access_token }, ttl, budget);
    return json.access_token;
  } catch {
    return null;
  }
}

export async function searchEbayBrowse(
  fp: FingerprintData,
  fx: FxRatesData,
  env: Env,
  budget?: RequestBudget,
): Promise<{ listings: ListingData[]; excluded: Array<{ listing: ListingData; reason: string }> }> {
  if (!env.EBAY_CLIENT_ID || !env.EBAY_CLIENT_SECRET) {
    return { listings: [], excluded: [] };
  }
  if (budget && !canContinueOptional(budget)) {
    return { listings: [], excluded: [] };
  }

  const token = await getEbayAccessToken(env, budget);
  if (!token) return { listings: [], excluded: [] };
  if (budget && !consumeSubrequest(budget)) {
    return { listings: [], excluded: [] };
  }

  const queryTerm = `${fp.artist !== 'Unknown Artist' ? fp.artist : ''} ${fp.title} vinyl`.trim();
  const { browseUrl } = getEbayHosts(env);

  try {
    const res = await fetch(`${browseUrl}?q=${encodeURIComponent(queryTerm)}&limit=10`, {
      headers: {
        Authorization: `Bearer ${token}`,
        'X-EBAY-C-MARKETPLACE-ID': 'EBAY_US',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return { listings: [], excluded: [] };

    const json = (await res.json()) as { itemSummaries?: EbaySearchItem[] };
    const listings: ListingData[] = [];
    const excluded: Array<{ listing: ListingData; reason: string }> = [];

    for (const item of json.itemSummaries ?? []) {
      const priceVal = Number(item.price?.value ?? 0);
      const currency = item.price?.currency ?? 'USD';
      if (!(priceVal > 0) || !item.itemWebUrl || !item.title) continue;

      const match = assessListingMatch(fp, { title: item.title, format: 'Vinyl' });
      const grade = normalizeGrade(item.condition ?? null, item.title);
      const priceZar = convertToZar(priceVal, currency, fx);
      const shipOrig = Number(item.shippingOptions?.[0]?.shippingCost?.value ?? 26);
      const shipCurr = item.shippingOptions?.[0]?.shippingCost?.currency ?? currency;
      const shipZar = convertToZar(shipOrig > 0 ? shipOrig : 26, shipCurr, fx);

      const landed = landedCost({
        itemZar: priceZar,
        shipZar,
        dutyRate: TAX_CONFIG.vinyl_duty_rate,
        uplift: TAX_CONFIG.uplift_rate,
        vat: TAX_CONFIG.vat_rate,
        clearance: TAX_CONFIG.clearance_fee_default_zar,
      });

      const listing: ListingData = {
        id: `ebay:${item.itemId ?? listings.length}`,
        store: 'eBay Marketplace',
        store_country: item.itemLocation?.country ?? 'US',
        url: item.itemWebUrl,
        title: item.title,
        format: 'Vinyl',
        condition_raw: item.condition ?? null,
        condition_goldmine: grade.goldmine,
        grade_flags: grade.flags,
        price: priceVal,
        currency,
        price_zar: Math.round(priceZar * 100) / 100,
        in_stock: true,
        ships_to: 'unknown',
        shipping_zar: Math.round(shipZar * 100) / 100,
        image: null,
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

      if (match.accepted) listings.push(listing);
      else if (match.excludedReason && match.excludedReason.startsWith('Hidden')) {
        excluded.push({ listing, reason: match.excludedReason });
      }
    }
    return { listings, excluded };
  } catch {
    return { listings: [], excluded: [] };
  }
}
