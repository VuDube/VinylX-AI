import fs from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { StoreConfigItem } from '../shared/config';
import type { FingerprintData, FxRatesData, ListingData } from '../shared/types';
import { spotRefreshWithBrowserRun } from '../worker/connectors/browser-run';
import { searchEbayBrowse } from '../worker/connectors/ebay';
import { getLatestFx } from '../worker/connectors/fx';
import { probeStore, STORE_REGISTRY } from '../worker/connectors/stores';
import type { Env, KVNamespaceLike } from '../worker/env';
import { auditListingWithAi, transcribeVoiceWithWhisper } from '../worker/lib/ai';
import { buildCdnShardUrls, fetchLatestManifest } from '../worker/lib/manifest';
import { isPrivateOrLoopbackHost } from '../worker/lib/security';
import { isAllowedImageHost } from '../worker/routes/img';
import { applySpotRefreshToListings } from '../worker/routes/search';

class MemoryKv implements KVNamespaceLike {
  readonly data = new Map<string, string>();
  async get<T = unknown>(
    key: string,
    options?: { type?: string } | 'text' | 'json',
  ): Promise<T | null> {
    const v = this.data.get(key);
    if (!v) return null;
    const mode = typeof options === 'string' ? options : (options?.type ?? 'text');
    return (mode === 'json' ? JSON.parse(v) : v) as T;
  }
  async put(key: string, value: string): Promise<void> {
    this.data.set(key, value);
  }
}

const SAMPLE_FP: FingerprintData = {
  artist: 'Dave Lee',
  title: 'Z Records Presents Broken Beat',
  format: 'Vinyl',
  press_year: 2024,
  label: 'Z Records',
  catalog_no: 'ZEDDLP050',
  barcode_ean: null,
  discogs_release_id: null,
  confidence: 0.9,
};

const SAMPLE_FX: FxRatesData = {
  base: 'ZAR',
  date: '2026-12-17',
  source: 'ECB',
  rates: { ZAR: 1, USD: 17.6791, GBP: 22.5841 },
};

function makeEnv(kv = new MemoryKv(), overrides: Partial<Env> = {}): Env {
  return {
    VINYLX_CACHE: kv,
    AI_GATEWAY_ID: 'vinylx',
    GH_OWNER: 'vinylx-test',
    GH_REPO: 'vinylx-ai',
    DISPLAY_CURRENCY_DEFAULT: 'ZAR',
    ...overrides,
  };
}

describe('Connectors policy, SSRF allowlist, FX fallback, manifest & optional adapters', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('allows only verified §9.8 image hosts and blocks private/loopback SSRF targets', () => {
    expect(isAllowedImageHost('coverartarchive.org')).toBe(true);
    expect(isAllowedImageHost('ia800100.us.archive.org')).toBe(true);
    expect(isAllowedImageHost('i.discogs.com')).toBe(true);
    expect(isAllowedImageHost('is1-ssl.mzstatic.com')).toBe(true);
    expect(isAllowedImageHost('cdn.shopify.com')).toBe(true);
    expect(isAllowedImageHost('localhost')).toBe(false);
    expect(isAllowedImageHost('169.254.169.254')).toBe(false);
    expect(isAllowedImageHost('127.0.0.1')).toBe(false);
    expect(isAllowedImageHost('evil.example.com')).toBe(false);
    expect(isPrivateOrLoopbackHost('::1')).toBe(true);
    expect(isPrivateOrLoopbackHost('10.0.0.1')).toBe(true);
    expect(isPrivateOrLoopbackHost('192.168.1.10')).toBe(true);
  });

  it('loads unified 12 stores from YAML config bundle', () => {
    expect(STORE_REGISTRY.length).toBeGreaterThanOrEqual(12);
    expect(STORE_REGISTRY.some((s) => s.id === 'record-mad')).toBe(true);
    expect(STORE_REGISTRY.some((s) => s.id === 'afrosynth')).toBe(true);
  });

  it('marks store blocked on 429 or 403 and skips future probes without hammering', async () => {
    const env = makeEnv();
    const store: StoreConfigItem = {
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
    };

    const fetchMock = vi.fn().mockResolvedValue(new Response('Too Many Requests', { status: 429 }));
    vi.stubGlobal('fetch', fetchMock);

    const first = await probeStore(store, SAMPLE_FP, SAMPLE_FX, env);
    expect(first.status).toBe('blocked');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const second = await probeStore(store, SAMPLE_FP, SAMPLE_FX, env);
    expect(second.status).toBe('blocked');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('falls back cleanly across the 3 FX providers (Frankfurter -> ER-API -> Currency-API)', async () => {
    const env = makeEnv();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('Down', { status: 503 }))
      .mockResolvedValueOnce(new Response('Down', { status: 502 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            date: '2026-12-18',
            zar: { usd: 0.056, eur: 0.052, gbp: 0.044, aud: 0.088, jpy: 8.6 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );
    vi.stubGlobal('fetch', fetchMock);

    const fx = await getLatestFx(env, undefined, true);
    expect(fx.source).toBe('Currency-API');
    expect(fx.rates.USD).toBeCloseTo(17.8571, 3);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('validates manifest schema and resolves jsDelivr CDN shard URLs with raw fallback', async () => {
    const env = makeEnv();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            tag: 'data-2026.12.18-05',
            generated_at: '2026-12-18T05:00:00Z',
            shards: ['releases-a4-0.json'],
            popular: 'popular.json',
          }),
          { status: 200 },
        ),
      ),
    );
    const manifest = await fetchLatestManifest(env, undefined, true);
    expect(manifest?.tag).toBe('data-2026.12.18-05');
    const urls = buildCdnShardUrls('vinylx-test', 'vinylx-ai', manifest!.tag, 'popular.json');
    expect(urls[0]).toBe(
      'https://cdn.jsdelivr.net/gh/vinylx-test/vinylx-ai@data-2026.12.18-05/popular.json',
    );
    expect(urls[1]).toContain('raw.githubusercontent.com/vinylx-test/vinylx-ai/data-2026.12.18-05');
  });

  it('keeps optional eBay, Browser Run, and Whisper adapters inert when unconfigured/disabled', async () => {
    const env = makeEnv();
    const ebay = await searchEbayBrowse(SAMPLE_FP, SAMPLE_FX, env);
    expect(ebay.listings).toEqual([]);
    expect(await spotRefreshWithBrowserRun('https://example.com', env)).toBeNull();
    expect(await transcribeVoiceWithWhisper(env, 'dGVzdA==')).toBeNull();
  });

  it('parses AI P_AUDITOR verdict schema cleanly without rewriting numbers', async () => {
    const env = makeEnv(new MemoryKv(), {
      LOCAL_GEMINI_RUNNER: async () =>
        JSON.stringify({
          verdict: 'reject',
          reason_code: 'cd_mismatch',
          note: 'Compact disc edition detected',
        }),
    });
    const verdict = await auditListingWithAi(env, SAMPLE_FP, {
      id: 'test-1',
      store: 'Example',
      store_country: 'GB',
      url: 'https://example.com/item',
      title: 'Dave Lee Broken Beat CD',
      format: 'CD',
      condition_raw: 'New',
      condition_goldmine: 'M',
      grade_flags: [],
      price: 12,
      currency: 'GBP',
      price_zar: 270,
      in_stock: true,
      ships_to: 'direct',
      shipping_zar: 150,
      image: null,
      match_score: 55,
      landed: {
        customs: 420,
        duty: 84,
        atv: null,
        import_vat: 75.6,
        clearance: 150,
        total: 729.6,
        regime: 'de_minimis',
      },
      fetched_at: new Date().toISOString(),
    });
    expect(verdict?.verdict).toBe('reject');
    expect(verdict?.reason_code).toBe('cd_mismatch');
  });

  it('contains no Discogs marketplace scraping or legacy eBay Finding API URLs (C8)', () => {
    const discogsSrc = fs.readFileSync('worker/connectors/discogs.ts', 'utf8');
    const ebaySrc = fs.readFileSync('worker/connectors/ebay.ts', 'utf8');
    expect(discogsSrc).not.toMatch(/discogs\.com\/sell\//i);
    expect(ebaySrc).not.toMatch(/svcs\.ebay\.com\/services\/search\/FindingService/i);
  });

  it('applies Browser Run spot refresh to search listings only when enabled and re-sorts landed totals', async () => {
    const baseListing: ListingData = {
      id: 'store:a',
      store: 'Store A',
      store_country: 'GB',
      url: 'https://example-store.com/products/broken-beat',
      title: 'Broken Beat LP',
      format: 'Vinyl',
      condition_raw: 'New',
      condition_goldmine: 'M',
      grade_flags: [],
      price: 35,
      currency: 'GBP',
      price_zar: 790.44,
      in_stock: true,
      ships_to: 'direct',
      shipping_zar: 300,
      image: null,
      match_score: 95,
      landed: {
        customs: 1090.44,
        duty: 0,
        atv: 1199.48,
        import_vat: 179.92,
        clearance: 150,
        total: 1420.36,
        regime: 'standard',
      },
      fetched_at: '2026-12-17T00:00:00.000Z',
    };
    const staleListing: ListingData = {
      ...baseListing,
      id: 'store:b',
      store: 'Store B',
      url: 'https://other-store.com/products/broken-beat',
      price: 40,
      price_zar: 903.36,
      in_stock: false,
      ships_to: 'unknown',
      landed: {
        ...baseListing.landed,
        customs: 1203.36,
        total: 1550,
      },
    };

    const disabledEnv = makeEnv();
    const listDisabled = [{ ...baseListing }, { ...staleListing }];
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ result: { price: 15, currency: 'GBP', in_stock: true } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await applySpotRefreshToListings(listDisabled, SAMPLE_FX, disabledEnv);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(listDisabled[1]?.in_stock).toBe(false);

    const enabledEnv = makeEnv(new MemoryKv(), {
      ENABLE_BROWSER_RUN: 'true',
      CLOUDFLARE_ACCOUNT_ID: 'acct-test',
      CLOUDFLARE_API_TOKEN: 'tok-test',
    });
    const listEnabled = [{ ...baseListing }, { ...staleListing }];
    await applySpotRefreshToListings(listEnabled, SAMPLE_FX, enabledEnv);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(listEnabled[0]?.id).toBe('store:b');
    expect(listEnabled[0]?.in_stock).toBe(true);
    expect(listEnabled[0]?.price).toBe(15);
    expect(listEnabled[0]?.landed.total).toBeLessThan(listEnabled[1]?.landed.total ?? 0);
  });
});
