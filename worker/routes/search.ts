import type { Context } from 'hono';
import { DEMO_FIXTURE_EAN } from '../../shared/ean';
import { landedCost } from '../../shared/landed-cost';
import type { FingerprintData, ListingData, SseEvent } from '../../shared/types';
import { searchDiscogsRelease } from '../connectors/discogs';
import { getLatestFx } from '../connectors/fx';
import { fanOutLiveStores } from '../connectors/stores';
import type { Env } from '../env';
import { cacheGetJson, cachePutJson } from '../lib/cache';
import { sharedGovernor, type RequestBudget } from '../lib/quota';

function encodeSse(evt: SseEvent): Uint8Array {
  return new TextEncoder().encode(`data: ${JSON.stringify(evt)}\n\n`);
}

function buildDemoFixtureListings(fxRateUsd: number): { listings: ListingData[]; excluded: Array<{ listing: ListingData; reason: string }> } {
  const now = new Date().toISOString();
  const l1 = landedCost({ itemZar: 45 * fxRateUsd, shipZar: 28 * fxRateUsd, dutyRate: 0 });
  const l2 = landedCost({ itemZar: 45 * fxRateUsd, shipZar: (12 + 11) * fxRateUsd, dutyRate: 0 });
  const l3 = landedCost({ itemZar: 850, shipZar: 60, local: true });

  const listings: ListingData[] = [
    {
      id: 'fixture:direct-us',
      store: 'Turntable Lab (Demo Fixture)',
      store_country: 'US',
      url: 'https://www.turntablelab.com',
      title: 'Dave Lee — Z Records Presents Broken Beat 2xLP [ZEDDLP050]',
      format: '2xLP Vinyl',
      condition_raw: 'Sealed',
      condition_goldmine: 'M',
      grade_flags: [],
      price: 45,
      currency: 'USD',
      price_zar: Math.round(45 * fxRateUsd * 100) / 100,
      in_stock: true,
      ships_to: 'direct',
      shipping_zar: Math.round(28 * fxRateUsd * 100) / 100,
      image: null,
      match_score: 100,
      landed: {
        customs: l1.customs,
        duty: l1.duty,
        atv: l1.atv,
        import_vat: l1.importVat,
        clearance: l1.clearance,
        total: l1.total,
        regime: l1.regime,
      },
      fetched_at: now,
    },
    {
      id: 'fixture:forwarder-uk',
      store: 'London Hub Forwarder (Demo Fixture)',
      store_country: 'GB',
      url: 'https://www.juno.co.uk',
      title: 'Dave Lee — Z Records Presents Broken Beat 2xLP [ZEDDLP050]',
      format: '2xLP Vinyl',
      condition_raw: 'NM',
      condition_goldmine: 'NM',
      grade_flags: [],
      price: 45,
      currency: 'USD',
      price_zar: Math.round(45 * fxRateUsd * 100) / 100,
      in_stock: true,
      ships_to: 'forwarder',
      shipping_zar: Math.round(23 * fxRateUsd * 100) / 100,
      image: null,
      match_score: 95,
      landed: {
        customs: l2.customs,
        duty: l2.duty,
        atv: l2.atv,
        import_vat: l2.importVat,
        clearance: l2.clearance,
        total: l2.total,
        regime: l2.regime,
      },
      fetched_at: now,
      forwarder_hub: 'UK',
    },
    {
      id: 'fixture:local-za',
      store: 'Afrosynth Records (Demo Fixture)',
      store_country: 'ZA',
      url: 'https://www.afrosynth.co.za',
      title: 'Dave Lee — Z Records Presents Broken Beat 2xLP',
      format: '2xLP Vinyl',
      condition_raw: 'EX+',
      condition_goldmine: 'VG+',
      grade_flags: ['Seller EX grade aligned to Goldmine VG+'],
      price: 850,
      currency: 'ZAR',
      price_zar: 850,
      in_stock: true,
      ships_to: 'local',
      shipping_zar: 60,
      image: null,
      match_score: 90,
      landed: {
        customs: l3.customs,
        duty: l3.duty,
        atv: l3.atv,
        import_vat: l3.importVat,
        clearance: l3.clearance,
        total: l3.total,
        regime: l3.regime,
      },
      fetched_at: now,
    },
  ];

  const excluded = [
    {
      reason: 'Hidden CD listing (you searched for Vinyl)',
      listing: {
        ...listings[0]!,
        id: 'fixture:cd-excluded',
        title: 'Dave Lee — Z Records Presents Broken Beat (2xCD)',
        format: 'CD',
        price: 18,
        price_zar: Math.round(18 * fxRateUsd * 100) / 100,
        excluded_reason: 'Hidden CD listing (you searched for Vinyl)',
      },
    },
  ];

  return { listings, excluded };
}

async function triggerDeepScanDispatch(
  env: Env,
  jobId: string,
  query: string,
  fp: FingerprintData,
  ipHash: string,
): Promise<boolean> {
  if (!env.GH_DISPATCH_TOKEN || !env.GH_OWNER || env.GH_OWNER === '<github-owner>') {
    return false;
  }
  const allowed = await sharedGovernor.canDispatchDeepScan(env.VINYLX_CACHE, ipHash);
  if (!allowed) return false;

  const res = await fetch(
    `https://api.github.com/repos/${env.GH_OWNER}/${env.GH_REPO}/dispatches`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.GH_DISPATCH_TOKEN}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'VinylX-AI/1.0',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        event_type: 'deep-scan',
        client_payload: { jobId, query, fingerprint: fp },
      }),
    },
  );
  if (res.ok || res.status === 204) {
    await sharedGovernor.recordDeepScan(env.VINYLX_CACHE, ipHash);
    await sharedGovernor.putKv(
      env.VINYLX_CACHE,
      `job:${jobId}`,
      JSON.stringify({ status: 'queued', ts: Date.now() }),
      { expirationTtl: 86400, mandatory: true },
    );
    return true;
  }
  return false;
}

export async function search(c: Context<{ Bindings: Env; Variables: { budget: RequestBudget } }>) {
  const budget = c.get('budget');
  const fpKey = c.req.query('fp') ?? '';
  const query = c.req.query('q') ?? '';
  const isDemo = c.req.query('demo') === '1';

  let fp: FingerprintData | null = null;
  if (fpKey) {
    fp = await c.env.VINYLX_CACHE.get<FingerprintData>(fpKey, 'json');
  }

  if (!fp && query) {
    fp = {
      artist: query.includes(' - ') ? (query.split(' - ')[0]?.trim() || 'Unknown Artist') : 'Unknown Artist',
      title: query.includes(' - ') ? (query.split(' - ').slice(1).join(' - ').trim() || query) : query,
      format: 'Vinyl',
      press_year: null,
      label: null,
      catalog_no: null,
      barcode_ean: /^\d{8}$|^\d{12,14}$/.test(query.trim()) ? query.trim() : null,
      discogs_release_id: null,
      confidence: 0.6,
    };
  }

  if (!fp) {
    return c.json({ error: 'Missing search fingerprint or query' }, 400);
  }

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        controller.enqueue(encodeSse({ type: 'fingerprint', fingerprint: fp! }));
        const fx = await getLatestFx(c.env, budget);

        // C16: Demo fixture EAN 5060162575605 returns graceful no-match unless explicit demo=1 preview mode
        if (fp!.barcode_ean === DEMO_FIXTURE_EAN && !isDemo) {
          controller.enqueue(
            encodeSse({
              type: 'progress',
              message: 'No exact pressing match found for this barcode.',
            }),
          );
          controller.enqueue(encodeSse({ type: 'done', total: 0, hidden: 0 }));
          controller.close();
          return;
        }

        if (isDemo) {
          const demo = buildDemoFixtureListings(fx.rates.USD ?? 17.6791);
          for (const item of demo.listings) {
            controller.enqueue(encodeSse({ type: 'listing', listing: item }));
          }
          for (const ex of demo.excluded) {
            controller.enqueue(encodeSse({ type: 'excluded', listing: ex.listing, reason: ex.reason }));
          }
          controller.enqueue(
            encodeSse({ type: 'done', total: demo.listings.length, hidden: demo.excluded.length }),
          );
          controller.close();
          return;
        }

        const cacheKey = `search:v1:${(fpKey || query).toLowerCase()}`;
        const cached = await cacheGetJson<{
          listings: ListingData[];
          excluded: Array<{ listing: ListingData; reason: string }>;
        }>(cacheKey, budget);

        if (cached) {
          for (const item of cached.listings) {
            controller.enqueue(encodeSse({ type: 'listing', listing: item }));
          }
          for (const ex of cached.excluded) {
            controller.enqueue(encodeSse({ type: 'excluded', listing: ex.listing, reason: ex.reason }));
          }
          controller.enqueue(
            encodeSse({ type: 'done', total: cached.listings.length, hidden: cached.excluded.length }),
          );
          controller.close();
          return;
        }

        controller.enqueue(
          encodeSse({ type: 'progress', message: 'Checking live stores worldwide…' }),
        );

        const { listings, excluded } = await fanOutLiveStores(fp!, fx, c.env, budget);

        // Optional Discogs authenticated release link-out with ZAR floor estimate (never scraping)
        const discogs = await searchDiscogsRelease(
          `${fp!.artist !== 'Unknown Artist' ? fp!.artist : ''} ${fp!.title}`.trim(),
          c.env,
          budget,
        );
        if (discogs && discogs.lowest_price_zar && discogs.lowest_price_zar > 0) {
          const shipZar = Math.round(22 * (fx.rates.USD ?? 17.6791) * 100) / 100;
          const landed = landedCost({ itemZar: discogs.lowest_price_zar, shipZar });
          listings.push({
            id: `discogs:${discogs.id}`,
            store: 'Marketplace Sellers',
            store_country: 'US',
            url: discogs.uri,
            title: discogs.title,
            format: 'Vinyl',
            condition_raw: 'VG+',
            condition_goldmine: 'VG+',
            grade_flags: [],
            price: discogs.lowest_price_zar,
            currency: 'ZAR',
            price_zar: Math.round(discogs.lowest_price_zar * 100) / 100,
            in_stock: (discogs.num_for_sale ?? 1) > 0,
            ships_to: 'unknown',
            shipping_zar: shipZar,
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

        listings.sort((a, b) => a.landed.total - b.landed.total);

        for (const item of listings) {
          controller.enqueue(encodeSse({ type: 'listing', listing: item }));
        }
        for (const ex of excluded) {
          controller.enqueue(encodeSse({ type: 'excluded', listing: ex.listing, reason: ex.reason }));
        }

        await cachePutJson(cacheKey, { listings, excluded }, 900, budget);

        let scanJobId: string | undefined;
        if (listings.length === 0) {
          const candidateId = crypto.randomUUID();
          const ip = c.req.header('CF-Connecting-IP') ?? 'local';
          const dispatched = await triggerDeepScanDispatch(
            c.env,
            candidateId,
            query || `${fp!.artist} ${fp!.title}`,
            fp!,
            ip,
          );
          if (dispatched) {
            scanJobId = candidateId;
            controller.enqueue(
              encodeSse({
                type: 'progress',
                message: 'Checking live stores worldwide…',
                scanJobId,
              }),
            );
          }
        }

        controller.enqueue(
          encodeSse({
            type: 'done',
            total: listings.length,
            hidden: excluded.length,
            ...(scanJobId ? { scanJobId } : {}),
          }),
        );
        controller.close();
      } catch {
        controller.enqueue(
          encodeSse({
            type: 'error',
            message: 'Busy right now — try again in a few seconds.',
          }),
        );
        controller.close();
      }
    },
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
