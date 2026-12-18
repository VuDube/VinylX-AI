import type { Context } from 'hono';
import { getLatestFx } from '../connectors/fx';
import type { Env } from '../env';
import type { RequestBudget } from '../lib/quota';

export async function fx(c: Context<{ Bindings: Env; Variables: { budget: RequestBudget } }>) {
  const budget = c.get('budget');
  const force = c.req.query('refresh') === '1';
  const data = await getLatestFx(c.env, budget, force);
  return c.json(data, 200, {
    'Cache-Control': 'public, max-age=900',
  });
}
