import fs from 'node:fs';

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
console.log('CONFIG AUDIT PASSED: single-worker wrangler shape verified, zero forbidden bindings.');
