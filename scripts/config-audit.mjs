import fs from 'node:fs';
import { buildConfigBundle } from './sync-config.mjs';

const errors = [];
function stripJsonComments(input) {
  let out = '';
  let inString = false;
  let escape = false;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    const next = input[i + 1];
    if (inString) {
      out += ch;
      if (escape) {
        escape = false;
      } else if (ch === '\\') {
        escape = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      out += ch;
      continue;
    }
    if (ch === '/' && next === '/') {
      while (i < input.length && input[i] !== '\n') i += 1;
      if (i < input.length) out += '\n';
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < input.length && !(input[i] === '*' && input[i + 1] === '/')) i += 1;
      i += 1;
      continue;
    }
    out += ch;
  }
  return out.replace(/,\s*([}\]])/g, '$1');
}

const raw = fs.readFileSync('wrangler.jsonc', 'utf8');
const stripped = stripJsonComments(raw);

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
  if (Array.isArray(cfg.kv_namespaces)) {
    for (const kv of cfg.kv_namespaces) {
      if (typeof kv?.id !== 'string' || !/^[0-9a-f]{32}$/i.test(kv.id)) {
        errors.push(
          `wrangler.jsonc kv_namespaces[${kv?.binding ?? 'unknown'}].id must be a valid 32-char hex KV ID (got "${kv?.id ?? ''}")`,
        );
      }
    }
  }
  if (cfg.exports && typeof cfg.exports === 'object') {
    for (const [exportName, entry] of Object.entries(cfg.exports)) {
      if (!entry || entry.type !== 'durable-object' || entry.state !== 'deleted') {
        errors.push(
          `wrangler.jsonc exports.${exportName} must only be a durable-object deletion tombstone (state: "deleted") per C2`,
        );
      }
    }
  }
}

if (fs.existsSync('package.json')) {
  const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
  if (typeof pkg.packageManager !== 'string' || !pkg.packageManager.startsWith('npm@')) {
    errors.push('package.json must declare "packageManager": "npm@..." so Workers Builds ignores stray lockfiles');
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

if (!fs.existsSync('package-lock.json')) {
  errors.push('package-lock.json is required for reproducible npm ci builds (C15)');
}
if (fs.existsSync('bun.lock') || fs.existsSync('bun.lockb')) {
  errors.push('bun.lock/bun.lockb must be removed so Cloudflare Builds uses npm ci (C15)');
}
if (fs.existsSync('public/assets/aistudio')) {
  errors.push('public/assets/aistudio must not exist in public/ static assets');
}

if (errors.length > 0) {
  console.error('CONFIG AUDIT FAILED:\n' + errors.map((e) => ` - ${e}`).join('\n'));
  process.exit(1);
}
console.log('CONFIG AUDIT PASSED: single-worker wrangler, YAML single-source sync, lockfile, and CI workflows verified.');
