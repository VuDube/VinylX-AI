import type { Context } from 'hono';
import type { Env } from '../env';
import { fetchPopularCatalogShard } from '../lib/manifest';
import type { RequestBudget } from '../lib/quota';

export async function shardPopular(
  c: Context<{ Bindings: Env; Variables: { budget: RequestBudget } }>,
) {
  const budget = c.get('budget');
  const records = await fetchPopularCatalogShard(c.env, budget);
  return c.json({ items: records }, 200, { 'Cache-Control': 'public, max-age=3600' });
}
