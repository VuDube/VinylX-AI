import type { Context } from 'hono';
import { TAX_CONFIG } from '../../shared/config';
import { DEMO_FIXTURE_EAN } from '../../shared/ean';
import { landedCost } from '../../shared/landed-cost';
import type { FingerprintData, ListingData } from '../../shared/types';
import { spotRefreshWithBrowserRun } from '../connectors/browser-run';
import { searchDiscogsRelease } from '../connectors/discogs';
import { searchEbayBrowse } from '../connectors/ebay';
import { convertToZar, getLatestFx } from '../connectors/fx';
import { fanOutLiveStores } from '../connectors/stores';
import type { Env } from '../env';
import { auditListingWithAi } from '../lib/ai';
import { classifyQueryIntent } from '../lib/ai-schemas';
import { cacheGetJson, cachePutJson } from '../lib/cache';
import { searchShardsForFingerprint } from '../lib/manifest';
import { canContinueOptional, consumeSubrequest, type RequestBudget } from '../lib/quota';
import { isPrivateOrLoopbackHost } from '../lib/security';
import { createSseStream } from '../lib/sse';
import { triggerDeepScanDispatch } from './dispatch';

const MAX_AI_AUDITOR_CALLS = 6;

function isSafeExternalHttpsUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    return !isPrivateOrLoopbackHost(parsed.hostname);
  } catch {
    return false;
  }
}

export async function applySpotRefreshToListings(
  listings: ListingData[],
  fx: Awaited<ReturnType<typeof getLatestFx>>,
  env: Env,
  budget?: RequestBudget,
): Promise<void> {
  if (env.ENABLE_BROWSER_RUN !== 'true' || listings.length === 0) return;
  const candidateIdx = listings.findIndex(
    (l) =>
      !l.id.startsWith('discogs:') &&
      isSafeExternalHttpsUrl(l.url) &&
      (!l.in_stock || l.ships_to === 'unknown'),
  );
  const fallbackIdx =
    candidateIdx >= 0
      ? candidateIdx
      : listings.findIndex((l) => !l.id.startsWith('discogs:') && isSafeExternalHttpsUrl(l.url));
  if (fallbackIdx < 0) return;

  const target = listings[fallbackIdx];
  if (!target) return;
  const refreshed = await spotRefreshWithBrowserRun(target.url, env, budget);
  if (!refreshed) return;

  const currency = refreshed.currency.trim().toUpperCase() || target.currency;
  const priceZar = Math.round(convertToZar(refreshed.price, currency, fx) * 100) / 100;
  const updatedLanded = landedCost({
    itemZar: priceZar,
    shipZar: target.shipping_zar ?? 0,
    dutyRate: TAX_CONFIG.vinyl_duty_rate,
    uplift: TAX_CONFIG.uplift_rate,
    vat: TAX_CONFIG.vat_rate,
    clearance: TAX_CONFIG.clearance_fee_default_zar,
    local: target.store_country === 'ZA',
  });

  listings[fallbackIdx] = {
    ...target,
    price: refreshed.price,
    currency,
    price_zar: priceZar,
    in_stock: refreshed.in_stock,
    fetched_at: new Date().toISOString(),
    landed: {
      customs: updatedLanded.customs,
      duty: updatedLanded.duty,
      atv: updatedLanded.atv,
      import_vat: updatedLanded.importVat,
      clearance: updatedLanded.clearance,
      total: updatedLanded.total,
      regime: updatedLanded.regime,
    },
  };
  listings.sort((a, b) => a.landed.total - b.landed.total);
}

function buildFallbackFingerprint(query: string): FingerprintData {
  const intent = classifyQueryIntent(query);
  const parts = query.split(/\s+[-–—]\s+/);
  const bySplit = query.split(/\s+by\s+/i);
  const cleanedTitle = query
    .replace(/\b(2xlp|3xlp|lp|vinyl|180g|180\s*g)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  let artist = 'Unknown Artist';
  let title = cleanedTitle || query;
  if (parts.length >= 2 && parts[0] && parts[1]) {
    artist = parts[0].trim();
    title = parts.slice(1).join(' - ').trim() || query;
  } else if (bySplit.length === 2 && bySplit[0] && bySplit[1]) {
    title = bySplit[0].trim() || query;
    artist = bySplit[1].trim();
  } else if (intent === 'artist_only') {
    artist = query.trim();
    title = query.trim();
  }

  return {
    artist,
    title,
    format: 'Vinyl',
    press_year: null,
    label: null,
    catalog_no: null,
    barcode_ean: /^\d{8}$|^\d{12,14}$/.test(query.trim()) ? query.trim() : null,
    discogs_release_id: null,
    confidence: intent === 'artist_only' ? 0.7 : 0.6,
    query_intent: intent,
  };
}

export async function search(c: Context<{ Bindings: Env; Variables: { budget: RequestBudget } }>) {
  const budget = c.get('budget');
  const fpKey = c.req.query('fp') ?? '';
  const query = (c.req.query('q') ?? '').trim();

  let fp: FingerprintData | null = null;
  if (fpKey && consumeSubrequest(budget)) {
    fp = await c.env.VINYLX_CACHE.get<FingerprintData>(fpKey, 'json');
  }
  if (!fp && query) {
    fp = buildFallbackFingerprint(query);
  }
  if (!fp) {
    return c.json({ error: 'Missing search fingerprint or query' }, 400);
  }

  const stream = createSseStream(async (emit) => {
    emit({ type: 'fingerprint', fingerprint: fp! });
    const fx = await getLatestFx(c.env, budget);

    // C16: Graceful Demo barcode (5060162575605) zero-match path
    if (fp!.barcode_ean === DEMO_FIXTURE_EAN) {
      emit({ type: 'progress', message: 'No exact pressing match found for this barcode.' });
      emit({ type: 'done', total: 0, hidden: 0 });
      return;
    }

    const cacheKey = `search:v1:${(fpKey || query).toLowerCase()}`;
    const cached = await cacheGetJson<{
      listings: ListingData[];
      excluded: Array<{ listing: ListingData; reason: string }>;
    }>(cacheKey, budget);

    if (cached && cached.listings.length > 0) {
      for (const item of cached.listings) emit({ type: 'listing', listing: item });
      for (const ex of cached.excluded)
        emit({ type: 'excluded', listing: ex.listing, reason: ex.reason });
      emit({ type: 'done', total: cached.listings.length, hidden: cached.excluded.length });
      return;
    }

    emit({ type: 'progress', message: 'Checking live stores worldwide…' });

    const [shardListings, liveRes, ebayRes, discogs] = await Promise.all([
      searchShardsForFingerprint(c.env, fp!, fx, budget),
      fanOutLiveStores(fp!, fx, c.env, budget),
      searchEbayBrowse(fp!, fx, c.env, budget),
      searchDiscogsRelease(
        (fp!.artist !== 'Unknown Artist' && fp!.artist.toLowerCase() !== fp!.title.toLowerCase()
          ? `${fp!.artist} ${fp!.title}`
          : fp!.title
        ).trim(),
        c.env,
        budget,
      ),
    ]);

    const rawListings = [...shardListings, ...liveRes.listings, ...ebayRes.listings];
    const excluded = [...liveRes.excluded, ...ebayRes.excluded];

    if (discogs && discogs.lowest_price_zar && discogs.lowest_price_zar > 0) {
      const landed = landedCost({
        itemZar: discogs.lowest_price_zar,
        shipZar: 0,
        dutyRate: TAX_CONFIG.vinyl_duty_rate,
        uplift: TAX_CONFIG.uplift_rate,
        vat: TAX_CONFIG.vat_rate,
        clearance: TAX_CONFIG.clearance_fee_default_zar,
      });
      rawListings.push({
        id: `discogs:${discogs.id}`,
        store: 'Marketplace Sellers',
        store_country: 'US',
        url: discogs.uri,
        title: discogs.title,
        format: 'Vinyl',
        condition_raw: null,
        condition_goldmine: null,
        grade_flags: [],
        price: discogs.lowest_price_zar,
        currency: 'ZAR',
        price_zar: Math.round(discogs.lowest_price_zar * 100) / 100,
        in_stock: (discogs.num_for_sale ?? 1) > 0,
        ships_to: 'unknown',
        shipping_zar: null,
        image: fp!.cover_url ?? null,
        match_score: 88,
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
      });
    }

    // Deduplicate and run P_AUDITOR only on borderline candidates (40..79) with budget/count cap
    const dedupedMap = new Map<string, ListingData>();
    for (const item of rawListings) {
      if (!dedupedMap.has(item.url)) dedupedMap.set(item.url, item);
    }

    const listings: ListingData[] = [];
    let aiAuditCount = 0;
    for (const candidate of dedupedMap.values()) {
      if (
        candidate.match_score >= 40 &&
        candidate.match_score < 80 &&
        aiAuditCount < MAX_AI_AUDITOR_CALLS &&
        canContinueOptional(budget)
      ) {
        aiAuditCount += 1;
        const verdict = await auditListingWithAi(c.env, fp!, candidate, budget);
        if (verdict?.verdict === 'reject') {
          excluded.push({ listing: candidate, reason: `Hidden · ${verdict.note}` });
          continue;
        }
        if (verdict?.verdict === 'flag' && verdict.note) {
          candidate.edition_note = verdict.note;
        }
      }
      listings.push(candidate);
    }

    await applySpotRefreshToListings(listings, fx, c.env, budget);
    listings.sort((a, b) => a.landed.total - b.landed.total);

    for (const item of listings) emit({ type: 'listing', listing: item });
    for (const ex of excluded) emit({ type: 'excluded', listing: ex.listing, reason: ex.reason });

    // Never cache empty search responses for 15 minutes — transient misses should retry cleanly
    if (listings.length > 0) {
      await cachePutJson(cacheKey, { listings, excluded }, 900, budget);
    }

    let scanJobId: string | undefined;
    if (listings.length === 0) {
      const candidateId = crypto.randomUUID();
      const dispatched = await triggerDeepScanDispatch(
        c.env,
        candidateId,
        query || `${fp!.artist} ${fp!.title}`,
        fp!,
        c.req.header('CF-Connecting-IP'),
        budget,
      );
      if (dispatched) {
        scanJobId = candidateId;
        emit({ type: 'progress', message: 'Checking live stores worldwide…', scanJobId });
      }
    }

    emit({
      type: 'done',
      total: listings.length,
      hidden: excluded.length,
      ...(scanJobId ? { scanJobId } : {}),
    });
  });

  return new Response(stream, {
    status: 200,
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    },
  });
}
