import { describe, expect, it } from 'vitest';
import { assessListingMatch } from '../shared/matching';
import type { FingerprintData } from '../shared/types';

const FP: FingerprintData = {
  artist: 'Dave Lee',
  title: 'Z Records Presents Broken Beat',
  format: 'Vinyl',
  press_year: 2024,
  label: 'Z Records',
  catalog_no: 'ZEDDLP050',
  barcode_ean: '5060162575605',
  discogs_release_id: 123456,
  confidence: 0.9,
};

describe('Matching & format guard (§9.9)', () => {
  it('excludes CD and digital listings into hidden accordion', () => {
    const res = assessListingMatch(FP, {
      title: 'Dave Lee - Z Records Presents Broken Beat (CD Album)',
      format: 'CD',
      barcode: '5060162575605',
    });
    expect(res.accepted).toBe(false);
    expect(res.excludedReason).toBe('Hidden CD listing (you searched for Vinyl)');
  });

  it('scores exact barcode match at 100', () => {
    const res = assessListingMatch(FP, {
      title: 'Dave Lee - Z Records Presents Broken Beat 2xLP',
      format: 'Vinyl',
      barcode: '5060162575605',
    });
    expect(res.accepted).toBe(true);
    expect(res.score).toBe(100);
  });

  it('scores exact catalog number + fuzzy artist/title >= 80', () => {
    const res = assessListingMatch(FP, {
      title: 'Dave Lee - Z Records Presents Broken Beat [ZEDDLP050] 2xLP',
      format: '2xLP Vinyl',
      catalog_no: 'ZEDDLP050',
    });
    expect(res.accepted).toBe(true);
    expect(res.score).toBeGreaterThanOrEqual(80);
  });

  it('rejects unrelated records below threshold 70', () => {
    const res = assessListingMatch(FP, {
      title: 'Miles Davis - Kind of Blue LP',
      format: 'Vinyl',
      year: 1959,
      label: 'Columbia',
    });
    expect(res.accepted).toBe(false);
    expect(res.score).toBeLessThan(70);
  });
});
