import type { Context } from 'hono';
import type { Env } from '../env';
import { consumeSubrequest, type RequestBudget } from '../lib/quota';

const ALLOWED_HOST_PATTERNS = [
  /^coverartarchive\.org$/,
  /^(?:[a-z0-9-]+\.)+archive\.org$/,
  /^i\.discogs\.com$/,
  /^(?:[a-z0-9-]+\.)+mzstatic\.com$/,
  /^cdn\.shopify\.com$/,
];

export function isAllowedImageHost(hostname: string): boolean {
  const clean = hostname.toLowerCase();
  return ALLOWED_HOST_PATTERNS.some((re) => re.test(clean));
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
  if (budget && !consumeSubrequest(budget)) {
    return c.json({ error: 'Budget reached' }, 429);
  }

  try {
    const upstream = await fetch(parsed.toString(), {
      redirect: 'manual',
      headers: { 'User-Agent': 'VinylX-AI/1.0' },
    });

    // Block off-list redirects explicitly (SSRF protection §9.8)
    if (upstream.status >= 300 && upstream.status < 400) {
      const location = upstream.headers.get('location');
      if (!location) return c.json({ error: 'Blocked redirect' }, 403);
      const nextUrl = new URL(location, parsed);
      if (nextUrl.protocol !== 'https:' || !isAllowedImageHost(nextUrl.hostname)) {
        return c.json({ error: 'Blocked redirect host' }, 403);
      }
      const followed = await fetch(nextUrl.toString(), {
        redirect: 'error',
        headers: { 'User-Agent': 'VinylX-AI/1.0' },
      });
      if (!followed.ok) return c.json({ error: 'Image unavailable' }, 404);
      const ctype = followed.headers.get('content-type') ?? '';
      if (!ctype.startsWith('image/')) return c.json({ error: 'Invalid media type' }, 415);
      const buf = await followed.arrayBuffer();
      if (buf.byteLength > 2 * 1024 * 1024) return c.json({ error: 'Image too large' }, 413);
      return new Response(buf, {
        status: 200,
        headers: {
          'Content-Type': ctype,
          'Cache-Control': 'public, max-age=604800',
        },
      });
    }

    if (!upstream.ok) {
      return c.json({ error: 'Image unavailable' }, 404);
    }

    const contentType = upstream.headers.get('content-type') ?? '';
    if (!contentType.startsWith('image/')) {
      return c.json({ error: 'Invalid media type' }, 415);
    }
    const buf = await upstream.arrayBuffer();
    if (buf.byteLength > 2 * 1024 * 1024) {
      return c.json({ error: 'Image too large' }, 413);
    }

    return new Response(buf, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=604800',
      },
    });
  } catch {
    return c.json({ error: 'Image fetch failed' }, 502);
  }
}
