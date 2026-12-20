import { normalizeText } from '../../shared/matching';
import { cacheGetJson, cachePutJson } from '../lib/cache';
import { consumeSubrequest, type RequestBudget } from '../lib/quota';

export interface ItunesPreviewResult {
  previewUrl: string | null;
  trackName: string | null;
  artworkUrl: string | null;
  collectionName: string | null;
  tracks: string[];
}

const recentCallTimestamps: number[] = [];

async function respectItunesRateLimit(): Promise<void> {
  const now = Date.now();
  while (recentCallTimestamps.length > 0 && now - (recentCallTimestamps[0] ?? 0) > 60000) {
    recentCallTimestamps.shift();
  }
  if (recentCallTimestamps.length >= 18) {
    // Soft self-throttle below 20/min (§9.8)
    return;
  }
  recentCallTimestamps.push(now);
}

interface ItunesItem {
  wrapperType?: string;
  artistName?: string;
  collectionName?: string;
  trackName?: string;
  previewUrl?: string;
  artworkUrl100?: string;
}

function tokenOverlapRatio(expected: string, candidate: string): number {
  const expTokens = normalizeText(expected)
    .split(' ')
    .filter((t) => t.length >= 2);
  if (expTokens.length === 0) return 0;
  const candNorm = normalizeText(candidate);
  if (!candNorm) return 0;
  let hits = 0;
  for (const tok of expTokens) {
    if (candNorm.includes(tok)) hits += 1;
  }
  return hits / expTokens.length;
}

function isConfidentItunesMatch(
  item: ItunesItem,
  expectedArtist?: string | null,
  expectedTitle?: string | null,
): boolean {
  const cleanArtist =
    expectedArtist && expectedArtist !== 'Unknown Artist' ? expectedArtist.trim() : '';
  const cleanTitle = (expectedTitle ?? '').trim();
  if (!cleanArtist && !cleanTitle) return false;

  if (cleanArtist) {
    const artistScore = tokenOverlapRatio(cleanArtist, item.artistName ?? '');
    if (artistScore < 0.6) return false;
  }

  if (cleanTitle) {
    const albumScore = tokenOverlapRatio(cleanTitle, item.collectionName ?? '');
    const trackScore = tokenOverlapRatio(cleanTitle, item.trackName ?? '');
    if (Math.max(albumScore, trackScore) < 0.6) return false;
  }

  return true;
}

export async function fetchItunesPreview(
  params: {
    term: string;
    barcode?: string | null;
    expectedArtist?: string | null;
    expectedTitle?: string | null;
  },
  budget?: RequestBudget,
): Promise<ItunesPreviewResult | null> {
  const key = `itunes:v2:${(params.barcode ?? `${params.expectedArtist ?? ''}|${params.expectedTitle ?? ''}|${params.term}`).toLowerCase()}`;
  const cached = await cacheGetJson<ItunesPreviewResult>(key, budget);
  if (cached) return cached;

  if (budget && !consumeSubrequest(budget)) return null;
  await respectItunesRateLimit();

  try {
    const url = params.barcode
      ? `https://itunes.apple.com/lookup?upc=${encodeURIComponent(params.barcode)}&entity=song&country=ZA&limit=10`
      : `https://itunes.apple.com/search?term=${encodeURIComponent(params.term)}&entity=song&country=ZA&limit=10`;

    const res = await fetch(url, { headers: { 'User-Agent': 'VinylX-AI/1.0' } });
    if (!res.ok) return null;
    const json = (await res.json()) as { results?: ItunesItem[] };
    const rawItems = json.results ?? [];
    if (rawItems.length === 0) return null;

    // Barcode/UPC lookup is already exact; keyword searches must pass strict artist+title check
    const items = params.barcode
      ? rawItems
      : params.expectedArtist || params.expectedTitle
        ? rawItems.filter((item) =>
            isConfidentItunesMatch(item, params.expectedArtist, params.expectedTitle),
          )
        : rawItems;

    if (items.length === 0) return null;

    const firstWithPreview = items.find(
      (i) => typeof i.previewUrl === 'string' && i.previewUrl.length > 0,
    );
    const firstAlbum = items.find((i) => typeof i.artworkUrl100 === 'string');
    const tracks = items
      .map((i) => i.trackName)
      .filter((t): t is string => typeof t === 'string' && t.length > 0)
      .slice(0, 12);

    const out: ItunesPreviewResult = {
      previewUrl: firstWithPreview?.previewUrl ?? null,
      trackName: firstWithPreview?.trackName ?? tracks[0] ?? null,
      artworkUrl: firstAlbum?.artworkUrl100?.replace('100x100bb', '600x600bb') ?? null,
      collectionName: firstAlbum?.collectionName ?? null,
      tracks,
    };
    await cachePutJson(key, out, 86400, budget);
    return out;
  } catch {
    return null;
  }
}
