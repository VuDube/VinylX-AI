import { consumeSubrequest, type RequestBudget } from '../lib/quota';
import { isAllowedImageHost } from '../routes/img';

export function buildImageProxyUrl(externalUrl: string): string {
  return `/api/img?u=${encodeURIComponent(externalUrl)}`;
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
