import fs from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { probeStore, type StoreConfigEntry } from '../worker/connectors/stores';
import type { Env, KVNamespaceLike } from '../worker/env';
import { isAllowedImageHost } from '../worker/routes/img';
import type { FingerprintData, FxRatesData } from '../shared/types';

class MemoryKv implements KVNamespaceLike {
  readonly data = new Map<string, string>();
  async get<T = unknown>(key: string, options?: { type?: string } | 'text' | 'json'): Promise<T | null> {
    const v = this.data.get(key);
    if (!v) return null;
    const mode = typeof options === 'string' ? options : options?.type ?? 'text';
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

describe('Connectors policy & SSRF allowlist (C8 / C19)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('allows only verified cover/image hosts and blocks SSRF targets', () => {
    expect(isAllowedImageHost('coverartarchive.org')).toBe(true);
    expect(isAllowedImageHost('ia800100.us.archive.org')).toBe(true);
    expect(isAllowedImageHost('i.discogs.com')).toBe(true);
    expect(isAllowedImageHost('is1-ssl.mzstatic.com')).toBe(true);
    expect(isAllowedImageHost('localhost')).toBe(false);
    expect(isAllowedImageHost('169.254.169.254')).toBe(false);
    expect(isAllowedImageHost('evil.example.com')).toBe(false);
  });

  it('marks store blocked on 429 or 403 and skips future probes without hammering', async () => {
    const kv = new MemoryKv();
    const env: Env = {
      VINYLX_CACHE: kv,
      AI_GATEWAY_ID: 'vinylx',
      GH_OWNER: 'vinylx-ai',
      GH_REPO: 'vinylx-ai',
      DISPLAY_CURRENCY_DEFAULT: 'ZAR',
    };
    const store: StoreConfigEntry = {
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
    expect(fetchMock).toHaveBeenCalledTimes(1); // Skipped without hammering
  });

  it('contains no Discogs marketplace scraping or legacy eBay Finding API URLs (C8)', () => {
    const discogsSrc = fs.readFileSync('worker/connectors/discogs.ts', 'utf8');
    expect(discogsSrc).not.toMatch(/discogs\.com\/sell\//i);
    expect(discogsSrc).not.toMatch(/svcs\.ebay\.com\/services\/search\/FindingService/i);
  });
});
