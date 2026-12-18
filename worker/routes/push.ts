import type { Context } from 'hono';
import { PushSubscribeSchema } from '../../shared/schemas';
import type { Env } from '../env';
import { sharedGovernor, type RequestBudget } from '../lib/quota';

async function hashEndpoint(endpoint: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(endpoint));
  return Array.from(new Uint8Array(digest))
    .slice(0, 10)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function pushStatus(c: Context<{ Bindings: Env }>) {
  const enabled =
    c.env.ENABLE_WEB_PUSH === 'true' &&
    Boolean(c.env.VAPID_PUBLIC_KEY) &&
    Boolean(c.env.VAPID_PRIVATE_KEY);
  return c.json({
    enabled,
    vapidPublicKey: enabled ? c.env.VAPID_PUBLIC_KEY : null,
  });
}

export async function pushSubscribe(
  c: Context<{ Bindings: Env; Variables: { budget: RequestBudget } }>,
) {
  if (c.env.ENABLE_WEB_PUSH !== 'true' || !c.env.VAPID_PUBLIC_KEY || !c.env.VAPID_PRIVATE_KEY) {
    return c.json({ error: 'Push notifications are not enabled on this server.' }, 503);
  }

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'Invalid request payload' }, 400);
  }

  const parsed = PushSubscribeSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Invalid push subscription details.' }, 400);
  }

  const subId = await hashEndpoint(parsed.data.endpoint);
  const saved = await sharedGovernor.putKv(
    c.env.VINYLX_CACHE,
    `push:sub:${subId}`,
    JSON.stringify({ ...parsed.data, updatedAt: new Date().toISOString() }),
    { expirationTtl: 2592000, mandatory: false },
  );

  if (!saved) {
    return c.json({ error: 'Busy right now — try again in a few seconds.' }, 503);
  }

  return c.json({ ok: true, id: subId });
}
