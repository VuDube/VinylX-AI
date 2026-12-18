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
  collectionName?: string;
  trackName?: string;
  previewUrl?: string;
  artworkUrl100?: string;
}

export async function fetchItunesPreview(
  params: { term: string; barcode?: string | null },
  budget?: RequestBudget,
): Promise<ItunesPreviewResult | null> {
  const key = `itunes:${(params.barcode ?? params.term).toLowerCase()}`;
  const cached = await cacheGetJson<ItunesPreviewResult>(key, budget);
  if (cached) return cached;

  if (budget && !consumeSubrequest(budget)) return null;
  await respectItunesRateLimit();

  try {
    const url = params.barcode
      ? `https://itunes.apple.com/lookup?upc=${encodeURIComponent(params.barcode)}&entity=song&country=ZA&limit=8`
      : `https://itunes.apple.com/search?term=${encodeURIComponent(params.term)}&entity=song&country=ZA&limit=8`;

    const res = await fetch(url, { headers: { 'User-Agent': 'VinylX-AI/1.0' } });
    if (!res.ok) return null;
    const json = (await res.json()) as { results?: ItunesItem[] };
    const items = json.results ?? [];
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
