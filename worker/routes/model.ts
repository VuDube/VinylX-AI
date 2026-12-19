import type { Context } from 'hono';
import {
  buildReleaseAssetUrl,
  isAllowedModelReleaseUrl,
  isValidModelResource,
  MODEL_MANIFEST_FILENAME,
  MODEL_MANIFEST_MAX_BYTES,
  MODEL_SPECS,
  ModelManifest,
} from '../../shared/models';
import type { Env } from '../env';
import { consumeSubrequest, type RequestBudget } from '../lib/quota';
import { isPrivateOrLoopbackHost } from '../lib/security';

const MAX_REDIRECTS = 3;

async function fetchAllowlistedRelease(
  initialUrl: string,
  method: 'GET' | 'HEAD',
  rangeHeader: string | null,
  budget: RequestBudget,
): Promise<Response | null> {
  let currentUrl = initialUrl;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    if (!isAllowedModelReleaseUrl(currentUrl)) return null;
    const parsed = new URL(currentUrl);
    if (isPrivateOrLoopbackHost(parsed.hostname)) return null;
    if (!consumeSubrequest(budget)) return null;

    const reqHeaders = new Headers({
      'User-Agent': 'VinylX-AI/1.0',
    });
    if (rangeHeader && /^bytes=\d*-\d*$/.test(rangeHeader.trim())) {
      reqHeaders.set('Range', rangeHeader.trim());
    }

    const res = await fetch(currentUrl, {
      method,
      headers: reqHeaders,
      redirect: 'manual',
      signal: AbortSignal.timeout(15_000),
    });

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) return null;
      try {
        currentUrl = new URL(loc, currentUrl).toString();
      } catch {
        return null;
      }
      continue;
    }

    return res;
  }
  return null;
}

export async function modelProxy(
  c: Context<{ Bindings: Env; Variables: { budget: RequestBudget } }>,
) {
  const budget = c.get('budget');
  const rawName = (c.req.param('name') ?? '').trim().toLowerCase();
  if (!isValidModelResource(rawName)) {
    return c.json({ error: 'Requested offline file was not found.' }, 404);
  }

  const releaseTag = c.env.MODEL_RELEASE_TAG?.trim();
  if (!releaseTag) {
    return c.json(
      {
        error: 'Offline helper files are not published yet.',
        available: false,
      },
      503,
    );
  }

  const method = c.req.method === 'HEAD' ? 'HEAD' : 'GET';
  const manifestUrl = buildReleaseAssetUrl(
    c.env.GH_OWNER,
    c.env.GH_REPO,
    releaseTag,
    MODEL_MANIFEST_FILENAME,
  );
  if (!manifestUrl) {
    return c.json(
      {
        error: 'Offline helper files are not configured yet.',
        available: false,
      },
      503,
    );
  }

  if (rawName === 'manifest') {
    const manifestRes = await fetchAllowlistedRelease(manifestUrl, method, null, budget);
    if (!manifestRes || !manifestRes.ok) {
      return c.json(
        { error: 'Offline helper files are not published yet.', available: false },
        503,
      );
    }
    const len = Number(manifestRes.headers.get('content-length') ?? '0');
    if (len > MODEL_MANIFEST_MAX_BYTES) {
      return c.json({ error: 'Offline file metadata exceeded size limit.' }, 502);
    }
    if (method === 'HEAD') {
      return new Response(null, {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'public, max-age=300',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }
    const rawJson = await manifestRes.json().catch(() => null);
    const parsed = ModelManifest.safeParse(rawJson);
    if (!parsed.success) {
      return c.json({ error: 'Offline file metadata could not be verified.' }, 502);
    }
    return new Response(JSON.stringify(parsed.data), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=300',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }

  const spec = MODEL_SPECS[rawName];
  // Fetch & validate manifest first so checksum and size cap are pinned
  const manifestRes = await fetchAllowlistedRelease(manifestUrl, 'GET', null, budget);
  if (!manifestRes || !manifestRes.ok) {
    return c.json(
      { error: 'Offline helper files are not published yet.', available: false },
      503,
    );
  }
  const manifestJson = await manifestRes.json().catch(() => null);
  const manifestParsed = ModelManifest.safeParse(manifestJson);
  if (!manifestParsed.success) {
    return c.json({ error: 'Offline file metadata could not be verified.' }, 502);
  }
  const entry = manifestParsed.data.assets.find((a) => a.name === spec.name);
  if (!entry || entry.sizeBytes > spec.maxBytes) {
    return c.json({ error: 'Requested offline file is not available.' }, 404);
  }

  const assetUrl = buildReleaseAssetUrl(
    c.env.GH_OWNER,
    c.env.GH_REPO,
    manifestParsed.data.releaseTag,
    entry.filename,
  );
  if (!assetUrl) {
    return c.json({ error: 'Offline file source rejected.' }, 502);
  }

  const upstream = await fetchAllowlistedRelease(
    assetUrl,
    method,
    c.req.header('range') ?? null,
    budget,
  );
  if (!upstream || (!upstream.ok && upstream.status !== 206)) {
    return c.json({ error: 'Offline helper file could not be downloaded right now.' }, 502);
  }

  const contentLength = Number(upstream.headers.get('content-length') ?? '0');
  if (contentLength > spec.maxBytes) {
    return c.json({ error: 'Offline helper file exceeded maximum allowed size.' }, 502);
  }

  const resHeaders = new Headers({
    'Content-Type': 'application/octet-stream',
    'Cache-Control': 'public, max-age=31536000, immutable',
    'X-Content-Type-Options': 'nosniff',
    'X-Model-Sha256': entry.sha256,
    'X-Model-Size': String(entry.sizeBytes),
    'Accept-Ranges': 'bytes',
  });
  if (contentLength > 0) resHeaders.set('Content-Length', String(contentLength));
  const contentRange = upstream.headers.get('content-range');
  if (contentRange) resHeaders.set('Content-Range', contentRange);

  return new Response(method === 'HEAD' ? null : upstream.body, {
    status: upstream.status === 206 ? 206 : 200,
    headers: resHeaders,
  });
}
