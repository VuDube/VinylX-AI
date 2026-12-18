import { Hono } from 'hono';
import type { Env } from './env';
import { refreshFx, warmManifest } from './lib/cron';
import { quotaGuard, type RequestBudget } from './lib/quota';
import { fx } from './routes/fx';
import { health } from './routes/health';
import { identify } from './routes/identify';
import { img } from './routes/img';
import { scan } from './routes/scan';
import { search } from './routes/search';

export const app = new Hono<{ Bindings: Env; Variables: { budget: RequestBudget } }>();

app.use('/api/*', quotaGuard);
app.get('/api/health', health);
app.post('/api/identify', identify);
app.get('/api/search', search);
app.get('/api/scan/:id', scan);
app.get('/api/fx', fx);
app.get('/api/img', img);
app.notFound((c) => {
  if (c.env.ASSETS) {
    return c.env.ASSETS.fetch(c.req.raw);
  }
  return c.json({ error: 'Not found' }, 404);
});

export default {
  fetch: app.fetch,
  async scheduled(
    ev: { cron: string },
    env: Env,
    ctx: { waitUntil(promise: Promise<unknown>): void },
  ) {
    if (ev.cron === '10 6 * * *') ctx.waitUntil(refreshFx(env));
    if (ev.cron === '20 6 * * *') ctx.waitUntil(warmManifest(env));
  },
};
