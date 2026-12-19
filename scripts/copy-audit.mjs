import fs from 'node:fs';
import path from 'node:path';

const forbiddenTerms = [
  'Cloudflare',
  'Workers',
  'GitHub',
  'KV',
  'AI Studio',
  'Groq',
  'OpenRouter',
  'Crawl4AI',
  'Playwright',
  'API',
  'scraping',
  'prompt',
  'LLM',
  'JSON',
  'rate limit',
  'token',
  'Discogs',
  'MusicBrainz',
  'jsDelivr',
  'Actions',
  'Worker',
  'neuron',
  'Cactus',
  'Needle',
  'Whistle',
  'Mirage',
  'Wasm',
  'WebAssembly',
  'LoRA',
  'CQ',
];

const pattern = new RegExp(`\\b(${forbiddenTerms.join('|')})\\b`, 'gi');

function walk(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
  }
  return out;
}

const hits = [];

function checkText(file, content) {
  const lines = content.split('\n');
  lines.forEach((line, idx) => {
    if (/^\s*(import|export type|interface|type)\b/.test(line)) return;
    const matches = line.match(pattern);
    if (matches) {
      hits.push(`${file}:${idx + 1} -> [${matches.join(', ')}]`);
    }
  });
}

if (fs.existsSync('src/copy.ts')) {
  const copyContent = fs.readFileSync('src/copy.ts', 'utf8');
  checkText('src/copy.ts', copyContent);
  if (!copyContent.includes('All import tax and shipping figures are estimates for comparison.')) {
    hits.push('src/copy.ts: Missing required SARS disclaimer string (C14)');
  }
  if (!copyContent.includes('provided courtesy of iTunes')) {
    hits.push('src/copy.ts: Missing required iTunes attribution string (C9)');
  }
} else {
  hits.push('src/copy.ts missing');
}

for (const file of walk('src')) {
  if (!file.endsWith('.tsx')) continue;
  const content = fs.readFileSync(file, 'utf8');
  const lines = content.split('\n');
  lines.forEach((line, idx) => {
    if (/^\s*(import|\/\/|\*)/.test(line)) return;
    const lineNoDynImport = line.replace(/\bimport\s*\(\s*["'`][^"'`]+["'`]\s*\)/g, '');
    const literals = lineNoDynImport.match(/(["'`])(?:(?=(\\?))\2.)*?\1|>[^<>{}]+</g) ?? [];
    for (const lit of literals) {
      const m = lit.match(pattern);
      if (m) {
        hits.push(`${file}:${idx + 1} -> [${m.join(', ')}] in ${lit.trim()}`);
      }
      // Flag raw visible JSX text nodes (>Words Here<) outside allowed brand/symbol tokens
      if (lit.startsWith('>') && lit.endsWith('<')) {
        const inner = lit.slice(1, -1).trim();
        if (
          inner &&
          /[A-Za-z]{2,}/.test(inner) &&
          !/(&&|\|\||===|!==|;|=>)/.test(inner) &&
          !/^(iTunes|\+|-|R|\$|·|kg)$/i.test(inner)
        ) {
          hits.push(`${file}:${idx + 1} -> uncentralized JSX text node "${inner}" (move to src/copy.ts)`);
        }
      }
    }
  });
}

if (hits.length > 0) {
  console.error('COPY AUDIT FAILED:\n' + hits.map((h) => ` - ${h}`).join('\n'));
  process.exit(1);
}
console.log('COPY AUDIT PASSED: zero forbidden backend terms, centralized copy.ts UI text, SARS & iTunes disclosures verified.');
