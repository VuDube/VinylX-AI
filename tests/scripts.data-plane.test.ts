import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { parseDiscogsXmlStream } from '../scripts/discogs-dumps.mjs';
import { bucketKey, MAX_SHARD_BYTES, writeBoundedShards } from '../scripts/shard.mjs';

describe('GitHub Actions data-plane scripts', () => {
  it('filters vinyl-only releases from Discogs XML stream and drops CDs', async () => {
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
    const { buckets, popular, count } = await parseDiscogsXmlStream(Readable.from([sampleXml]));
    expect(count).toBe(1);
    expect(popular.length).toBe(1);
    expect(popular[0]?.discogs_id).toBe(249504);
    expect(popular[0]?.catno).toBe('ZEDDLP050');
    const b = bucketKey('Dave Lee', 'Z Records Presents Broken Beat');
    expect(buckets.get(b)?.length).toBe(1);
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
