import type { ArtworkGalleryItem } from '../../shared/types';
import { consumeSubrequest, type RequestBudget } from '../lib/quota';
import { isAllowedImageHost } from '../routes/img';

export function buildImageProxyUrl(externalUrl: string): string {
  return `/api/img?u=${encodeURIComponent(externalUrl)}`;
}

interface CaaImage {
  image?: string;
  types?: string[];
  front?: boolean;
  back?: boolean;
  thumbnails?: {
    '500'?: string;
    '1200'?: string;
    large?: string;
  };
}

export async function resolveCoverArtGallery(
  mbid: string | null | undefined,
  budget?: RequestBudget,
): Promise<ArtworkGalleryItem[]> {
  if (!mbid) return [];
  if (budget && !consumeSubrequest(budget)) return [];
  try {
    const res = await fetch(`https://coverartarchive.org/release/${encodeURIComponent(mbid)}`, {
      headers: {
        'User-Agent': 'VinylX-AI/1.0 (https://vinylx-ai.com; vinylxaudio@gmail.com)',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { images?: CaaImage[] };
    const items: ArtworkGalleryItem[] = [];
    for (const img of (data.images ?? []).slice(0, 6)) {
      const candidateUrl =
        img.thumbnails?.['1200'] ?? img.thumbnails?.large ?? img.thumbnails?.['500'] ?? img.image;
      if (!candidateUrl) continue;
      try {
        const parsed = new URL(candidateUrl);
        if (parsed.protocol !== 'https:' || !isAllowedImageHost(parsed.hostname)) continue;
      } catch {
        continue;
      }
      const types = Array.isArray(img.types) ? img.types : [];
      const label = img.front
        ? 'Front Cover'
        : img.back
          ? 'Back Sleeve'
          : types.some((t) => /medium/i.test(t))
            ? 'Center Label'
            : types[0] || 'Artwork';
      items.push({
        url: buildImageProxyUrl(candidateUrl),
        label,
        types,
      });
    }
    return items;
  } catch {
    return [];
  }
}

export async function resolveCoverArtUrl(
  mbid: string | null | undefined,
  budget?: RequestBudget,
): Promise<string | null> {
  if (!mbid) return null;
  let current = `https://coverartarchive.org/release/${encodeURIComponent(mbid)}/front-500`;
  const original = current;

  for (let hop = 0; hop < 3; hop += 1) {
    if (budget && !consumeSubrequest(budget)) return null;
    try {
      const res = await fetch(current, {
        method: 'HEAD',
        redirect: 'manual',
        headers: { 'User-Agent': 'VinylX-AI/1.0' },
      });

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get('location');
        if (!location) return null;
        const nextUrl = new URL(location, current);
        if (nextUrl.protocol !== 'https:' || !isAllowedImageHost(nextUrl.hostname)) {
          return null;
        }
        current = nextUrl.toString();
        continue;
      }

      if (res.ok) {
        return buildImageProxyUrl(original);
      }
      return null;
    } catch {
      return null;
    }
  }
  return null;
}
