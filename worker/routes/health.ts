import type { Context } from 'hono';
import type { Env } from '../env';

export function health(c: Context<{ Bindings: Env }>) {
  return c.json({
    ok: true,
    version: '1.0.0',
    ts: new Date().toISOString(),
  });
}
