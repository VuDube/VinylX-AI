import fs from 'node:fs';
import path from 'node:path';

const patterns = [
  { name: 'Google API key', re: /AIza[0-9A-Za-z_-]{35}/ },
  { name: 'Groq key', re: /gsk_[0-9A-Za-z]{20,}/ },
  { name: 'GitHub PAT', re: /gh[ps]_[0-9A-Za-z]{20,}|github_pat_[0-9A-Za-z_]{20,}/ },
  { name: 'Turnstile secret', re: /0x4AAAAAA[0-9A-Za-z_-]{20,}/ },
];

const ignoreDirs = new Set(['node_modules', '.git', 'dist', 'out', 'dev-dist']);
const hits = [];

function scan(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ignoreDirs.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      scan(full);
    } else if (/\.(ts|tsx|js|mjs|json|jsonc|yaml|yml|md|env)$/.test(entry.name)) {
      if (entry.name === '.env.example') continue;
      const text = fs.readFileSync(full, 'utf8');
      for (const { name, re } of patterns) {
        if (re.test(text)) {
          hits.push(`${full}: matched ${name}`);
        }
      }
    }
  }
}

scan('.');
if (hits.length > 0) {
  console.error('SECRET SCAN FAILED:\n' + hits.map((h) => ` - ${h}`).join('\n'));
  process.exit(1);
}
console.log('SECRET SCAN PASSED: zero secret patterns found.');
