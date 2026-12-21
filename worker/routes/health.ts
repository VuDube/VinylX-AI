import type { Context } from 'hono';
import type { Env } from '../env';

export function health(c: Context<{ Bindings: Env }>) {
  return c.json({
    ok: true,
    version: '1.0.0',
    ts: new Date().toISOString(),
    capabilities: {
      voice: c.env.ENABLE_VOICE_SEARCH === 'true' && Boolean(c.env.AI),
      ebay: Boolean(c.env.EBAY_CLIENT_ID && c.env.EBAY_CLIENT_SECRET),
      browserRun:
        c.env.ENABLE_BROWSER_RUN === 'true' &&
        Boolean(c.env.CLOUDFLARE_ACCOUNT_ID) &&
        Boolean(c.env.CLOUDFLARE_API_TOKEN),
      push:
        c.env.ENABLE_WEB_PUSH === 'true' &&
        Boolean(c.env.VAPID_PUBLIC_KEY) &&
        Boolean(c.env.VAPID_PRIVATE_KEY),
      discogs: Boolean(c.env.DISCOGS_TOKEN),
      turnstile: Boolean(c.env.TURNSTILE_SECRET_KEY),
      deepScan: Boolean(
        c.env.GH_DISPATCH_TOKEN && c.env.GH_OWNER && c.env.GH_OWNER !== '<github-owner>',
      ),
      aiFallback: Boolean(
        c.env.GROQ_API_KEY || (c.env.GEMINI_API_KEY && c.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
      ),
    },
  });
}
