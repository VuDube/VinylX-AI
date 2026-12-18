import Fuse from 'fuse.js';
import type { FingerprintData } from './types';

export interface CandidateListing {
  title: string;
  artist?: string;
  format?: string;
  description?: string;
  barcode?: string | null;
  catalog_no?: string | null;
  label?: string | null;
  year?: number | null;
}

export interface MatchAssessment {
  score: number;
  accepted: boolean;
  excludedReason: string | null;
}

const NON_VINYL_PATTERN =
  /\b(cd player|cd|cdr|cd-r|compact disc|mp3|flac|wav|digital|download|cassette|tape|mc|dvd|blu-ray|sacd|slipmat|t-shirt|tshirt|poster|merch|turntable|stylus|cartridge|needle)\b/i;
const VINYL_PATTERN =
  /\b(vinyl|lp|2xlp|3xlp|12"|12 inch|7"|7 inch|10"|record|wax|gatefold|pressing)\b/i;

export function normalizeCatalog(v: string | null | undefined): string {
  return (v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function normalizeText(v: string | null | undefined): string {
  return (v ?? '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function fuzzyTitleArtistScore(target: string, candidate: string): number {
  const normTarget = normalizeText(target);
  const normCand = normalizeText(candidate);
  if (!normTarget || !normCand) return 0;
  if (normCand.includes(normTarget) || normTarget.includes(normCand)) return 0.95;

  const fuse = new Fuse([{ text: normCand }], {
    keys: ['text'],
    includeScore: true,
    threshold: 0.45,
    ignoreLocation: true,
  });
  const result = fuse.search(normTarget);
  if (result.length > 0 && result[0]?.score !== undefined) {
    return 1 - result[0].score;
  }
  return 0;
}

export function assessListingMatch(
  fp: FingerprintData,
  candidate: CandidateListing,
  options: { allowNonVinyl?: boolean } = {},
): MatchAssessment {
  const combinedFormat = `${candidate.format ?? ''} ${candidate.title} ${candidate.description ?? ''}`;
  const hasNonVinyl = NON_VINYL_PATTERN.test(`${candidate.format ?? ''} ${candidate.title}`);
  const hasVinyl = VINYL_PATTERN.test(combinedFormat);

  if (!options.allowNonVinyl && hasNonVinyl && !hasVinyl) {
    const isCd = /\b(cd|cdr|cd-r|compact disc)\b/i.test(
      `${candidate.format ?? ''} ${candidate.title}`,
    );
    return {
      score: 0,
      accepted: false,
      excludedReason: isCd
        ? 'Hidden CD listing (you searched for Vinyl)'
        : 'Hidden non-vinyl listing (you searched for Vinyl)',
    };
  }

  // 1. Exact barcode match -> 100
  if (
    fp.barcode_ean &&
    candidate.barcode &&
    fp.barcode_ean.replace(/\D/g, '') === candidate.barcode.replace(/\D/g, '')
  ) {
    return { score: 100, accepted: true, excludedReason: null };
  }

  const targetArtist = fp.artist && fp.artist !== 'Unknown Artist' ? fp.artist : '';
  const targetFull = `${targetArtist} ${fp.title}`.trim();
  const candFull = `${candidate.artist ?? ''} ${candidate.title}`.trim();
  const sim = fuzzyTitleArtistScore(targetFull, candFull);

  // 2. Exact catalog_no match -> 80 (+20 if artist/title fuzzy >= 0.8)
  const fpCat = normalizeCatalog(fp.catalog_no);
  const candCat = normalizeCatalog(candidate.catalog_no);
  const titleContainsCat = fpCat.length >= 4 && normalizeCatalog(candidate.title).includes(fpCat);
  if (fpCat && (candCat === fpCat || titleContainsCat)) {
    const score = sim >= 0.8 ? 100 : 80;
    return { score, accepted: score >= 70, excludedReason: null };
  }

  // 3. Fuzzy artist+title >= 0.85 -> 60 + vinyl(+10) + year(+5) + label(+5)
  let score = 0;
  if (sim >= 0.85) {
    score = 60;
  } else if (sim >= 0.72) {
    score = 52;
  }

  if (score > 0) {
    if (hasVinyl) score += 10;
    if (fp.press_year && candidate.year && Math.abs(fp.press_year - candidate.year) <= 1) {
      score += 5;
    }
    if (
      fp.label &&
      candidate.label &&
      normalizeText(candidate.label).includes(normalizeText(fp.label))
    ) {
      score += 5;
    }
  }

  return {
    score: Math.min(100, score),
    accepted: score >= 70,
    excludedReason: score >= 70 ? null : 'Pressing details did not reach match threshold',
  };
}
