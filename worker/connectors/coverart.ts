import { consumeSubrequest, type RequestBudget } from '../lib/quota';

export function buildImageProxyUrl(externalUrl: string): string {
  return `/api/img?u=${encodeURIComponent(externalUrl)}`;
}

export async function resolveCoverArtUrl(
  mbid: string | null | undefined,
  budget?: RequestBudget,
): Promise<string | null> {
  if (!mbid) return null;
  const target = `https://coverartarchive.org/release/${encodeURIComponent(mbid)}/front-500`;
  if (budget && !consumeSubrequest(budget)) return null;
  try {
    const res = await fetch(target, {
      method: 'HEAD',
      redirect: 'follow',
      headers: { 'User-Agent': 'VinylX-AI/1.0' },
    });
    if (res.ok) {
      return buildImageProxyUrl(target);
    }
    return null;
  } catch {
    return null;
  }
}
