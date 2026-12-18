import { consumeSubrequest, type RequestBudget } from './quota';

const memoryFallbackCache = new Map<
  string,
  { body: string; contentType: string; expiresAt: number }
>();

function getWorkerCache(): Cache | null {
  try {
    const globalCaches = globalThis.caches as unknown as { default?: Cache } | undefined;
    return globalCaches?.default ?? null;
  } catch {
    return null;
  }
}

export async function cacheGetJson<T>(key: string, budget?: RequestBudget): Promise<T | null> {
  if (budget && !consumeSubrequest(budget)) return null;
  const cacheUrl = `https://cache.vinylx.internal/${encodeURIComponent(key)}`;
  const workerCache = getWorkerCache();
  if (workerCache) {
    const hit = await workerCache.match(new Request(cacheUrl));
    if (hit) {
      return (await hit.json()) as T;
    }
    return null;
  }

  const mem = memoryFallbackCache.get(cacheUrl);
  if (mem && mem.expiresAt > Date.now()) {
    return JSON.parse(mem.body) as T;
  }
  if (mem) memoryFallbackCache.delete(cacheUrl);
  return null;
}

export async function cachePutJson(
  key: string,
  data: unknown,
  ttlSeconds: number,
  budget?: RequestBudget,
): Promise<void> {
  if (budget && !consumeSubrequest(budget)) return;
  const cacheUrl = `https://cache.vinylx.internal/${encodeURIComponent(key)}`;
  const body = JSON.stringify(data);
  const workerCache = getWorkerCache();
  if (workerCache) {
    const res = new Response(body, {
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': `public, max-age=${ttlSeconds}`,
      },
    });
    await workerCache.put(new Request(cacheUrl), res);
    return;
  }

  memoryFallbackCache.set(cacheUrl, {
    body,
    contentType: 'application/json',
    expiresAt: Date.now() + ttlSeconds * 1000,
  });
}
