const NON_VINYL_RE =
  /\b(cd player|cd|cdr|cd-r|dvd|cassette|digital|mp3|flac|wav|merch|t-shirt|tshirt|poster|slipmat|turntable|stylus|cartridge|needle)\b/i;

const COUNTRY_CURRENCY = {
  ZA: 'ZAR',
  GB: 'GBP',
  UK: 'GBP',
  US: 'USD',
  AU: 'AUD',
  JP: 'JPY',
  DE: 'EUR',
  FR: 'EUR',
  NL: 'EUR',
  IT: 'EUR',
  ES: 'EUR',
  BE: 'EUR',
  AT: 'EUR',
  IE: 'EUR',
  PT: 'EUR',
  FI: 'EUR',
  EU: 'EUR',
};

export function currencyForStore(store) {
  if (store?.default_currency) return String(store.default_currency).toUpperCase();
  const country = String(store?.country ?? 'US').toUpperCase();
  return COUNTRY_CURRENCY[country] ?? 'USD';
}

function decodeHtmlEntities(input) {
  return String(input ?? '')
    .replace(/&#8211;|&ndash;/g, '–')
    .replace(/&#8212;|&mdash;/g, '—')
    .replace(/&#8216;|&lsquo;/g, '‘')
    .replace(/&#8217;|&rsquo;/g, '’')
    .replace(/&#8220;|&ldquo;/g, '“')
    .replace(/&#8221;|&rdquo;/g, '”')
    .replace(/&#038;|&amp;/g, '&')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&quot;/g, '"');
}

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
  const tags = Array.isArray(product.tags) ? product.tags.join(' ') : String(product.tags ?? '');
  if (NON_VINYL_RE.test(title)) {
    return { excluded: true, reason: 'Hidden non-vinyl listing', rawTitle: title };
  }
  const variant = Array.isArray(product.variants) ? product.variants[0] : null;
  const price = Number(variant?.price ?? 0);
  if (!Number.isFinite(price) || price <= 0) {
    return { excluded: true, reason: 'Missing price', rawTitle: title };
  }
  const rawCond = `${tags} ${variant?.title ?? ''}`.trim();
  const normalizedGrade = normalizeGradeText(rawCond);
  return {
    excluded: false,
    id: `${store.id}:${product.id}`,
    storeId: store.id,
    storeName: store.name,
    country: store.country,
    title,
    artist: String(product.vendor ?? ''),
    price,
    currency: currencyForStore(store),
    inStock: variant?.available !== false,
    condition: normalizedGrade.grade,
    conditionRaw: normalizedGrade.grade ? rawCond : null,
    conditionLabel: normalizedGrade.label,
    url: `${store.base_url.replace(/\/$/, '')}/products/${product.handle}`,
    image: product.images?.[0]?.src ?? null,
    barcode: variant?.barcode ?? null,
    sku: variant?.sku ?? null,
    shipping_zar: store.shipping_flat_zar ?? null,
    shipping_orig: store.default_shipping_orig ?? null,
  };
}

export function normalizeWooProduct(product, store) {
  const title = decodeHtmlEntities(String(product.name ?? '').trim());
  if (NON_VINYL_RE.test(title)) {
    return { excluded: true, reason: 'Hidden non-vinyl listing', rawTitle: title };
  }
  const rawPrice = Number(product.prices?.price ?? 0);
  const minorUnit = Number(product.prices?.currency_minor_unit ?? 2);
  const price = rawPrice / Math.pow(10, minorUnit);
  if (!Number.isFinite(price) || price <= 0) {
    return { excluded: true, reason: 'Missing price', rawTitle: title };
  }
  const normalizedGrade = normalizeGradeText(title);
  return {
    excluded: false,
    id: `${store.id}:${product.id}`,
    storeId: store.id,
    storeName: store.name,
    country: store.country,
    title,
    artist: '',
    price,
    currency: product.prices?.currency_code ?? currencyForStore(store),
    inStock: product.is_in_stock !== false,
    condition: normalizedGrade.grade,
    conditionRaw: normalizedGrade.grade ? title : null,
    conditionLabel: normalizedGrade.label,
    url: product.permalink ?? store.base_url,
    image: product.images?.[0]?.src ?? null,
    barcode: null,
    sku: product.sku ?? null,
    shipping_zar: store.shipping_flat_zar ?? null,
    shipping_orig: store.default_shipping_orig ?? null,
  };
}

export function toShardRecord(item) {
  return {
    artist: item.artist || undefined,
    title: item.title,
    catno: item.sku ?? null,
    barcode: item.barcode ?? null,
    format: 'Vinyl',
    store: item.storeName,
    store_id: item.storeId,
    store_country: item.country,
    url: item.url,
    price: item.price,
    currency: item.currency,
    in_stock: item.inStock,
    image: item.image ?? null,
    condition_raw: item.conditionRaw ?? null,
    condition_goldmine: item.condition ?? null,
    shipping_zar: item.shipping_zar ?? null,
    shipping_orig: item.shipping_orig ?? null,
  };
}
