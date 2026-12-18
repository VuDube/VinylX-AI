import type { Page } from '@playwright/test';
import { landedCost } from '../../shared/landed-cost';
import type { FingerprintData, ListingData, SseEvent } from '../../shared/types';

export const TEST_FINGERPRINT: FingerprintData = {
  artist: 'Miles Davis',
  title: 'Kind of Blue',
  format: 'Vinyl',
  press_year: 1959,
  label: 'Columbia',
  catalog_no: 'CL 1355',
  barcode_ean: '074640135512',
  discogs_release_id: 123456,
  confidence: 0.96,
  cover_url: null,
  preview_url: 'https://audio-ssl.itunes.apple.com/itunes-assets/test-preview.m4a',
  track_name: 'So What',
  tracks: ['A1 · So What', 'A2 · Freddie Freeloader', 'A3 · Blue in Green'],
  market_range_zar: { low: 820, median: 1240, high: 1980 },
};

export function createTestListings(): {
  listings: ListingData[];
  excluded: Array<{ listing: ListingData; reason: string }>;
} {
  const usdRate = 17.6791;
  const gbpRate = 22.91;

  const itemUsZar = Math.round(45 * usdRate * 100) / 100;
  const shipUsZar = Math.round(28 * usdRate * 100) / 100;
  const usLanded = landedCost({ itemZar: itemUsZar, shipZar: shipUsZar });

  const itemUkZar = Math.round(32 * gbpRate * 100) / 100;
  const shipUkZar = Math.round(14 * gbpRate * 100) / 100;
  const ukLanded = landedCost({ itemZar: itemUkZar, shipZar: shipUkZar });

  const localLanded = landedCost({ itemZar: 850, shipZar: 60, local: true });

  const listings: ListingData[] = [
    {
      id: 'local-mr-vinyl',
      store: 'Mr Vinyl',
      store_country: 'ZA',
      url: 'https://mrvinyl.co.za/products/miles-davis-kind-of-blue',
      title: 'Miles Davis - Kind of Blue (LP Vinyl)',
      format: 'Vinyl',
      condition_raw: 'NM / Mint-',
      condition_goldmine: 'NM',
      grade_flags: [],
      price: 850,
      currency: 'ZAR',
      price_zar: 850,
      in_stock: true,
      ships_to: 'local',
      shipping_zar: 60,
      image: null,
      match_score: 94,
      landed: {
        customs: localLanded.customs,
        duty: localLanded.duty,
        atv: localLanded.atv,
        import_vat: localLanded.importVat,
        clearance: localLanded.clearance,
        total: localLanded.total,
        regime: localLanded.regime,
      },
      fetched_at: new Date().toISOString(),
    },
    {
      id: 'uk-juno',
      store: 'Juno Records',
      store_country: 'GB',
      url: 'https://www.juno.co.uk/products/miles-davis-kind-of-blue',
      title: 'Miles Davis - Kind of Blue (180g Vinyl LP)',
      format: 'Vinyl',
      condition_raw: 'M',
      condition_goldmine: 'M',
      grade_flags: [],
      price: 32,
      currency: 'GBP',
      price_zar: itemUkZar,
      in_stock: true,
      ships_to: 'forwarder',
      shipping_zar: shipUkZar,
      image: null,
      match_score: 92,
      landed: {
        customs: ukLanded.customs,
        duty: ukUk(ukLanded).duty,
        atv: ukLanded.atv,
        import_vat: ukLanded.importVat,
        clearance: ukLanded.clearance,
        total: ukLanded.total,
        regime: ukLanded.regime,
      },
      fetched_at: new Date().toISOString(),
    },
    {
      id: 'us-turntable',
      store: 'Turntable Lab',
      store_country: 'US',
      url: 'https://www.turntablelab.com/products/miles-davis-kind-of-blue-lp',
      title: 'Miles Davis: Kind Of Blue (Vinyl LP)',
      format: 'Vinyl',
      condition_raw: 'VG+',
      condition_goldmine: 'VG+',
      grade_flags: [],
      price: 45,
      currency: 'USD',
      price_zar: itemUsZar,
      in_stock: true,
      ships_to: 'direct',
      shipping_zar: shipUsZar,
      image: null,
      match_score: 90,
      landed: {
        customs: usLanded.customs,
        duty: usLanded.duty,
        atv: usLanded.atv,
        import_vat: usLanded.importVat,
        clearance: usLanded.clearance,
        total: usLanded.total,
        regime: usLanded.regime,
      },
      fetched_at: new Date().toISOString(),
    },
  ];

  const excluded = [
    {
      listing: {
        ...listings[2]!,
        id: 'excluded-cd',
        title: 'Miles Davis - Kind of Blue (Remastered CD)',
        format: 'CD',
        condition_raw: 'M',
        condition_goldmine: 'M' as const,
      },
      reason: 'CD Edition (Excluded)',
    },
  ];

  return { listings, excluded };
}

function ukUk<T>(v: T): T {
  return v;
}

export function encodeSseBatch(events: SseEvent[]): string {
  return events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join('');
}

export async function mockIdentifyAndSearch(page: Page): Promise<void> {
  const { listings, excluded } = createTestListings();

  await page.route('**/api/identify', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        fingerprint: TEST_FINGERPRINT,
        fingerprintKey: 'fp:test:kind-of-blue',
        aiUsed: true,
      }),
    });
  });

  await page.route('**/api/search*', async (route) => {
    const events: SseEvent[] = [
      { type: 'fingerprint', fingerprint: TEST_FINGERPRINT },
      ...listings.map((listing) => ({ type: 'listing' as const, listing })),
      ...excluded.map((ex) => ({ type: 'excluded' as const, ...ex })),
      { type: 'done', total: listings.length, hidden: excluded.length },
    ];
    await route.fulfill({
      status: 200,
      contentType: 'text/event-stream; charset=utf-8',
      body: encodeSseBatch(events),
    });
  });
}
