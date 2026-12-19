import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { deterministicSplit, toCactusTrainingRow } from '../scripts/build-cactus-dataset.mjs';
import { evaluateGoldenPredictions } from '../scripts/eval-cactus-golden.mjs';

describe('Phase 5 Discogs CC0 dataset builder & golden eval gate', () => {
  it('excludes CD/digital formats and never fabricates missing barcodes or catalog numbers', () => {
    expect(
      toCactusTrainingRow({
        artist: 'Miles Davis',
        title: 'Kind of Blue',
        format_raw: 'CD, Album',
      }),
    ).toBeNull();

    const row = toCactusTrainingRow({
      artist: 'Burial',
      title: 'Untrue',
      format_raw: 'Vinyl, 2xLP',
      year: 2007,
      label: 'Hyperdub',
      catno: 'HDBLP002',
      barcode: null,
      discogs_id: 112233,
    });
    expect(row).not.toBeNull();
    const target = JSON.parse(row!.messages[2]!.content) as Record<string, unknown>;
    expect(target.format).toBe('Vinyl');
    expect(target.barcode_ean).toBeNull();
    expect(target.catalog_no).toBe('HDBLP002');
    expect(target.discogs_release_id).toBe(112233);
  });

  it('produces deterministic seeded train/val splits', () => {
    const sample = Array.from({ length: 20 }, (_, i) => ({ id: i }));
    const a = deterministicSplit(sample, 12345);
    const b = deterministicSplit(sample, 12345);
    expect(a).toEqual(b);
    expect(a.train.length + a.val.length).toBe(20);
  });

  it('passes golden eval gate on clean fixture predictions and rejects hallucinated barcode/catno', () => {
    const goldenRows = fs
      .readFileSync('scripts/fixtures/cactus-golden-eval.jsonl', 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((l) => JSON.parse(l) as { id: string; expected: Record<string, unknown> });

    const exactPreds = new Map(goldenRows.map((r) => [r.id, { ...r.expected }]));
    const cleanReport = evaluateGoldenPredictions(goldenRows, exactPreds);
    expect(cleanReport.passed).toBe(true);
    expect(cleanReport.schemaValidRate).toBe(1);
    expect(cleanReport.hallucinatedBarcodes).toBe(0);
    expect(cleanReport.hallucinatedCatnos).toBe(0);

    // Inject a hallucinated barcode onto eval-001 (expected barcode_ean: null)
    const poisoned = new Map(exactPreds);
    poisoned.set('eval-001', { ...goldenRows[0]!.expected, barcode_ean: '9999999999999' });
    const badBarcode = evaluateGoldenPredictions(goldenRows, poisoned);
    expect(badBarcode.passed).toBe(false);
    expect(badBarcode.hallucinatedBarcodes).toBe(1);

    // Inject a hallucinated catalog number onto eval-001 (expected catalog_no: null)
    const poisonedCat = new Map(exactPreds);
    poisonedCat.set('eval-001', { ...goldenRows[0]!.expected, catalog_no: 'FAKE999' });
    const badCat = evaluateGoldenPredictions(goldenRows, poisonedCat);
    expect(badCat.passed).toBe(false);
    expect(badCat.hallucinatedCatnos).toBe(1);
  });
});
