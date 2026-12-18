import { Fingerprint, type FingerprintSchemaType } from '../../shared/schemas';

export const FINGERPRINT_JSON_SCHEMA = {
  type: 'object',
  properties: {
    artist: { type: 'string' },
    title: { type: 'string' },
    format: { type: 'string', enum: ['Vinyl'] },
    press_year: { type: ['integer', 'null'] },
    label: { type: ['string', 'null'] },
    catalog_no: { type: ['string', 'null'] },
    barcode_ean: { type: ['string', 'null'] },
    discogs_release_id: { type: ['integer', 'null'] },
    confidence: { type: 'number' },
  },
  required: [
    'artist',
    'title',
    'format',
    'press_year',
    'label',
    'catalog_no',
    'barcode_ean',
    'discogs_release_id',
    'confidence',
  ],
};

export const AUDITOR_JSON_SCHEMA = {
  type: 'object',
  properties: {
    verdict: { type: 'string', enum: ['accept', 'reject', 'flag'] },
    reason_code: {
      type: 'string',
      enum: [
        'cd_mismatch',
        'digital_download',
        'barcode_mismatch',
        'catno_mismatch',
        'spam_domain',
        'grade_conflict',
        'ok',
      ],
    },
    note: { type: 'string' },
  },
  required: ['verdict', 'reason_code', 'note'],
};

export function extractJsonObject(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced?.[1]?.trim() ?? trimmed;
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
  }
  return JSON.parse(candidate);
}

export function tryParseFingerprint(raw: string | null): FingerprintSchemaType | null {
  if (!raw) return null;
  try {
    const checked = Fingerprint.safeParse(extractJsonObject(raw));
    return checked.success ? checked.data : null;
  } catch {
    return null;
  }
}

export function deterministicHeuristicParse(text: string): FingerprintSchemaType {
  const cleaned = text.trim();
  const barcodeMatch = cleaned.match(/\b(\d{13}|\d{12}|\d{8})\b/);
  const catMatch = cleaned.match(/\b([A-Z]{2,8}[-]?(?:LP|EP|CD)?\d{2,5}[A-Z]?)\b/);
  const yearMatch = cleaned.match(/\b(19[5-9]\d|20[0-2]\d)\b/);
  const isCdQuery =
    /\b(cd|compact disc|mp3|flac)\b/i.test(cleaned) && !/\b(vinyl|lp|12"|7")\b/i.test(cleaned);
  const labelMatch = cleaned.match(
    /\bon\s+([A-Z][A-Za-z0-9\s&']+?)(?:\s+(?:records|recordings|music))?(?:\s|$)/i,
  );

  let artist = 'Unknown Artist';
  let title = cleaned;
  let confidence = isCdQuery ? 0.25 : catMatch ? 0.78 : 0.6;
  const dashSplit = cleaned.split(/\s+[-–—]\s+/);
  if (dashSplit.length >= 2 && dashSplit[0] && dashSplit[1]) {
    artist = dashSplit[0].trim();
    title = dashSplit.slice(1).join(' - ').trim();
  } else {
    const hasDescriptorOnly =
      /\b(japanese pressing|uk pressing|us pressing|original pressing|first pressing|reissue|promo)\b/i.test(
        cleaned,
      );
    const words = cleaned
      .replace(/\b(2xlp|3xlp|lp|vinyl|180g|180\s*g)\b/gi, '')
      .replace(/\bon\s+[A-Za-z0-9\s&']+$/i, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (words) title = words;
    if (hasDescriptorOnly && !catMatch && !barcodeMatch) {
      // Lower confidence when the query is a descriptive phrase without an unambiguous album title
      confidence = Math.min(confidence, 0.45);
    }
  }

  return {
    artist,
    title: title || 'Vinyl Release',
    format: 'Vinyl',
    press_year: yearMatch ? Number(yearMatch[1]) : null,
    label: labelMatch?.[1]?.trim() ?? null,
    catalog_no: catMatch?.[1] ?? null,
    barcode_ean: barcodeMatch?.[1] ?? null,
    discogs_release_id: null,
    confidence,
  };
}
