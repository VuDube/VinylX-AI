const NON_VINYL_RE = /\b(cd|cdr|cd-r|dvd|cassette|digital|mp3|flac|wav|merch|t-shirt|poster)\b/i;

export function normalizeGradeText(raw) {
  if (!raw || typeof raw !== 'string') return { grade: null, label: 'Ask seller about condition' };
  const s = raw.trim().toLowerCase();
  if (/\b(sealed|sigillato|unplayed|brand new)\b/.test(s) || s === 'm' || s === 'mint') {
    return { grade: 'M', label: 'Mint (Sealed)' };
  }
  if (/\b(near mint|like new|played once|m-|nm)\b/.test(s)) {
    return { grade: 'NM', label: 'Like New — Played Once' };
  }
  if (/\b(vg\+\+|ex\+|excellent|ex)\b/.test(s)) {
    return { grade: 'VG+', label: 'Excellent — light wear' };
  }
  if (/\b(very good plus|vg\+)\b/.test(s)) {
    return { grade: 'VG+', label: 'Very Good Plus' };
  }
  if (/\b(very good|vg)\b/.test(s)) {
    return { grade: 'VG', label: 'Very Good — light surface noise' };
  }
  return { grade: null, label: 'Ask seller about condition' };
}

export function normalizeShopifyProduct(product, store) {
  const title = String(product.title ?? '').trim();
  const body = String(product.body_html ?? '').replace(/<[^>]+>/g, ' ');
  const tags = Array.isArray(product.tags) ? product.tags.join(' ') : String(product.tags ?? '');
  const hay = `${title} ${tags} ${body}`;
  if (NON_VINYL_RE.test(title)) {
    return { excluded: true, reason: 'Hidden non-vinyl listing', rawTitle: title };
  }
  const variant = Array.isArray(product.variants) ? product.variants[0] : null;
  const price = Number(variant?.price ?? 0);
  if (!Number.isFinite(price) || price <= 0) {
    return { excluded: true, reason: 'Missing price', rawTitle: title };
  }
  const normalizedGrade = normalizeGradeText(`${tags} ${variant?.title ?? ''}`);
  return {
    excluded: false,
    id: `${store.id}:${product.id}`,
    storeId: store.id,
    storeName: store.name,
    country: store.country,
    title,
    artist: String(product.vendor ?? ''),
    price,
    currency: store.country === 'ZA' ? 'ZAR' : 'USD',
    inStock: variant?.available !== false,
    condition: normalizedGrade.grade,
    conditionLabel: normalizedGrade.label,
    url: `${store.base_url.replace(/\/$/, '')}/products/${product.handle}`,
    image: product.images?.[0]?.src ?? null,
    barcode: variant?.barcode ?? null,
    sku: variant?.sku ?? null,
  };
}

export function normalizeWooProduct(product, store) {
  const title = String(product.name ?? '').trim();
  if (NON_VINYL_RE.test(title)) {
    return { excluded: true, reason: 'Hidden non-vinyl listing', rawTitle: title };
  }
  const rawPrice = Number(product.prices?.price ?? 0);
  const minorUnit = Number(product.prices?.currency_minor_unit ?? 2);
  const price = rawPrice / Math.pow(10, minorUnit);
  if (!Number.isFinite(price) || price <= 0) {
    return { excluded: true, reason: 'Missing price', rawTitle: title };
  }
  return {
    excluded: false,
    id: `${store.id}:${product.id}`,
    storeId: store.id,
    storeName: store.name,
    country: store.country,
    title,
    artist: '',
    price,
    currency: product.prices?.currency_code ?? (store.country === 'ZA' ? 'ZAR' : 'USD'),
    inStock: product.is_in_stock !== false,
    condition: 'NM',
    conditionLabel: 'Like New — Played Once',
    url: product.permalink ?? store.base_url,
    image: product.images?.[0]?.src ?? null,
    barcode: null,
    sku: product.sku ?? null,
  };
}
