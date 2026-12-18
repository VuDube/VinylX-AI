import type { FingerprintData } from '../../shared/types';
import type { Env } from '../env';
import { cacheGetJson, cachePutJson } from '../lib/cache';
import { consumeSubrequest, sharedGovernor, type RequestBudget } from '../lib/quota';

const MB_USER_AGENT = 'VinylX-AI/1.0 (+https://github.com/vinylx-ai/vinylx-ai; ops@vinylx.local)';

interface MbRelease {
  id: string;
  title?: string;
  date?: string;
  barcode?: string;
  'artist-credit'?: Array<{ name?: string; artist?: { name?: string } }>;
  'label-info'?: Array<{ 'catalog-number'?: string; label?: { name?: string } }>;
  media?: Array<{ format?: string; 'track-count'?: number }>;
}

interface MbResponse {
  count?: number;
  releases?: MbRelease[];
}

async function waitForMbRateSlot(env: Env, budget?: RequestBudget): Promise<void> {
  if (budget && !consumeSubrequest(budget)) return;
  const lastRaw = await env.VINYLX_CACHE.get<string>('mb:last_ts', 'text');
  const last = lastRaw ? Number(lastRaw) : 0;
  const waitMs = Math.max(0, 1050 - (Date.now() - last));
  if (waitMs > 0 && waitMs <= 1200) {
    await new Promise((r) => setTimeout(r, waitMs));
  }
  await sharedGovernor.putKv(env.VINYLX_CACHE, 'mb:last_ts', String(Date.now()), {
    expirationTtl: 60,
    mandatory: false,
    ...(budget ? { budget } : {}),
  });
}

async function fetchMbWithBackoff(url: string, budget?: RequestBudget): Promise<MbResponse | null> {
  const backoffs = [1000, 2000, 4000];
  for (let attempt = 0; attempt <= backoffs.length; attempt++) {
    if (budget && !consumeSubrequest(budget)) return null;
    const res = await fetch(url, {
      headers: {
        'User-Agent': MB_USER_AGENT,
        Accept: 'application/json',
      },
    });
    if (res.ok) {
      return (await res.json()) as MbResponse;
    }
    if (res.status === 503 && attempt < backoffs.length) {
      await new Promise((r) => setTimeout(r, backoffs[attempt]));
      continue;
    }
    return null;
  }
  return null;
}

function mapMbRelease(rel: MbRelease, fallbackBarcode: string | null): FingerprintData {
  const artist =
    rel['artist-credit']
      ?.map((ac) => ac.name ?? ac.artist?.name ?? '')
      .filter(Boolean)
      .join(', ') || 'Unknown Artist';
  const labelInfo = rel['label-info']?.[0];
  const yearMatch = rel.date?.match(/^(\d{4})/);
  const mediaFormats = (rel.media ?? []).map((m) => m.format ?? '').join(' ');
  const isVinyl = /vinyl|12"|7"|lp/i.test(mediaFormats);

  return {
    artist,
    title: rel.title ?? 'Untitled Release',
    format: 'Vinyl',
    press_year: yearMatch ? Number(yearMatch[1]) : null,
    label: labelInfo?.label?.name ?? null,
    catalog_no: labelInfo?.['catalog-number'] ?? null,
    barcode_ean: rel.barcode ?? fallbackBarcode,
    discogs_release_id: null,
    confidence: rel.barcode && fallbackBarcode ? 1.0 : isVinyl ? 0.85 : 0.7,
    mbid: rel.id,
  };
}

export async function lookupMusicBrainzByBarcode(
  barcode: string,
  env: Env,
  budget?: RequestBudget,
): Promise<{ count: number; match: FingerprintData | null }> {
  const clean = barcode.replace(/\D/g, '');
  const cacheKey = `mb:barcode:${clean}`;
  const cached = await cacheGetJson<{ count: number; match: FingerprintData | null }>(
    cacheKey,
    budget,
  );
  if (cached) return cached;

  await waitForMbRateSlot(env, budget);
  const url = `https://musicbrainz.org/ws/2/release/?query=barcode:${encodeURIComponent(clean)}&fmt=json&limit=5`;
  const data = await fetchMbWithBackoff(url, budget);
  if (!data || !data.releases || data.releases.length === 0) {
    const empty = { count: 0, match: null };
    await cachePutJson(cacheKey, empty, 86400, budget);
    return empty;
  }

  // Prefer explicit Vinyl release if multiple pressings share barcode
  const vinylRel =
    data.releases.find((r) =>
      (r.media ?? []).some((m) => /vinyl|lp|12"|7"/i.test(m.format ?? '')),
    ) ?? data.releases[0];
  const result = {
    count: data.count ?? data.releases.length,
    match: vinylRel ? mapMbRelease(vinylRel, clean) : null,
  };
  await cachePutJson(cacheKey, result, 86400, budget);
  return result;
}

export async function searchMusicBrainzRelease(
  params: { artist?: string; title: string; catalog_no?: string | null },
  env: Env,
  budget?: RequestBudget,
): Promise<FingerprintData | null> {
  const parts: string[] = [];
  if (params.catalog_no) {
    parts.push(`catno:"${params.catalog_no}"`);
  } else {
    parts.push(`release:"${params.title.replace(/"/g, '')}"`);
    if (params.artist && params.artist !== 'Unknown Artist') {
      parts.push(`artist:"${params.artist.replace(/"/g, '')}"`);
    }
  }
  const query = parts.join(' AND ');
  const cacheKey = `mb:q:${query.toLowerCase()}`;
  const cached = await cacheGetJson<FingerprintData | null>(cacheKey, budget);
  if (cached) return cached;

  await waitForMbRateSlot(env, budget);
  const url = `https://musicbrainz.org/ws/2/release/?query=${encodeURIComponent(query)}&fmt=json&limit=5`;
  const data = await fetchMbWithBackoff(url, budget);
  const releases = data?.releases ?? [];
  if (releases.length === 0) return null;

  const vinylRel =
    releases.find((r) => (r.media ?? []).some((m) => /vinyl|lp|12"|7"/i.test(m.format ?? ''))) ??
    releases[0];
  if (!vinylRel) return null;
  const mapped = mapMbRelease(vinylRel, null);
  await cachePutJson(cacheKey, mapped, 86400, budget);
  return mapped;
}
