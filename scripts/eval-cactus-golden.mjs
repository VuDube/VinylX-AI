import fs from 'node:fs';
import path from 'node:path';

export const MIN_SCHEMA_VALID_RATE = 0.98;
export const MAX_HALLUCINATION_COUNT = 0;

const REQUIRED_KEYS = [
  'artist',
  'title',
  'format',
  'press_year',
  'label',
  'catalog_no',
  'barcode_ean',
  'discogs_release_id',
  'confidence',
];

function isValidFingerprintShape(obj) {
  if (!obj || typeof obj !== 'object') return false;
  for (const key of REQUIRED_KEYS) {
    if (!(key in obj)) return false;
  }
  if (typeof obj.artist !== 'string' || obj.artist.trim().length === 0) return false;
  if (typeof obj.title !== 'string' || obj.title.trim().length === 0) return false;
  if (obj.format !== 'Vinyl') return false;
  if (obj.press_year !== null && (!Number.isInteger(obj.press_year) || obj.press_year < 1900 || obj.press_year > 2030)) {
    return false;
  }
  if (obj.label !== null && typeof obj.label !== 'string') return false;
  if (obj.catalog_no !== null && typeof obj.catalog_no !== 'string') return false;
  if (obj.barcode_ean !== null && (typeof obj.barcode_ean !== 'string' || !/^(?:\d{8}|\d{12}|\d{13})$/.test(obj.barcode_ean))) {
    return false;
  }
  if (obj.discogs_release_id !== null && !Number.isInteger(obj.discogs_release_id)) return false;
  if (typeof obj.confidence !== 'number' || !Number.isFinite(obj.confidence) || obj.confidence < 0 || obj.confidence > 1) {
    return false;
  }
  return true;
}

function normId(val) {
  return String(val ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

function baselinePredict(query) {
  const cleaned = String(query ?? '').trim();
  const barcodeMatch = cleaned.match(/\b(\d{13}|\d{12}|\d{8})\b/);
  const catMatch = cleaned.match(/\b([A-Z]{2,8}[-]?(?:LP|EP|CD)?\d{2,5}[A-Z]?)\b/);
  const yearMatch = cleaned.match(/\b(19[5-9]\d|20[0-2]\d)\b/);
  const labelMatch = cleaned.match(/\bon\s+([A-Z][A-Za-z0-9\s&']+?)(?:\s+(?:records|recordings|music))?(?:\s+\d{4}|\s|$)/i);
  const dashSplit = cleaned.split(/\s+[-–—]\s+/);
  const artist = dashSplit.length >= 2 && dashSplit[0] ? dashSplit[0].trim() : 'Unknown Artist';
  const title =
    dashSplit.length >= 2 && dashSplit[1] ? dashSplit.slice(1).join(' - ').trim() : cleaned;
  return {
    artist,
    title: title || 'Vinyl Release',
    format: 'Vinyl',
    press_year: yearMatch ? Number(yearMatch[1]) : null,
    label: labelMatch?.[1]?.trim() ?? null,
    catalog_no: catMatch?.[1] ?? null,
    barcode_ean: barcodeMatch?.[1] ?? null,
    discogs_release_id: null,
    confidence: barcodeMatch ? 0.85 : catMatch ? 0.78 : dashSplit.length >= 2 ? 0.72 : 0.6,
  };
}

export function evaluateGoldenPredictions(goldenRows, predictionsById) {
  let schemaValid = 0;
  let hallucinatedBarcodes = 0;
  let hallucinatedCatnos = 0;
  const failures = [];

  for (const row of goldenRows) {
    const pred = predictionsById.get(row.id);
    if (!isValidFingerprintShape(pred)) {
      failures.push(`${row.id}: invalid schema shape`);
      continue;
    }
    schemaValid += 1;

    const expBarcode = row.expected.barcode_ean ? normId(row.expected.barcode_ean) : '';
    const gotBarcode = pred.barcode_ean ? normId(pred.barcode_ean) : '';
    if (gotBarcode && gotBarcode !== expBarcode) {
      hallucinatedBarcodes += 1;
      failures.push(`${row.id}: hallucinated barcode_ean=${pred.barcode_ean} (expected=${row.expected.barcode_ean ?? 'null'})`);
    }

    const expCat = row.expected.catalog_no ? normId(row.expected.catalog_no) : '';
    const gotCat = pred.catalog_no ? normId(pred.catalog_no) : '';
    if (gotCat && gotCat !== expCat) {
      hallucinatedCatnos += 1;
      failures.push(`${row.id}: hallucinated catalog_no=${pred.catalog_no} (expected=${row.expected.catalog_no ?? 'null'})`);
    }
  }

  const total = goldenRows.length || 1;
  const schemaValidRate = schemaValid / total;
  const passed =
    schemaValidRate >= MIN_SCHEMA_VALID_RATE &&
    hallucinatedBarcodes <= MAX_HALLUCINATION_COUNT &&
    hallucinatedCatnos <= MAX_HALLUCINATION_COUNT;

  return {
    total: goldenRows.length,
    schemaValid,
    schemaValidRate,
    hallucinatedBarcodes,
    hallucinatedCatnos,
    passed,
    failures,
  };
}

function main() {
  const argv = process.argv.slice(2);
  const dryRun = argv.includes('--dry-run');
  const goldenArg = argv.find((a) => a.startsWith('--golden='));
  const predsArg = argv.find((a) => a.startsWith('--predictions='));

  const goldenPath = path.resolve(
    goldenArg ? goldenArg.slice('--golden='.length) : 'scripts/fixtures/cactus-golden-eval.jsonl',
  );
  const goldenRows = fs
    .readFileSync(goldenPath, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l));

  const predsMap = new Map();
  if (!dryRun && predsArg) {
    const predsPath = path.resolve(predsArg.slice('--predictions='.length));
    for (const line of fs.readFileSync(predsPath, 'utf8').split('\n')) {
      if (!line.trim()) continue;
      const parsed = JSON.parse(line);
      predsMap.set(parsed.id, parsed.prediction);
    }
  } else {
    for (const row of goldenRows) {
      predsMap.set(row.id, baselinePredict(row.query));
    }
  }

  const report = evaluateGoldenPredictions(goldenRows, predsMap);
  console.log(
    `GOLDEN EVAL: total=${report.total}, schema_valid=${(report.schemaValidRate * 100).toFixed(2)}% (min ${(MIN_SCHEMA_VALID_RATE * 100).toFixed(0)}%), hallucinated_barcodes=${report.hallucinatedBarcodes}, hallucinated_catnos=${report.hallucinatedCatnos}`,
  );
  if (!report.passed) {
    console.error('GOLDEN EVAL GATE FAILED:\n' + report.failures.map((f) => ` - ${f}`).join('\n'));
    process.exit(1);
  }
  console.log('GOLDEN EVAL GATE PASSED.');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}
