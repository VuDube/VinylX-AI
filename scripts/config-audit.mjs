import fs from 'node:fs';
import { buildConfigBundle } from './sync-config.mjs';

const errors = [];
const raw = fs.readFileSync('wrangler.jsonc', 'utf8');
const stripped = raw
  .split('\n')
  .filter((line) => !line.trim().startsWith('//'))
  .join('\n');

let cfg;
try {
  cfg = JSON.parse(stripped);
} catch (err) {
  errors.push(`wrangler.jsonc invalid JSON: ${err.message}`);
}

const forbiddenKeys = [
  'r2_buckets',
  'd1_databases',
  'vectorize',
  'queues',
  'workflows',
  'durable_objects',
  'containers',
  'services',
  'placement',
];

if (cfg) {
  for (const key of forbiddenKeys) {
    if (key in cfg) {
      errors.push(`Forbidden wrangler binding/key present (C2): ${key}`);
    }
  }
  if (cfg.name !== 'vinylx-ai') errors.push('wrangler.jsonc name must be vinylx-ai (C1)');
  if (cfg.main !== 'worker/index.ts') errors.push('wrangler.jsonc main must be worker/index.ts (C1)');
  if (cfg.assets?.not_found_handling !== 'single-page-application') {
    errors.push('wrangler.jsonc assets.not_found_handling must be single-page-application');
  }
  if (!Array.isArray(cfg.assets?.run_worker_first) || !cfg.assets.run_worker_first.includes('/api/*')) {
    errors.push('wrangler.jsonc assets.run_worker_first must include /api/*');
  }
  if (!Array.isArray(cfg.triggers?.crons) || cfg.triggers.crons.length !== 2) {
    errors.push('wrangler.jsonc must declare exactly 2 cron triggers');
  }
}

if (fs.existsSync('shared/config-bundle.json')) {
  const actual = JSON.stringify(JSON.parse(fs.readFileSync('shared/config-bundle.json', 'utf8')));
  const expected = JSON.stringify(buildConfigBundle());
  if (actual !== expected) {
    errors.push('shared/config-bundle.json is out of sync with config/*.yaml (run npm run sync:config)');
  }
} else {
  errors.push('shared/config-bundle.json missing (run npm run sync:config)');
}

const requiredWorkflows = [
  '.github/workflows/ci.yml',
  '.github/workflows/fx-daily.yml',
  '.github/workflows/stores-sync.yml',
  '.github/workflows/discogs-dumps-monthly.yml',
  '.github/workflows/deep-scan.yml',
];
for (const wf of requiredWorkflows) {
  if (!fs.existsSync(wf)) errors.push(`Missing required workflow: ${wf}`);
}
if (fs.existsSync('.github/workflows/ci.yml')) {
  const ciText = fs.readFileSync('.github/workflows/ci.yml', 'utf8');
  for (const step of ['npm run typecheck', 'npm run lint', 'npm test', 'npm run test:e2e', 'npm run lhci']) {
    if (!ciText.includes(step)) {
      errors.push(`.github/workflows/ci.yml missing required gate command: ${step}`);
    }
  }
}

if (fs.existsSync('README.md')) {
  const readme = fs.readFileSync('README.md', 'utf8');
  if (!/public/i.test(readme)) {
    errors.push('README.md must document public repository requirement (C17)');
  }
}

if (errors.length > 0) {
  console.error('CONFIG AUDIT FAILED:\n' + errors.map((e) => ` - ${e}`).join('\n'));
  process.exit(1);
}
console.log('CONFIG AUDIT PASSED: single-worker wrangler, YAML single-source sync, and CI workflows verified.');
