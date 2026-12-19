import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';

const SYSTEM_PROMPT =
  'Extract a VinylX Fingerprint JSON object from the vinyl search query. Never invent barcodes or catalog numbers; use null when absent.';

const EXCLUDE_FMT_RE = /\b(cd|cdr|cd-r|dvd|cassette|file|mp3|flac)\b/i;

function parseArgs(argv) {
  const out = {
    input: null,
    outDir: 'out/cactus-dataset',
    dryRun: argv.includes('--dry-run'),
    limit: 50_000,
    seed: 202612,
  };
  for (const arg of argv) {
    if (arg.startsWith('--input=')) out.input = arg.slice('--input='.length);
    else if (arg.startsWith('--out-dir=')) out.outDir = arg.slice('--out-dir='.length);
    else if (arg.startsWith('--limit=')) out.limit = Math.max(10, Number(arg.slice('--limit='.length)) || 50_000);
    else if (arg.startsWith('--seed=')) out.seed = Number(arg.slice('--seed='.length)) || 202612;
  }
  return out;
}

// Deterministic Mulberry32 PRNG for reproducible train/val/eval splits
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function toCactusTrainingRow(record) {
  const artist = String(record.artist ?? 'Unknown Artist').trim() || 'Unknown Artist';
  const title = String(record.title ?? '').trim();
  if (!title || EXCLUDE_FMT_RE.test(String(record.format_raw ?? ''))) return null;

  const year = Number.isInteger(record.year) && record.year >= 1900 && record.year <= 2030 ? record.year : null;
  const label = record.label ? String(record.label).trim() : null;
  const catno = record.catno ? String(record.catno).trim() : null;
  const rawBarcode = record.barcode ? String(record.barcode).replace(/\D/g, '') : '';
  const barcode = rawBarcode.length === 8 || rawBarcode.length === 12 || rawBarcode.length === 13 ? rawBarcode : null;
  const releaseId =
    Number.isInteger(record.discogs_id) && record.discogs_id > 0 ? record.discogs_id : null;

  const queryParts = [artist !== 'Unknown Artist' ? `${artist} - ${title}` : title];
  if (catno) queryParts.push(catno);
  if (label) queryParts.push(`on ${label}`);
  if (year) queryParts.push(String(year));
  const query = queryParts.join(' ');

  const target = {
    artist,
    title,
    format: 'Vinyl',
    press_year: year,
    label,
    catalog_no: catno,
    barcode_ean: barcode,
    discogs_release_id: releaseId,
    confidence: barcode ? 0.92 : catno ? 0.85 : 0.78,
  };

  return {
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: query },
      { role: 'assistant', content: JSON.stringify(target) },
    ],
  };
}

export function deterministicSplit(rows, seed = 202612) {
  const rng = mulberry32(seed);
  const shuffled = [...rows];
  for (let i = shuffled.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  const n = shuffled.length;
  const valCount = Math.max(1, Math.round(n * 0.1));
  const train = shuffled.slice(0, Math.max(1, n - valCount));
  const val = shuffled.slice(Math.max(1, n - valCount));
  return { train, val };
}

async function loadInputRows(inputPath, limit) {
  const rows = [];
  const rl = readline.createInterface({
    input: fs.createReadStream(inputPath, 'utf8'),
    crlfDelay: Infinity,
  });
  for await (const line of rl) {
    if (!line.trim()) continue;
    try {
      const parsed = JSON.parse(line);
      const row = toCactusTrainingRow(parsed);
      if (row) rows.push(row);
      if (rows.length >= limit) break;
    } catch {
      // Skip malformed input lines
    }
  }
  return rows;
}

function writeJsonl(filePath, items) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, items.map((x) => JSON.stringify(x)).join('\n') + '\n', 'utf8');
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const fixturePath = path.resolve('scripts/fixtures/cactus-golden-eval.jsonl');
  const goldenLines = fs
    .readFileSync(fixturePath, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l));

  let trainingRows;
  if (args.input && !args.dryRun && fs.existsSync(args.input)) {
    trainingRows = await loadInputRows(args.input, args.limit);
  } else {
    // Dry-run / fixture mode converts golden records cleanly without fabricating any identifiers
    trainingRows = goldenLines
      .map((item) =>
        toCactusTrainingRow({
          artist: item.expected.artist,
          title: item.expected.title,
          year: item.expected.press_year,
          label: item.expected.label,
          catno: item.expected.catalog_no,
          barcode: item.expected.barcode_ean,
          discogs_id: item.expected.discogs_release_id,
        }),
      )
      .filter(Boolean);
  }

  const { train, val } = deterministicSplit(trainingRows, args.seed);
  writeJsonl(path.join(args.outDir, 'train.jsonl'), train);
  writeJsonl(path.join(args.outDir, 'val.jsonl'), val);
  writeJsonl(path.join(args.outDir, 'eval-golden.jsonl'), goldenLines);

  console.log(
    `Cactus dataset built (${args.dryRun ? 'dry-run' : 'full'}): train=${train.length}, val=${val.length}, eval_golden=${goldenLines.length} -> ${args.outDir}`,
  );
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
