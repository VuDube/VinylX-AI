import { isValidBarcode } from './ean';

export interface QrRouteResult {
  kind: 'barcode' | 'text' | 'external_url';
  value: string;
  label: string;
}

/**
 * Safe QR payload router (Sprint C):
 * Classifies scanned QR content without running GS1 EAN checksum math on URLs
 * or catalog numbers. Blocks unsafe schemes (javascript:, data:, file:, etc.).
 */
export function routeQrPayload(raw: string): QrRouteResult | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // 1. Numeric barcode embedded inside a QR code
  const digitsOnly = trimmed.replace(/[\s-]/g, '');
  if (/^\d{8}$|^\d{12,14}$/.test(digitsOnly) && isValidBarcode(digitsOnly)) {
    return { kind: 'barcode', value: digitsOnly, label: 'Barcode' };
  }

  // 2. HTTPS URL handling — extract known catalog IDs or catalog query safely
  if (/^https?:\/\//i.test(trimmed)) {
    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      return null;
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    const host = parsed.hostname.toLowerCase();
    if (host.includes('discogs.com')) {
      const releaseMatch = parsed.pathname.match(/\/release\/(\d+)/i);
      if (releaseMatch?.[1]) {
        return { kind: 'text', value: `discogs ${releaseMatch[1]}`, label: 'Catalog ID' };
      }
    }
    if (host.includes('musicbrainz.org')) {
      const mbMatch = parsed.pathname.match(/\/release\/([0-9a-f-]{36})/i);
      if (mbMatch?.[1]) {
        return { kind: 'text', value: mbMatch[1], label: 'Release ID' };
      }
    }
    if (parsed.protocol === 'https:') {
      // Fall back to descriptive slug tokens from safe HTTPS store URLs
      const slug = parsed.pathname
        .split('/')
        .filter((s) => s.length >= 3 && !/^(products?|release|item|vinyl|lp|dp)$/i.test(s))
        .pop();
      if (slug) {
        const cleaned = decodeURIComponent(slug).replace(/[-_]+/g, ' ').trim();
        if (cleaned.length >= 3 && cleaned.length <= 120) {
          return { kind: 'text', value: cleaned, label: 'Link' };
        }
      }
      return { kind: 'external_url', value: parsed.toString(), label: 'URL' };
    }
    return null;
  }

  // 3. Reject non-http URI schemes (javascript:, data:, mailto:, etc.)
  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed) && !/^[A-Z]{2,8}[-]?\d/i.test(trimmed)) {
    return null;
  }

  // 4. Plain text / catalog number payload
  return { kind: 'text', value: trimmed.slice(0, 140), label: 'Text' };
}
