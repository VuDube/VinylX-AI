import type { Context } from 'hono';
import type { ListingData } from '../../shared/types';
import type { Env } from '../env';
import { cacheGetJson, cachePutJson } from '../lib/cache';
import { consumeSubrequest, type RequestBudget } from '../lib/quota';

export async function scan(c: Context<{ Bindings: Env; Variables: { budget: RequestBudget } }>) {
  const jobId = c.req.param('id');
  if (!jobId || !/^[a-zA-Z0-9-]+$/.test(jobId)) {
    return c.json({ error: 'Invalid job identifier' }, 400);
  }

  const budget = c.get('budget');
  const cacheKey = `scan:${jobId}`;
  const cached = await cacheGetJson<{ status: string; listings: ListingData[] }>(cacheKey, budget);
  if (cached) {
    return c.json(cached);
  }

  const owner = c.env.GH_OWNER && c.env.GH_OWNER !== '<github-owner>' ? c.env.GH_OWNER : null;
  if (!owner) {
    return c.json({ status: 'not_found', listings: [] }, 404);
  }

  if (budget && !consumeSubrequest(budget)) {
    return c.json({ status: 'pending', listings: [] }, 202);
  }

  const rawUrl = `https://raw.githubusercontent.com/${owner}/${c.env.GH_REPO}/gh-data/scans/${jobId}.json`;
  try {
    const res = await fetch(rawUrl, { headers: { 'User-Agent': 'VinylX-AI/1.0' } });
    if (!res.ok) {
      // Negative cache 15s (§5.3)
      await cachePutJson(cacheKey, { status: 'pending', listings: [] }, 15, budget);
      return c.json({ status: 'pending', listings: [] }, 202);
    }
    const payload = (await res.json()) as { listings?: ListingData[] };
    const result = { status: 'complete', listings: payload.listings ?? [] };
    // Positive cache 1h (§5.3)
    await cachePutJson(cacheKey, result, 3600, budget);
    return c.json(result);
  } catch {
    return c.json({ status: 'pending', listings: [] }, 202);
  }
}
