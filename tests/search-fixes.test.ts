import { afterEach, describe, expect, it, vi } from 'vitest';
import { assessListingMatch } from '../shared/matching';
import { IdentifyRequest } from '../shared/schemas';
import type { FingerprintData, SseEvent } from '../shared/types';
import { mapHttpStatusToCopy, streamSearchEvents } from '../src/lib/api';
import type { KVNamespaceLike } from '../worker/env';
import { deterministicHeuristicParse } from '../worker/lib/ai-schemas';
import { QuotaGovernor } from '../worker/lib/quota';

class SimpleKv implements KVNamespaceLike {
  readonly data = new Map<string, string>();
  async get<T = unknown>(
    key: string,
    options?: { type?: string } | 'text' | 'json',
  ): Promise<T | null> {
    const val = this.data.get(key);
    if (val === undefined) return null;
    const mode = typeof options === 'string' ? options : (options?.type ?? 'text');
    return (mode === 'json' ? JSON.parse(val) : val) as T;
  }
  async put(key: string, value: string): Promise<void> {
    this.data.set(key, value);
  }
}

describe('Phase B/C regression tests', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('rejects empty turnstile_token in IdentifyRequest schema', () => {
    const bad = IdentifyRequest.safeParse({
      kind: 'text',
      text: 'Miles Davis Kind of Blue',
      turnstile_token: '',
    });
    expect(bad.success).toBe(false);

    const good = IdentifyRequest.safeParse({
      kind: 'text',
      text: 'Miles Davis Kind of Blue',
      turnstile_token: 'valid-token-value',
    });
    expect(good.success).toBe(true);
  });

  it('preserves pressing descriptors and lowers confidence when AI is unavailable', () => {
    const parsed = deterministicHeuristicParse('Blue Note Japanese pressing');
    expect(parsed.title).toContain('Japanese pressing');
    expect(parsed.confidence).toBeLessThan(0.5);

    const album = deterministicHeuristicParse('Miles Davis Kind of Blue LP');
    expect(album.title).toBe('Miles Davis Kind of Blue');
  });

  it('excludes audio gear and merch terms from vinyl matches', () => {
    const fp: FingerprintData = {
      artist: 'Miles Davis',
      title: 'Kind of Blue',
      format: 'Vinyl',
      press_year: 1959,
      label: 'Columbia',
      catalog_no: 'CL 1355',
      barcode_ean: null,
      discogs_release_id: null,
      confidence: 0.9,
    };

    for (const title of [
      'Miles Davis Kind of Blue T-Shirt',
      'Miles Davis Kind of Blue Slipmat',
      'Miles Davis Kind of Blue Poster',
      'Pro-Ject CD Player Box DS3',
      'Turntable Replacement Stylus Cartridge',
    ]) {
      const res = assessListingMatch(fp, { title, format: 'Merch' });
      expect(res.accepted).toBe(false);
    }

    const fallbackFp: FingerprintData = {
      ...fp,
      artist: 'Unknown Artist',
      title: 'Miles Davis Kind of Blue',
      catalog_no: null,
    };
    const match = assessListingMatch(fallbackFp, {
      title: 'Miles Davis: Kind Of Blue (Mono 180g) Vinyl LP',
      format: '_music-funk Jazz Vinyl',
      label: 'Miles Davis',
    });
    expect(match.accepted).toBe(true);
    expect(match.score).toBeGreaterThanOrEqual(70);
  });

  it('flushes QuotaGovernor KV batch without double-counting isolate writes', async () => {
    const kv = new SimpleKv();
    const gov = new QuotaGovernor();
    const day = '2026-12-18';

    for (let i = 0; i < 10; i += 1) {
      await gov.putKv(kv, `k:${i}`, '1', { day });
    }
    const snap = gov.getSnapshot();
    const stored = await kv.get<number>(`budget:${day}`, 'json');
    expect(stored).toBe(11);
    expect(snap.isolateKvWrites).toBe(11);
  });

  it('parses CRLF-delimited SSE frames and maps HTTP 403/429 cleanly', async () => {
    const received: SseEvent[] = [];
    const crlfBody =
      'data: {"type":"progress","message":"Checking"}\r\n\r\ndata: {"type":"done","total":0,"hidden":0}';
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(crlfBody, {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream' },
        }),
      ),
    );

    await streamSearchEvents({ query: 'test' }, (evt) => received.push(evt));
    expect(received.map((e) => e.type)).toEqual(['progress', 'done']);

    expect(mapHttpStatusToCopy(429)).toMatch(/Too many searches/i);
    expect(mapHttpStatusToCopy(403)).toMatch(/Verification did not complete/i);
  });
});
