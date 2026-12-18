import type { Env } from '../env';
import { cacheGetJson, cachePutJson } from '../lib/cache';
import { consumeSubrequest, type RequestBudget } from '../lib/quota';

const DISCOGS_UA = 'VinylX-AI/1.0 (+https://github.com/vinylx-ai/vinylx-ai)';

export interface DiscogsReleaseDetails {
  id: number;
  title: string;
  year?: number;
  lowest_price_zar?: number;
  num_for_sale?: number;
  uri: string;
  thumb?: string;
  labels?: Array<{ name: string; catno: string }>;
  tracklist?: Array<{ position: string; title: string }>;
}

export async function searchDiscogsRelease(
  query: string,
  env: Env,
  budget?: RequestBudget,
): Promise<DiscogsReleaseDetails | null> {
  if (!env.DISCOGS_TOKEN) return null; // Mandatory auth per C8 / §4.5
  const cacheKey = `discogs:q:${query.toLowerCase()}`;
  const cached = await cacheGetJson<DiscogsReleaseDetails | null>(cacheKey, budget);
  if (cached) return cached;

  if (budget && !consumeSubrequest(budget)) return null;
  try {
    const searchUrl = `https://api.discogs.com/database/search?q=${encodeURIComponent(query)}&type=release&format=Vinyl&per_page=3`;
    const res = await fetch(searchUrl, {
      headers: {
        Authorization: `Discogs token=${env.DISCOGS_TOKEN}`,
        'User-Agent': DISCOGS_UA,
        Accept: 'application/json',
      },
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      results?: Array<{ id: number; uri: string; title: string; year?: string; thumb?: string }>;
    };
    const top = json.results?.[0];
    if (!top) return null;

    if (budget && !consumeSubrequest(budget)) return null;
    const relRes = await fetch(`https://api.discogs.com/releases/${top.id}?curr_abbr=ZAR`, {
      headers: {
        Authorization: `Discogs token=${env.DISCOGS_TOKEN}`,
        'User-Agent': DISCOGS_UA,
        Accept: 'application/json',
      },
    });
    if (!relRes.ok) {
      return {
        id: top.id,
        title: top.title,
        ...(top.year ? { year: Number(top.year) } : {}),
        uri: `https://www.discogs.com${top.uri}`,
        ...(top.thumb ? { thumb: top.thumb } : {}),
      };
    }

    const rel = (await relRes.json()) as {
      id: number;
      title: string;
      year?: number;
      lowest_price?: number;
      num_for_sale?: number;
      uri?: string;
      images?: Array<{ uri?: string }>;
      labels?: Array<{ name: string; catno: string }>;
      tracklist?: Array<{ position: string; title: string }>;
    };

    const details: DiscogsReleaseDetails = {
      id: rel.id,
      title: rel.title,
      ...(rel.year !== undefined ? { year: rel.year } : {}),
      ...(rel.lowest_price !== undefined ? { lowest_price_zar: rel.lowest_price } : {}),
      ...(rel.num_for_sale !== undefined ? { num_for_sale: rel.num_for_sale } : {}),
      uri: rel.uri ?? `https://www.discogs.com/release/${rel.id}`,
      ...(rel.images?.[0]?.uri
        ? { thumb: rel.images[0].uri }
        : top.thumb
          ? { thumb: top.thumb }
          : {}),
      ...(rel.labels ? { labels: rel.labels } : {}),
      ...(rel.tracklist ? { tracklist: rel.tracklist } : {}),
    };
    await cachePutJson(cacheKey, details, 3600, budget);
    return details;
  } catch {
    return null;
  }
}
