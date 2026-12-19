import { Hono } from 'hono';
import type { Env } from './env';
import { refreshFx, warmManifest } from './lib/cron';
import { quotaGuard, type RequestBudget } from './lib/quota';
import { applySecurityHeaders } from './lib/security';
import { fx } from './routes/fx';
import { health } from './routes/health';
import { identify } from './routes/identify';
import { img } from './routes/img';
import { modelProxy } from './routes/model';
import { pushStatus, pushSubscribe } from './routes/push';
import { scan } from './routes/scan';
import { search } from './routes/search';
import { shardPopular } from './routes/shard';

export const app = new Hono<{ Bindings: Env; Variables: { budget: RequestBudget } }>();

app.use('*', async (c, next) => {
  await next();
  const isHtml = (c.res.headers.get('Content-Type') ?? '').includes('text/html');
  applySecurityHeaders(c.res.headers, isHtml);
});

app.use('/api/*', quotaGuard);
app.get('/api/health', health);
app.post('/api/identify', identify);
app.get('/api/search', search);
app.get('/api/scan/:id', scan);
app.get('/api/fx', fx);
app.get('/api/img', img);
app.get('/api/model/:name', modelProxy);
app.on('HEAD', '/api/model/:name', modelProxy);
app.get('/api/shard/popular', shardPopular);
app.get('/api/push/status', pushStatus);
app.post('/api/push/subscribe', pushSubscribe);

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
