import type { Env } from '../env';
import { canContinueOptional, consumeSubrequest, type RequestBudget } from '../lib/quota';

export interface SpotRefreshResult {
  price: number;
  currency: string;
  in_stock: boolean;
  title?: string;
}

export async function spotRefreshWithBrowserRun(
  url: string,
  env: Env,
  budget?: RequestBudget,
): Promise<SpotRefreshResult | null> {
  if (
    env.ENABLE_BROWSER_RUN !== 'true' ||
    !env.CLOUDFLARE_ACCOUNT_ID ||
    !env.CLOUDFLARE_API_TOKEN
  ) {
    return null;
  }
  if (budget && !canContinueOptional(budget)) return null;
  if (budget && !consumeSubrequest(budget)) return null;

  try {
    const endpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(env.CLOUDFLARE_ACCOUNT_ID)}/browser-rendering/json`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.CLOUDFLARE_API_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        url,
        prompt: 'Extract price, ISO currency code, availability boolean, and page title as JSON.',
        response_format: {
          type: 'json_schema',
          json_schema: {
            type: 'object',
            properties: {
              price: { type: 'number' },
              currency: { type: 'string' },
              in_stock: { type: 'boolean' },
              title: { type: 'string' },
            },
            required: ['price', 'currency', 'in_stock'],
          },
        },
      }),
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) return null;
    const json = (await res.json()) as { result?: SpotRefreshResult };
    if (!json.result || !(json.result.price > 0)) return null;
    return json.result;
  } catch {
    return null;
  }
}
