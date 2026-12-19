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

/**
 * Deterministic pre-router (Phase 3 quota optimization):
 * Skips Workers AI / external LLM calls when the input already parses cleanly
 * into a high-confidence structured fingerprint (valid barcode, explicit catalog
 * number + title, or clean "Artist - Title" format without ambiguous descriptors).
 */
export function resolveDeterministicFingerprint(text: string): FingerprintSchemaType | null {
  const cleaned = text.trim();
  if (!cleaned || cleaned.length < 3) return null;

  // Reject vague or non-vinyl queries so they go through proper resolution/flagging
  if (
    /\b(cd|compact disc|mp3|flac|cassette|digital|recommend|similar|like|best|top)\b/i.test(
      cleaned,
    )
  ) {
    return null;
  }

  const parsed = deterministicHeuristicParse(cleaned);
  const hasBarcode = Boolean(parsed.barcode_ean);
  const hasCatno = Boolean(parsed.catalog_no);
  const hasArtistAndTitle =
    parsed.artist !== 'Unknown Artist' &&
    parsed.artist.length >= 2 &&
    parsed.title.length >= 2 &&
    parsed.confidence >= 0.6;

  // Route deterministically on EAN/UPC barcode, unambiguous catalog number + title,
  // or clean "Artist - Title" format (0 AI neurons spent).
  if (hasBarcode) {
    return { ...parsed, confidence: Math.max(parsed.confidence, 0.85) };
  }
  if (hasCatno && parsed.title.length >= 2 && parsed.confidence >= 0.78) {
    return parsed;
  }
  if (hasArtistAndTitle && cleaned.length <= 120) {
    return { ...parsed, confidence: Math.max(parsed.confidence, 0.72) };
  }

  return null;
}

