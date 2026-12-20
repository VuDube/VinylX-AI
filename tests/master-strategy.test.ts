import { describe, expect, it } from 'vitest';
import { DEMO_FIXTURE_EAN } from '../shared/ean';
import { routeQrPayload } from '../shared/qr-router';
import { parseQueryFallbackLocal } from '../src/lib/ai-worker';
import { createBarcodeVoter, isSelfHostedZxingWasmConfigured } from '../src/lib/barcode';
import { extractSceneTextNeuralOcr, isNeuralSceneOcrConfigured } from '../src/lib/ocr';
import { classifyQueryIntent, deterministicHeuristicParse } from '../worker/lib/ai-schemas';
import { splitReleaseArtifacts } from '../scripts/publish.mjs';
import { mapWikidataBindings } from '../scripts/wikidata-enrich.mjs';

describe('Master Strategy Sprints A–E unit verification', () => {
  it('classifies query intents accurately and never marks artist-only queries as Unknown Artist', () => {
    expect(classifyQueryIntent('Miles Davis')).toBe('artist_only');
    expect(classifyQueryIntent('Radiohead')).toBe('artist_only');
    expect(classifyQueryIntent('Miles Davis - Kind of Blue')).toBe('artist_title');
    expect(classifyQueryIntent('Kind of Blue by Miles Davis')).toBe('artist_title');
    expect(classifyQueryIntent('WARPLP180')).toBe('catno');
    expect(classifyQueryIntent(DEMO_FIXTURE_EAN)).toBe('barcode');
    expect(classifyQueryIntent('Blue Note Japanese pressing')).toBe('descriptive');
    expect(classifyQueryIntent('So What track')).toBe('song_only');

    const artistParsed = deterministicHeuristicParse('Miles Davis');
    expect(artistParsed.artist).toBe('Miles Davis');
    expect(artistParsed.artist).not.toBe('Unknown Artist');
    expect(artistParsed.title).toBe('Miles Davis');

    const byParsed = deterministicHeuristicParse('Sorcerer by Miles Davis');
    expect(byParsed.artist).toBe('Miles Davis');
    expect(byParsed.title).toBe('Sorcerer');

    // Offline local parser mirrors server intent rules
    const localArtist = parseQueryFallbackLocal('Miles Davis');
    expect(localArtist?.artist).toBe('Miles Davis');
    expect(localArtist?.query_intent).toBe('artist_only');

    const localBy = parseQueryFallbackLocal('Kind of Blue by Miles Davis');
    expect(localBy?.artist).toBe('Miles Davis');
    expect(localBy?.title).toBe('Kind of Blue');
    expect(localBy?.query_intent).toBe('artist_title');
  });

  it('routes QR payloads safely without running EAN checksums on URLs or catalog numbers', () => {
    expect(routeQrPayload(DEMO_FIXTURE_EAN)).toEqual({
      kind: 'barcode',
      value: DEMO_FIXTURE_EAN,
      label: 'Barcode',
    });

    expect(routeQrPayload('https://www.discogs.com/release/123456-Miles-Davis')).toEqual({
      kind: 'text',
      value: 'discogs 123456',
      label: 'Catalog ID',
    });

    expect(
      routeQrPayload('https://musicbrainz.org/release/12345678-1234-1234-1234-1234567890ab'),
    ).toEqual({
      kind: 'text',
      value: '12345678-1234-1234-1234-1234567890ab',
      label: 'Release ID',
    });

    expect(routeQrPayload('WARPLP180')).toEqual({
      kind: 'text',
      value: 'WARPLP180',
      label: 'Text',
    });

    // Unsafe schemes must always be rejected
    expect(routeQrPayload('javascript:alert(1)')).toBeNull();
    expect(routeQrPayload('data:text/html,<script>alert(1)</script>')).toBeNull();
  });

  it('requires multi-frame confirmation for 1D barcodes but passes QR hits immediately', () => {
    const voter = createBarcodeVoter(2);
    const barcodeHit = {
      rawValue: DEMO_FIXTURE_EAN,
      format: 'EAN_13',
      isQr: false,
      engine: 'zxing-worker' as const,
    };
    expect(voter.push(barcodeHit)).toBeNull();
    expect(voter.push(barcodeHit)).toEqual(barcodeHit);

    const qrHit = {
      rawValue: 'WARPLP180',
      format: 'QR_CODE',
      isQr: true,
      engine: 'zxing-worker' as const,
    };
    expect(voter.push(qrHit)).toEqual(qrHit);
  });

  it('keeps optional self-hosted WASM barcode and neural scene-text OCR adapters honestly disabled when unconfigured', async () => {
    expect(isSelfHostedZxingWasmConfigured()).toBe(false);
    expect(isNeuralSceneOcrConfigured()).toBe(false);
    await expect(extractSceneTextNeuralOcr('data:image/png;base64,AA==')).resolves.toBe('');
  });

  it('maps Wikidata SPARQL label bindings and separates Parquet analytics from JSON shards', () => {
    const mapped = mapWikidataBindings([
      {
        label: { value: 'http://www.wikidata.org/entity/Q386209' },
        labelLabel: { value: 'Blue Note Records' },
        countryLabel: { value: 'United States' },
        mbid: { value: 'a3c74d56-9d5a-4d7c-9c74-9641dc1bc9b0' },
        discogsId: { value: '281' },
      },
      {
        labelLabel: { value: 'Missing ID' },
      },
    ]);
    expect(mapped).toHaveLength(1);
    expect(mapped[0]).toMatchObject({
      discogs_label_id: '281',
      name: 'Blue Note Records',
      country: 'United States',
    });

    const split = splitReleaseArtifacts([
      'out/index/releases-ab.json',
      'out/index/barcode-map-01.json',
      'out/index/popular.json',
      'out/index/vinyl-releases.parquet',
    ]);
    expect(split).toEqual({
      shards: ['releases-ab.json', 'barcode-map-01.json'],
      analytics: ['vinyl-releases.parquet'],
      popular: 'popular.json',
    });
  });
});
