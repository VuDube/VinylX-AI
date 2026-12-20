import fs from 'node:fs';
import path from 'node:path';

const UA = 'VinylX-AI/1.0 (https://vinylx-ai.com; vinylxaudio@gmail.com)';
const SPARQL_URL = 'https://query.wikidata.org/sparql';

const LABEL_ENRICH_QUERY = `
SELECT ?label ?labelLabel ?countryLabel ?mbid ?discogsId WHERE {
  ?label wdt:P31/wdt:P279* wd:Q18127 .
  ?label wdt:P1953 ?discogsId .
  OPTIONAL { ?label wdt:P17 ?country . }
  OPTIONAL { ?label wdt:P966 ?mbid . }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
}
LIMIT 2000
`.trim();

export function mapWikidataBindings(bindings) {
  const out = [];
  for (const row of bindings ?? []) {
    const discogsId = row.discogsId?.value?.trim();
    const name = row.labelLabel?.value?.trim();
    if (!discogsId || !name) continue;
    out.push({
      discogs_label_id: discogsId,
      name,
      country: row.countryLabel?.value?.trim() || null,
      mbid: row.mbid?.value?.trim() || null,
      wikidata_uri: row.label?.value?.trim() || null,
    });
  }
  return out;
}

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  const outDir = 'out/index';
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, 'wikidata-labels.json');

  if (dryRun) {
    const sample = mapWikidataBindings([
      {
        label: { value: 'http://www.wikidata.org/entity/Q386209' },
        labelLabel: { value: 'Blue Note Records' },
        countryLabel: { value: 'United States' },
        mbid: { value: 'a3c74d56-9d5a-4d7c-9c74-9641dc1bc9b0' },
        discogsId: { value: '281' },
      },
      {
        label: { value: 'http://www.wikidata.org/entity/Q746032' },
        labelLabel: { value: 'Warp Records' },
        countryLabel: { value: 'United Kingdom' },
        mbid: { value: '72f92c87-2f9f-4e43-8a6b-2c4e5b5a0b3a' },
        discogsId: { value: '23528' },
      },
    ]);
    fs.writeFileSync(outPath, JSON.stringify({ generated_at: new Date().toISOString(), count: sample.length, labels: sample }, null, 2), 'utf8');
    console.log(`WIKIDATA ENRICH DRY-RUN: ${sample.length} labels -> ${outPath}`);
    return;
  }

  const url = `${SPARQL_URL}?format=json&query=${encodeURIComponent(LABEL_ENRICH_QUERY)}`;
  const res = await fetch(url, {
    headers: {
      'User-Agent': UA,
      Accept: 'application/sparql-results+json',
    },
    signal: AbortSignal.timeout(45_000),
  });
  if (!res.ok) {
    throw new Error(`Wikidata SPARQL failed: ${res.status}`);
  }
  const json = await res.json();
  const labels = mapWikidataBindings(json?.results?.bindings);
  fs.writeFileSync(
    outPath,
    JSON.stringify({ generated_at: new Date().toISOString(), count: labels.length, labels }, null, 2),
    'utf8',
  );
  console.log(`WIKIDATA ENRICHED: ${labels.length} record labels -> ${outPath}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
