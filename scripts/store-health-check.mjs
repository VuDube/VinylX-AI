import fs from 'node:fs';
import YAML from 'yaml';
import { detectStorePlatform } from './detect-platform.mjs';
import { buildConfigBundle } from './sync-config.mjs';

const STORES_PATH = 'config/stores.yaml';
const BUNDLE_PATH = 'shared/config-bundle.json';

function parseArgs() {
  return {
    dryRun: process.argv.includes('--dry-run'),
  };
}

async function main() {
  const { dryRun } = parseArgs();
  const doc = YAML.parse(fs.readFileSync(STORES_PATH, 'utf8'));
  const stores = Array.isArray(doc?.stores) ? doc.stores : [];
  let changed = 0;

  for (const store of stores) {
    if (dryRun) continue;
    try {
      const detected = await detectStorePlatform(store);
      const nextStatus = detected.status === 'ok' ? 'ok' : 'blocked';
      const nextPlatform = detected.status === 'ok' ? detected.platform : store.platform;
      if (store.status !== nextStatus || store.platform !== nextPlatform) {
        store.status = nextStatus;
        store.platform = nextPlatform;
        store.robots_checked_at = detected.robots_checked_at;
        changed += 1;
      } else if (detected.robots_checked_at) {
        store.robots_checked_at = detected.robots_checked_at;
      }
    } catch {
      if (store.status !== 'blocked') {
        store.status = 'blocked';
        store.robots_checked_at = new Date().toISOString();
        changed += 1;
      }
    }
  }

  if (dryRun) {
    console.log(`Store health check dry-run OK: ${stores.length} stores parsed.`);
    return;
  }

  if (changed > 0) {
    fs.writeFileSync(STORES_PATH, YAML.stringify(doc, { lineWidth: 120 }), 'utf8');
    fs.writeFileSync(BUNDLE_PATH, JSON.stringify(buildConfigBundle(), null, 2) + '\n', 'utf8');
  }
  console.log(`Store health check complete: ${stores.length} checked, ${changed} status changes.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
