import { STORES_CONFIG } from '../../shared/config';
import { normalizeGrade } from '../../shared/grades';
import { landedCost } from '../../shared/landed-cost';
import { assessListingMatch } from '../../shared/matching';
import {
  ManifestSchema,
  ShardRecordSchema,
  type ManifestType,
  type ShardRecordType,
} from '../../shared/schemas';
import type { FingerprintData, FxRatesData, ListingData } from '../../shared/types';
import { convertToZar } from '../connectors/fx';
import type { Env } from '../env';
import { cacheGetJson, cachePutJson } from './cache';
import { canContinueOptional, consumeSubrequest, type RequestBudget } from './quota';

export async function bucketKey(artist: string, title: string): Promise<string> {
  const norm = `${artist ?? ''}|${title ?? ''}`.toLowerCase().replace(/[^a-z0-9|]+/g, '');
  const digest = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(norm));
  return Array.from(new Uint8Array(digest))
    .slice(0, 1)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function getRepoOwner(env: Env): string | null {
  if (!env.GH_OWNER || env.GH_OWNER === '<github-owner>') return null;
  return env.GH_OWNER;
}

export function buildCdnShardUrls(
  owner: string,
  repo: string,
  tag: string,
  shardFile: string,
): string[] {
  const cleanFile = shardFile.replace(/^\/+/, '');
  return [
    `https://cdn.jsdelivr.net/gh/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}@${encodeURIComponent(tag)}/${cleanFile}`,
    `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${encodeURIComponent(tag)}/${cleanFile}`,
  ];
}

export async function fetchLatestManifest(
  env: Env,
  budget?: RequestBudget,
  forceRefresh = false,
): Promise<ManifestType | null> {
  const owner = getRepoOwner(env);
  if (!owner) return null;

  if (!forceRefresh) {
    const cached = await cacheGetJson<ManifestType>('manifest:latest', budget);
    if (cached) return cached;
  }

  if (budget && !consumeSubrequest(budget)) return null;
  const repo = env.GH_REPO || 'vinylx-ai';
  const url = `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/gh-data/latest.json`;
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'VinylX-AI/1.0' },
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return null;
    const raw = await res.json();
    const checked = ManifestSchema.safeParse(raw);
    if (!checked.success) return null;
    await cachePutJson('manifest:latest', checked.data, 900, budget);
    return checked.data;
  } catch {
    return null;
  }
}

async function fetchShardJson(
  env: Env,
  manifest: ManifestType,
  shardFile: string,
  budget?: RequestBudget,
): Promise<ShardRecordType[]> {
  const owner = getRepoOwner(env);
  if (!owner) return [];
  const cacheKey = `shard:${manifest.tag}:${shardFile}`;
  const cached = await cacheGetJson<ShardRecordType[]>(cacheKey, budget);
  if (cached) return cached;

  const repo = env.GH_REPO || 'vinylx-ai';
  const urls = buildCdnShardUrls(owner, repo, manifest.tag, shardFile);
  for (const u of urls) {
    if (budget && !canContinueOptional(budget)) break;
    if (budget && !consumeSubrequest(budget)) break;
    try {
      const res = await fetch(u, {
        headers: { 'User-Agent': 'VinylX-AI/1.0' },
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) continue;
      const raw = (await res.json()) as unknown;
      if (!Array.isArray(raw)) continue;
      const items: ShardRecordType[] = [];
      for (const row of raw.slice(0, 5000)) {
        const parsed = ShardRecordSchema.safeParse(row);
        if (parsed.success) items.push(parsed.data);
      }
      await cachePutJson(cacheKey, items, 86400, budget);
      return items;
    } catch {
      // Try next CDN/raw origin
    }
  }
  return [];
}

export async function fetchPopularCatalogShard(
  env: Env,
  budget?: RequestBudget,
): Promise<ShardRecordType[]> {
  const manifest = await fetchLatestManifest(env, budget);
  if (!manifest?.popular) return [];
  return fetchShardJson(env, manifest, manifest.popular, budget);
}

export async function searchShardsForFingerprint(
  env: Env,
  fp: FingerprintData,
  fx: FxRatesData,
  budget?: RequestBudget,
): Promise<ListingData[]> {
  const manifest = await fetchLatestManifest(env, budget);
  if (!manifest || manifest.shards.length === 0) return [];

  const bucket = await bucketKey(fp.artist, fp.title);
  const matchingShard = manifest.shards.find((s) => s.includes(`-${bucket}-`));
  if (!matchingShard) return [];

  const records = await fetchShardJson(env, manifest, matchingShard, budget);
  const out: ListingData[] = [];
  for (const rec of records) {
    if (!rec.url || !rec.price || !(rec.price > 0)) continue;
    const match = assessListingMatch(fp, {
      title: `${rec.artist ?? ''} ${rec.title}`.trim(),
      format: rec.format ?? 'Vinyl',
      catalog_no: rec.catno ?? null,
      barcode: rec.barcode ?? null,
      label: rec.label ?? null,
    });
    if (!match.accepted) continue;

    const storeCfg = rec.store_id
      ? STORES_CONFIG.find((s) => s.id === rec.store_id)
      : undefined;
    const currency = (rec.currency ?? storeCfg?.default_currency ?? 'USD').toUpperCase();
    const priceZar = convertToZar(rec.price, currency, fx);
    const isLocal = (rec.store_country ?? storeCfg?.country) === 'ZA';
    const shipZar =
      typeof rec.shipping_zar === 'number'
        ? rec.shipping_zar
        : typeof rec.shipping_orig === 'number'
          ? convertToZar(rec.shipping_orig, currency, fx)
          : storeCfg?.shipping_flat_zar !== undefined && storeCfg.shipping_flat_zar !== null
            ? storeCfg.shipping_flat_zar
            : storeCfg
              ? convertToZar(storeCfg.default_shipping_orig, storeCfg.default_currency, fx)
              : 0;
    const grade = normalizeGrade(rec.condition_raw ?? null, rec.title);
    const resolvedGoldmine = rec.condition_goldmine ?? grade.goldmine;
    const landed = landedCost({ itemZar: priceZar, shipZar, local: isLocal });

    out.push({
      id: `shard:${rec.store_id ?? 'cat'}:${rec.discogs_id ?? out.length}`,
      store: rec.store ?? storeCfg?.name ?? 'Partner Store Catalog',
      store_country: rec.store_country ?? storeCfg?.country ?? 'US',
      url: rec.url,
      title: rec.artist ? `${rec.artist} — ${rec.title}` : rec.title,
      format: rec.format ?? 'Vinyl',
      condition_raw: rec.condition_raw ?? null,
      condition_goldmine: resolvedGoldmine,
      grade_flags: grade.flags,
      price: rec.price,
      currency,
      price_zar: Math.round(priceZar * 100) / 100,
      in_stock: rec.in_stock ?? true,
      ships_to: isLocal ? 'local' : storeCfg?.ships_to_za === 'yes' ? 'direct' : 'unknown',
      shipping_zar:
        typeof rec.shipping_zar === 'number' ||
        typeof rec.shipping_orig === 'number' ||
        Boolean(storeCfg)
          ? Math.round(shipZar * 100) / 100
          : null,
      image: rec.image ?? null,
      match_score: match.score,
      landed: {
        customs: landed.customs,
        duty: landed.duty,
        atv: landed.atv,
        import_vat: landed.importVat,
        clearance: landed.clearance,
        total: landed.total,
        regime: landed.regime,
      },
      fetched_at: manifest.generated_at ?? new Date().toISOString(),
    });
  }
  return out;
}
