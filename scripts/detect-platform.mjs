const UA = 'VinylX-AI/1.0 (+https://github.com/vinylx-ai)';

export async function probeRobotsTxt(baseUrl) {
  try {
    const url = new URL('/robots.txt', baseUrl).toString();
    const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(5000) });
    if (!res.ok) return { allowed: true, checkedAt: new Date().toISOString() };
    const text = await res.text();
    const disallowAll = /User-agent:\s*\*[\s\S]*?Disallow:\s*\/\s*$/im.test(text);
    return { allowed: !disallowAll, checkedAt: new Date().toISOString() };
  } catch {
    return { allowed: true, checkedAt: new Date().toISOString() };
  }
}

export async function detectStorePlatform(store) {
  const robots = await probeRobotsTxt(store.base_url);
  if (!robots.allowed) {
    return { platform: 'linkout', status: 'blocked', robots_checked_at: robots.checkedAt };
  }

  try {
    const shopifyUrl = new URL('/products.json?limit=1', store.base_url).toString();
    const res = await fetch(shopifyUrl, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(6000) });
    if (res.ok) {
      const json = await res.json();
      if (Array.isArray(json?.products)) {
        return { platform: 'shopify', status: 'ok', robots_checked_at: robots.checkedAt };
      }
    }
    if (res.status === 403 || res.status === 429) {
      return { platform: 'linkout', status: 'blocked', robots_checked_at: robots.checkedAt };
    }
  } catch {
    // Fall through to Woo check
  }

  try {
    const wooUrl = new URL('/wp-json/wc/store/v1/products?per_page=1', store.base_url).toString();
    const res = await fetch(wooUrl, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(6000) });
    if (res.ok) {
      const json = await res.json();
      if (Array.isArray(json)) {
        return { platform: 'woo', status: 'ok', robots_checked_at: robots.checkedAt };
      }
    }
    if (res.status === 403 || res.status === 429) {
      return { platform: 'linkout', status: 'blocked', robots_checked_at: robots.checkedAt };
    }
  } catch {
    // Fall through to linkout
  }

  return { platform: 'linkout', status: 'blocked', robots_checked_at: robots.checkedAt };
}
