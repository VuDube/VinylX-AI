import type { FingerprintData, QueryIntent, ReleaseCandidate } from '../../shared/types';
import type { Env } from '../env';
import { cacheGetJson, cachePutJson } from '../lib/cache';
import { consumeSubrequest, sharedGovernor, type RequestBudget } from '../lib/quota';

const MB_USER_AGENT = 'VinylX-AI/1.0 (https://vinylx-ai.com; vinylxaudio@gmail.com)';

interface MbRelease {
  id: string;
  title?: string;
  date?: string;
  country?: string;
  barcode?: string;
  'artist-credit'?: Array<{ name?: string; artist?: { name?: string } }>;
  'label-info'?: Array<{ 'catalog-number'?: string; label?: { name?: string } }>;
  media?: Array<{ format?: string; 'track-count'?: number }>;
}

interface MbReleaseGroup {
  id: string;
  title?: string;
  'primary-type'?: string;
  'first-release-date'?: string;
  'artist-credit'?: Array<{ name?: string; artist?: { name?: string } }>;
}

interface MbRecording {
  id: string;
  title?: string;
  'artist-credit'?: Array<{ name?: string; artist?: { name?: string } }>;
  releases?: MbRelease[];
}

interface MbResponse {
  count?: number;
  releases?: MbRelease[];
  'release-groups'?: MbReleaseGroup[];
  recordings?: MbRecording[];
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

function extractArtist(
  credits?: Array<{ name?: string; artist?: { name?: string } }>,
): string {
  return (
    credits
      ?.map((ac) => ac.name ?? ac.artist?.name ?? '')
      .filter(Boolean)
      .join(', ') || 'Unknown Artist'
  );
}

function mapMbRelease(rel: MbRelease, fallbackBarcode: string | null): FingerprintData {
  const artist = extractArtist(rel['artist-credit']);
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

function mapMbReleaseToCandidate(
  rel: MbRelease,
  kind: 'album' | 'pressing' | 'recording' = 'pressing',
): ReleaseCandidate {
  const labelInfo = rel['label-info']?.[0];
  const yearMatch = rel.date?.match(/^(\d{4})/);
  const mediaFormats = (rel.media ?? []).map((m) => m.format ?? '').filter(Boolean).join(' + ');
  return {
    id: rel.id,
    artist: extractArtist(rel['artist-credit']),
    title: rel.title ?? 'Untitled Release',
    press_year: yearMatch ? Number(yearMatch[1]) : null,
    label: labelInfo?.label?.name ?? null,
    catalog_no: labelInfo?.['catalog-number'] ?? null,
    country: rel.country ?? null,
    barcode_ean: rel.barcode ?? null,
    mbid: rel.id,
    format: mediaFormats || 'Vinyl',
    kind,
  };
}

function escapeMbPhrase(value: string): string {
  return value.replace(/["\\]/g, '').trim();
}

export async function lookupMusicBrainzByBarcode(
  barcode: string,
  env: Env,
  budget?: RequestBudget,
): Promise<{ count: number; match: FingerprintData | null; candidates: ReleaseCandidate[] }> {
  const clean = barcode.replace(/\D/g, '');
  const cacheKey = `mb:v2:barcode:${clean}`;
  const cached = await cacheGetJson<{
    count: number;
    match: FingerprintData | null;
    candidates: ReleaseCandidate[];
  }>(cacheKey, budget);
  if (cached) return cached;

  await waitForMbRateSlot(env, budget);
  const url = `https://musicbrainz.org/ws/2/release/?query=barcode:${encodeURIComponent(clean)}&fmt=json&limit=8`;
  const data = await fetchMbWithBackoff(url, budget);
  if (!data || !data.releases || data.releases.length === 0) {
    const empty = { count: 0, match: null, candidates: [] };
    await cachePutJson(cacheKey, empty, 86400, budget);
    return empty;
  }

  const vinylFirst = [...data.releases].sort((a, b) => {
    const aV = (a.media ?? []).some((m) => /vinyl|lp|12"|7"/i.test(m.format ?? '')) ? 0 : 1;
    const bV = (b.media ?? []).some((m) => /vinyl|lp|12"|7"/i.test(m.format ?? '')) ? 0 : 1;
    return aV - bV;
  });
  const best = vinylFirst[0] ?? null;
  const result = {
    count: data.count ?? vinylFirst.length,
    match: best ? mapMbRelease(best, clean) : null,
    candidates: vinylFirst.slice(0, 6).map((r) => mapMbReleaseToCandidate(r, 'pressing')),
  };
  await cachePutJson(cacheKey, result, 86400, budget);
  return result;
}

export async function searchMusicBrainzCandidates(
  params: {
    artist?: string;
    title: string;
    catalog_no?: string | null;
    intent?: QueryIntent;
  },
  env: Env,
  budget?: RequestBudget,
): Promise<{ match: FingerprintData | null; candidates: ReleaseCandidate[] }> {
  const intent = params.intent ?? 'artist_title';
  const cleanTitle = escapeMbPhrase(params.title);
  const cleanArtist =
    params.artist && params.artist !== 'Unknown Artist' ? escapeMbPhrase(params.artist) : '';

  // 1. Artist-only query: return distinct albums/EPs (release-groups) for Album Picker
  if (intent === 'artist_only' && (cleanArtist || cleanTitle)) {
    const artistQuery = cleanArtist || cleanTitle;
    const cacheKey = `mb:v2:artist:${artistQuery.toLowerCase()}`;
    const cached = await cacheGetJson<{
      match: FingerprintData | null;
      candidates: ReleaseCandidate[];
    }>(cacheKey, budget);
    if (cached) return cached;

    await waitForMbRateSlot(env, budget);
    const rgUrl = `https://musicbrainz.org/ws/2/release-group/?query=${encodeURIComponent(`artist:"${artistQuery}" AND (primarytype:album OR primarytype:ep)`)}&fmt=json&limit=12`;
    const rgData = await fetchMbWithBackoff(rgUrl, budget);
    const groups = (rgData?.['release-groups'] ?? []).filter((g) => Boolean(g.title));

    const seen = new Set<string>();
    const candidates: ReleaseCandidate[] = [];
    for (const g of groups) {
      const titleKey = (g.title ?? '').toLowerCase();
      if (seen.has(titleKey)) continue;
      seen.add(titleKey);
      const yrMatch = g['first-release-date']?.match(/^(\d{4})/);
      candidates.push({
        id: g.id,
        artist: extractArtist(g['artist-credit']) !== 'Unknown Artist'
          ? extractArtist(g['artist-credit'])
          : artistQuery,
        title: g.title ?? 'Untitled Album',
        press_year: yrMatch ? Number(yrMatch[1]) : null,
        label: null,
        catalog_no: null,
        barcode_ean: null,
        mbid: null,
        format: g['primary-type'] ?? 'Album',
        kind: 'album',
      });
      if (candidates.length >= 10) break;
    }

    const result = { match: null, candidates };
    await cachePutJson(cacheKey, result, 86400, budget);
    return result;
  }

  // 2. Song-only query: resolve recordings back to parent vinyl releases
  if (intent === 'song_only' && cleanTitle) {
    const cacheKey = `mb:v2:rec:${cleanTitle.toLowerCase()}`;
    const cached = await cacheGetJson<{
      match: FingerprintData | null;
      candidates: ReleaseCandidate[];
    }>(cacheKey, budget);
    if (cached) return cached;

    await waitForMbRateSlot(env, budget);
    const recUrl = `https://musicbrainz.org/ws/2/recording/?query=${encodeURIComponent(`recording:"${cleanTitle}"`)}&fmt=json&limit=8`;
    const recData = await fetchMbWithBackoff(recUrl, budget);
    const candidates: ReleaseCandidate[] = [];
    const seenRel = new Set<string>();
    let bestMatch: FingerprintData | null = null;

    for (const rec of recData?.recordings ?? []) {
      const artist = extractArtist(rec['artist-credit']);
      for (const rel of rec.releases ?? []) {
        if (!rel.id || seenRel.has(rel.id)) continue;
        seenRel.add(rel.id);
        const credits = rel['artist-credit'] ?? rec['artist-credit'];
        const mergedRel: MbRelease = credits ? { ...rel, 'artist-credit': credits } : rel;
        const mapped = mapMbReleaseToCandidate(mergedRel, 'recording');
        if (mapped.artist === 'Unknown Artist' && artist !== 'Unknown Artist') {
          mapped.artist = artist;
        }
        candidates.push(mapped);
        if (!bestMatch) {
          bestMatch = {
            ...mapMbRelease(mergedRel, null),
            track_name: rec.title ?? null,
          };
        }
        if (candidates.length >= 8) break;
      }
      if (candidates.length >= 8) break;
    }

    const result = { match: bestMatch, candidates };
    await cachePutJson(cacheKey, result, 86400, budget);
    return result;
  }

  // 3. Release / catalog number / Artist - Title query with multi-pressing candidates
  const parts: string[] = [];
  if (params.catalog_no) {
    parts.push(`catno:"${escapeMbPhrase(params.catalog_no)}"`);
  } else {
    parts.push(`release:"${cleanTitle}"`);
    if (cleanArtist) {
      parts.push(`artist:"${cleanArtist}"`);
    }
  }
  const query = parts.join(' AND ');
  const cacheKey = `mb:v2:q:${query.toLowerCase()}`;
  const cached = await cacheGetJson<{
    match: FingerprintData | null;
    candidates: ReleaseCandidate[];
  }>(cacheKey, budget);
  if (cached) return cached;

  await waitForMbRateSlot(env, budget);
  const url = `https://musicbrainz.org/ws/2/release/?query=${encodeURIComponent(query)}&fmt=json&limit=10`;
  const data = await fetchMbWithBackoff(url, budget);
  const releases = data?.releases ?? [];
  if (releases.length === 0) return { match: null, candidates: [] };

  const sorted = [...releases].sort((a, b) => {
    const aV = (a.media ?? []).some((m) => /vinyl|lp|12"|7"/i.test(m.format ?? '')) ? 0 : 1;
    const bV = (b.media ?? []).some((m) => /vinyl|lp|12"|7"/i.test(m.format ?? '')) ? 0 : 1;
    return aV - bV;
  });

  const best = sorted[0];
  if (!best) return { match: null, candidates: [] };
  const result = {
    match: mapMbRelease(best, null),
    candidates: sorted.slice(0, 8).map((r) => mapMbReleaseToCandidate(r, 'pressing')),
  };
  await cachePutJson(cacheKey, result, 86400, budget);
  return result;
}

export async function searchMusicBrainzRelease(
  params: { artist?: string; title: string; catalog_no?: string | null },
  env: Env,
  budget?: RequestBudget,
): Promise<FingerprintData | null> {
  const res = await searchMusicBrainzCandidates(params, env, budget);
  return res.match;
}
