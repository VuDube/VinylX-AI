import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { Readable } from 'node:stream';
import { SaxesParser } from 'saxes';
import { bucketKey, writeBoundedShards } from './shard.mjs';

const UA = 'VinylX-AI/1.0 (+https://github.com/vinylx-ai)';
const EXCLUDE_FMT_RE = /\b(cd|cdr|cd-r|dvd|cassette|file|mp3|flac)\b/i;

function normalizeCatnoKey(catno) {
  return String(catno ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

export async function parseDiscogsXmlStream(xmlReadable, maxRecords = Infinity) {
  const parser = new SaxesParser({ xmlns: false });
  const buckets = new Map();
  const barcodeBuckets = new Map();
  const catnoBuckets = new Map();
  const popular = [];

  let inRelease = false;
  let inArtists = false;
  let inLabels = false;
  let inFormats = false;
  let inIdentifiers = false;
  let currentIdentType = '';
  let textBuf = '';
  let count = 0;

  let cur = null;

  parser.on('opentag', (node) => {
    textBuf = '';
    if (node.name === 'release') {
      inRelease = true;
      cur = {
        discogs_id: Number(node.attributes.id || 0),
        artists: [],
        title: '',
        year: null,
        country: null,
        label: null,
        catno: null,
        barcode: null,
        formats: [],
      };
    } else if (inRelease) {
      if (node.name === 'artists') inArtists = true;
      else if (node.name === 'labels') inLabels = true;
      else if (node.name === 'label' && inLabels) {
        if (!cur.label && node.attributes.name) cur.label = String(node.attributes.name);
        if (!cur.catno && node.attributes.catno) cur.catno = String(node.attributes.catno);
      } else if (node.name === 'formats') inFormats = true;
      else if (node.name === 'format' && inFormats && node.attributes.name) {
        cur.formats.push(String(node.attributes.name));
      } else if (node.name === 'identifiers') inIdentifiers = true;
      else if (node.name === 'identifier' && inIdentifiers) {
        currentIdentType = String(node.attributes.type || '').toLowerCase();
        if (currentIdentType === 'barcode' && !cur.barcode && node.attributes.value) {
          const digits = String(node.attributes.value).replace(/\D/g, '');
          if (digits.length === 12 || digits.length === 13) cur.barcode = digits;
        }
      }
    }
  });

  parser.on('text', (t) => {
    if (inRelease) textBuf += t;
  });

  parser.on('closetag', (tag) => {
    if (!inRelease) return;
    const name = tag.name;
    const val = textBuf.trim();
    if (name === 'name' && inArtists && val) cur.artists.push(val);
    else if (name === 'title' && !inArtists && val) cur.title = val;
    else if (name === 'country' && val) cur.country = val;
    else if (name === 'released' && val) {
      const y = Number(val.slice(0, 4));
      if (Number.isFinite(y) && y >= 1900 && y <= 2100) cur.year = y;
    } else if (name === 'artists') inArtists = false;
    else if (name === 'labels') inLabels = false;
    else if (name === 'formats') inFormats = false;
    else if (name === 'identifiers') inIdentifiers = false;
    else if (name === 'release') {
      inRelease = false;
      const fmtJoined = cur.formats.join(' ');
      const isVinyl = /vinyl/i.test(fmtJoined) && !EXCLUDE_FMT_RE.test(fmtJoined);
      if (isVinyl && cur.title && cur.artists.length > 0 && count < maxRecords) {
        const artist = cur.artists[0];
        const rec = {
          artist,
          title: cur.title,
          year: cur.year,
          country: cur.country,
          label: cur.label,
          catno: cur.catno,
          barcode: cur.barcode,
          format: fmtJoined || 'Vinyl',
          discogs_id: cur.discogs_id,
        };
        const b = bucketKey(artist, cur.title);
        if (!buckets.has(b)) buckets.set(b, []);
        buckets.get(b).push(rec);

        if (cur.barcode) {
          const eanBucket = cur.barcode.slice(-2);
          if (!barcodeBuckets.has(eanBucket)) barcodeBuckets.set(eanBucket, []);
          barcodeBuckets.get(eanBucket).push({
            barcode: cur.barcode,
            discogs_id: cur.discogs_id,
            artist,
            title: cur.title,
            catno: cur.catno,
          });
        }

        const catKey = normalizeCatnoKey(cur.catno);
        if (catKey.length >= 3) {
          const cBucket = bucketKey('', catKey);
          if (!catnoBuckets.has(cBucket)) catnoBuckets.set(cBucket, []);
          catnoBuckets.get(cBucket).push({
            catno: catKey,
            discogs_id: cur.discogs_id,
            artist,
            title: cur.title,
            barcode: cur.barcode,
          });
        }

        if (popular.length < 5000 && cur.barcode) popular.push(rec);
        count += 1;
      }
      cur = null;
    }
    textBuf = '';
  });

  for await (const chunk of xmlReadable) {
    parser.write(chunk.toString('utf8'));
    if (count >= maxRecords) break;
  }
  parser.close();
  return { buckets, barcodeBuckets, catnoBuckets, popular, count };
}

async function discoverLatestReleasesUrl() {
  const res = await fetch('https://data.discogs.com/', { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`Failed to fetch Discogs data index: ${res.status}`);
  const html = await res.text();
  const match = html.match(/discogs_\d{8}_releases\.xml\.gz/);
  if (!match) throw new Error('Could not find current month releases.xml.gz on data.discogs.com');
  return `https://data.discogs.com/data/${match[0].slice(8, 12)}/${match[0]}`;
}

async function main() {
  const outDir = 'out/index';
  fs.mkdirSync(outDir, { recursive: true });
  const maxRecordsRaw = Number(process.env.DISCOGS_MAX_RECORDS ?? 250_000);
  const maxRecords = Number.isFinite(maxRecordsRaw) && maxRecordsRaw > 0 ? maxRecordsRaw : 250_000;

  const url = await discoverLatestReleasesUrl();
  console.log(`Streaming Discogs CC0 releases dump from ${url} (limit=${maxRecords})`);
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!res.ok || !res.body) throw new Error(`Failed stream download: ${res.status}`);

  const gunzip = zlib.createGunzip();
  const nodeStream = Readable.fromWeb(res.body).pipe(gunzip);
  const { buckets, barcodeBuckets, catnoBuckets, popular, count } = await parseDiscogsXmlStream(
    nodeStream,
    maxRecords,
  );

  const releaseFiles = writeBoundedShards(buckets, outDir, 'releases');
  const barcodeFiles = writeBoundedShards(barcodeBuckets, outDir, 'barcode-map');
  const catnoFiles = writeBoundedShards(catnoBuckets, outDir, 'catno-map');
  const popularPath = path.join(outDir, 'popular.json');
  fs.writeFileSync(popularPath, JSON.stringify(popular), 'utf8');

  // Dual artifact: write newline-delimited Vinyl-only catalog dump for Parquet analytics & fine-tuning
  const jsonlPath = path.join(outDir, 'vinyl-releases.jsonl');
  const jsonlStream = fs.createWriteStream(jsonlPath, 'utf8');
  for (const list of buckets.values()) {
    for (const rec of list) {
      jsonlStream.write(`${JSON.stringify(rec)}\n`);
    }
  }
  await new Promise((resolve, reject) => {
    jsonlStream.end(resolve);
    jsonlStream.on('error', reject);
  });

  console.log(
    `Indexed ${count} vinyl releases across ${releaseFiles.length} release shards, ${barcodeFiles.length} barcode-map shards, ${catnoFiles.length} catno-map shards + popular.json + vinyl-releases.jsonl`,
  );
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
