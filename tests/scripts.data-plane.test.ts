import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { parseDiscogsXmlStream } from '../scripts/discogs-dumps.mjs';
import {
  currencyForStore,
  normalizeShopifyProduct,
  normalizeWooProduct,
  toShardRecord,
} from '../scripts/normalize.mjs';
import { computeNextReleaseTag } from '../scripts/publish.mjs';
import { bucketKey, MAX_SHARD_BYTES, writeBoundedShards } from '../scripts/shard.mjs';
import { ShardRecordSchema } from '../shared/schemas';

describe('GitHub Actions data-plane scripts', () => {
  it('filters vinyl-only releases from Discogs XML stream, drops CDs, and builds barcode/catno maps', async () => {
    const sampleXml = `
      <releases>
        <release id="249504">
          <artists><artist><name>Dave Lee</name></artist></artists>
          <title>Z Records Presents Broken Beat</title>
          <labels><label name="Z Records" catno="ZEDDLP050" /></labels>
          <formats><format name="Vinyl" /><format name="LP" /></formats>
          <released>2022-05-01</released>
          <country>UK</country>
          <identifiers><identifier type="Barcode" value="5060162575605" /></identifiers>
        </release>
        <release id="999001">
          <artists><artist><name>Example Artist</name></artist></artists>
          <title>Digital Album CD</title>
          <labels><label name="Test" catno="CD01" /></labels>
          <formats><format name="CD" /></formats>
        </release>
      </releases>
    `;
    const { buckets, barcodeBuckets, catnoBuckets, popular, count } = await parseDiscogsXmlStream(
      Readable.from([sampleXml]),
    );
    expect(count).toBe(1);
    expect(popular.length).toBe(1);
    expect(popular[0]?.discogs_id).toBe(249504);
    expect(popular[0]?.catno).toBe('ZEDDLP050');
    const b = bucketKey('Dave Lee', 'Z Records Presents Broken Beat');
    expect(buckets.get(b)?.length).toBe(1);
    expect(barcodeBuckets.get('05')?.[0]?.barcode).toBe('5060162575605');
    expect(catnoBuckets.size).toBe(1);
  });

  it('produces ShardRecordSchema-compatible records with store country currencies and decoded Woo titles', () => {
    expect(currencyForStore({ country: 'GB' })).toBe('GBP');
    expect(currencyForStore({ country: 'DE' })).toBe('EUR');
    expect(currencyForStore({ country: 'ZA' })).toBe('ZAR');
    expect(currencyForStore({ country: 'JP' })).toBe('JPY');

    const shopifyNorm = normalizeShopifyProduct(
      {
        id: 101,
        title: 'Miles Davis: Kind Of Blue LP',
        handle: 'kind-of-blue-lp',
        vendor: 'Miles Davis',
        tags: ['Sealed'],
        variants: [{ price: '27.95', available: true, sku: 'CS8163' }],
      },
      {
        id: 'turntable-lab',
        name: 'Turntable Lab',
        base_url: 'https://www.turntablelab.com',
        country: 'US',
        default_currency: 'USD',
        default_shipping_orig: 28,
        shipping_flat_zar: null,
      },
    );
    const shopifyShard = ShardRecordSchema.parse(toShardRecord(shopifyNorm));
    expect(shopifyShard.currency).toBe('USD');
    expect(shopifyShard.condition_goldmine).toBe('M');

    const wooNorm = normalizeWooProduct(
      {
        id: 202,
        name: 'Miles Davis &#8211; &#8216;Round About Midnight LP',
        permalink: 'https://mrvinyl.co.za/shop/round-about-midnight/',
        is_in_stock: true,
        prices: { price: '59900', currency_code: 'ZAR', currency_minor_unit: 2 },
        sku: '889854345211',
      },
      {
        id: 'mr-vinyl',
        name: 'Mr Vinyl',
        base_url: 'https://mrvinyl.co.za',
        country: 'ZA',
        default_currency: 'ZAR',
        default_shipping_orig: 99,
        shipping_flat_zar: 99,
      },
    );
    const wooShard = ShardRecordSchema.parse(toShardRecord(wooNorm));
    expect(wooShard.title).toBe('Miles Davis – ‘Round About Midnight LP');
    expect(wooShard.condition_goldmine).toBeNull();
    expect(wooShard.shipping_zar).toBe(99);
  });

  it('computes sequential release tags data-YYYY.MM.DD-N without same-hour collisions', () => {
    const d = new Date('2026-12-18T09:30:00Z');
    expect(computeNextReleaseTag([], d)).toBe('data-2026.12.18-1');
    expect(computeNextReleaseTag(['data-2026.12.18-1', 'data-2026.12.18-2'], d)).toBe(
      'data-2026.12.18-3',
    );
  });

  it('writes bounded shards strictly under the 20 MB jsDelivr cap', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vinylx-shards-'));
    try {
      const map = new Map<string, Array<{ id: number; title: string }>>();
      map.set('ab', [{ id: 1, title: 'Sample LP' }]);
      const files = writeBoundedShards(map, tmpDir, 'test');
      expect(files.length).toBe(1);
      const stat = fs.statSync(files[0]!);
      expect(stat.size).toBeLessThanOrEqual(MAX_SHARD_BYTES);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
