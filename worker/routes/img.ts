import type { Context } from 'hono';
import type { Env } from '../env';
import { consumeSubrequest, type RequestBudget } from '../lib/quota';
import { isPrivateOrLoopbackHost } from '../lib/security';

const ALLOWED_HOST_PATTERNS = [
  /^coverartarchive\.org$/,
  /^(?:[a-z0-9-]+\.)+archive\.org$/,
  /^i\.discogs\.com$/,
  /^(?:[a-z0-9-]+\.)+mzstatic\.com$/,
  /^cdn\.shopify\.com$/,
];

const memoryBinaryCache = new Map<
  string,
  { buf: ArrayBuffer; contentType: string; expiresAt: number }
>();

function getWorkerCache(): Cache | null {
  try {
    const globalCaches = globalThis.caches as unknown as { default?: Cache } | undefined;
    return globalCaches?.default ?? null;
  } catch {
    return null;
  }
}

export function isAllowedImageHost(hostname: string): boolean {
  const clean = hostname.toLowerCase();
  if (isPrivateOrLoopbackHost(clean)) return false;
  return ALLOWED_HOST_PATTERNS.some((re) => re.test(clean));
}

async function readImageCache(cacheUrl: string, budget?: RequestBudget): Promise<Response | null> {
  if (budget && !consumeSubrequest(budget)) return null;
  const workerCache = getWorkerCache();
  if (workerCache) {
    const hit = await workerCache.match(new Request(cacheUrl));
    if (hit) return hit;
  }
  const mem = memoryBinaryCache.get(cacheUrl);
  if (mem && mem.expiresAt > Date.now()) {
    return new Response(mem.buf.slice(0), {
      status: 200,
      headers: {
        'Content-Type': mem.contentType,
        'Cache-Control': 'public, max-age=604800',
      },
    });
  }
  if (mem) memoryBinaryCache.delete(cacheUrl);
  return null;
}

async function writeImageCache(
  cacheUrl: string,
  buf: ArrayBuffer,
  contentType: string,
  budget?: RequestBudget,
): Promise<void> {
  if (budget && !consumeSubrequest(budget)) return;
  const workerCache = getWorkerCache();
  if (workerCache) {
    await workerCache.put(
      new Request(cacheUrl),
      new Response(buf.slice(0), {
        status: 200,
        headers: {
          'Content-Type': contentType,
          'Cache-Control': 'public, max-age=604800',
        },
      }),
    );
    return;
  }
  memoryBinaryCache.set(cacheUrl, {
    buf: buf.slice(0),
    contentType,
    expiresAt: Date.now() + 604800 * 1000,
  });
}

async function fetchBoundedImage(
  url: string,
  budget?: RequestBudget,
): Promise<{ status: number; buf?: ArrayBuffer; contentType?: string; error?: string }> {
  if (budget && !consumeSubrequest(budget)) {
    return { status: 429, error: 'Budget reached' };
  }
  const upstream = await fetch(url, {
    redirect: 'manual',
    headers: { 'User-Agent': 'VinylX-AI/1.0' },
  });

  if (upstream.status >= 300 && upstream.status < 400) {
    const location = upstream.headers.get('location');
    if (!location) return { status: 403, error: 'Blocked redirect' };
    const nextUrl = new URL(location, url);
    if (nextUrl.protocol !== 'https:' || !isAllowedImageHost(nextUrl.hostname)) {
      return { status: 403, error: 'Blocked redirect host' };
    }
    if (budget && !consumeSubrequest(budget)) {
      return { status: 429, error: 'Budget reached' };
    }
    const followed = await fetch(nextUrl.toString(), {
      redirect: 'error',
      headers: { 'User-Agent': 'VinylX-AI/1.0' },
    });
    if (!followed.ok) return { status: 404, error: 'Image unavailable' };
    const ctype = followed.headers.get('content-type') ?? '';
    if (!ctype.startsWith('image/')) return { status: 415, error: 'Invalid media type' };
    const buf = await followed.arrayBuffer();
    if (buf.byteLength > 2 * 1024 * 1024) return { status: 413, error: 'Image too large' };
    return { status: 200, buf, contentType: ctype };
  }

  if (!upstream.ok) return { status: 404, error: 'Image unavailable' };
  const ctype = upstream.headers.get('content-type') ?? '';
  if (!ctype.startsWith('image/')) return { status: 415, error: 'Invalid media type' };
  const buf = await upstream.arrayBuffer();
  if (buf.byteLength > 2 * 1024 * 1024) return { status: 413, error: 'Image too large' };
  return { status: 200, buf, contentType: ctype };
}

export async function img(c: Context<{ Bindings: Env; Variables: { budget: RequestBudget } }>) {
  const rawUrl = c.req.query('u');
  if (!rawUrl) {
    return c.json({ error: 'Missing image url' }, 400);
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return c.json({ error: 'Invalid url' }, 400);
  }

  if (parsed.protocol !== 'https:' || !isAllowedImageHost(parsed.hostname)) {
    return c.json({ error: 'Blocked image host' }, 403);
  }

  const budget = c.get('budget');
  const cacheUrl = `https://cache.vinylx.internal/img/${encodeURIComponent(parsed.toString())}`;
  const cached = await readImageCache(cacheUrl, budget);
  if (cached) return cached;

  try {
    const fetched = await fetchBoundedImage(parsed.toString(), budget);
    if (fetched.status !== 200 || !fetched.buf || !fetched.contentType) {
      return c.json(
        { error: fetched.error ?? 'Image unavailable' },
        fetched.status as 403 | 404 | 413 | 415 | 429,
      );
    }
    await writeImageCache(cacheUrl, fetched.buf, fetched.contentType, budget);
    return new Response(fetched.buf, {
      status: 200,
      headers: {
        'Content-Type': fetched.contentType,
        'Cache-Control': 'public, max-age=604800',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return c.json({ error: 'Image fetch failed' }, 502);
  }
}
