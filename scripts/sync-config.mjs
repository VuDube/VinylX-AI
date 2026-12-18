import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';

export function buildConfigBundle() {
  const storesYaml = YAML.parse(fs.readFileSync('config/stores.yaml', 'utf8'));
  const forwardersYaml = YAML.parse(fs.readFileSync('config/forwarders.yaml', 'utf8'));
  const taxYaml = YAML.parse(fs.readFileSync('config/tax.yaml', 'utf8'));

  return {
    stores: Array.isArray(storesYaml?.stores) ? storesYaml.stores : [],
    forwarders: forwardersYaml ?? {},
    tax: taxYaml ?? {},
  };
}

export function writeConfigBundle(outPath = 'shared/config-bundle.json') {
  const bundle = buildConfigBundle();
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(bundle, null, 2) + '\n', 'utf8');
  return bundle;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  writeConfigBundle();
  console.log('Synced YAML configs (stores, forwarders, tax) -> shared/config-bundle.json');
}
