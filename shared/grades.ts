import type { GoldmineGrade } from './types';

export interface GradeNormalization {
  goldmine: GoldmineGrade | null;
  display: string;
  flags: string[];
  rank: number;
}

const GRADE_RANK: Record<GoldmineGrade, number> = {
  M: 8,
  NM: 7,
  'VG+': 6,
  VG: 5,
  'G+': 4,
  G: 3,
  F: 2,
  P: 1,
};

export function normalizeGrade(
  raw: string | null | undefined,
  description = '',
): GradeNormalization {
  const combined = `${raw ?? ''} ${description}`.trim();
  const lower = combined.toLowerCase();
  const rawLower = (raw ?? '').trim().toLowerCase();
  const flags: string[] = [];

  if (!rawLower) {
    return {
      goldmine: null,
      display: 'Ask seller about condition',
      flags,
      rank: 0,
    };
  }

  const claimsOpenedOrPlayed = /\b(opened|unsealed|played once|spun once|opened to check)\b/i.test(
    combined,
  );

  // Check Mint / Sealed
  if (
    /^(m|mint|sealed|sigillato|new|unplayed|brand new|still sealed)$/i.test(rawLower) ||
    (/\b(mint|sealed|sigillato|unplayed)\b/i.test(rawLower) && !/near\s*mint|m-|nm/i.test(rawLower))
  ) {
    if (claimsOpenedOrPlayed) {
      flags.push('Opened or played item claimed Mint — downgraded to NM');
      return {
        goldmine: 'NM',
        display: 'Like New — Played Once',
        flags,
        rank: GRADE_RANK.NM,
      };
    }
    return {
      goldmine: 'M',
      display: 'Mint (Sealed)',
      flags,
      rank: GRADE_RANK.M,
    };
  }

  // Check Near Mint / M- / Played Once
  if (
    /^(nm|nm-|m-|near\s*mint|like\s*new)$/i.test(rawLower) ||
    /\b(near\s*mint|like\s*new|played\s*once|m-)\b/i.test(rawLower)
  ) {
    return {
      goldmine: 'NM',
      display: 'Like New — Played Once',
      flags,
      rank: GRADE_RANK.NM,
    };
  }

  // Check EX / EX+ / VG++ / Excellent -> aligns to VG+
  if (
    /^(ex|ex\+|ex-|vg\+\+|excellent)$/i.test(rawLower) ||
    /\b(excellent|vg\+\+|ex\+)\b/i.test(rawLower)
  ) {
    flags.push('Seller EX grade aligned to Goldmine VG+');
    return {
      goldmine: 'VG+',
      display: 'Excellent — light wear',
      flags,
      rank: GRADE_RANK['VG+'],
    };
  }

  // Check VG+
  if (
    /^(vg\+|very\s*good\s*plus|very\s*good\+)$/i.test(rawLower) ||
    /\bvery\s*good\s*plus\b/i.test(rawLower)
  ) {
    return {
      goldmine: 'VG+',
      display: 'Very Good Plus',
      flags,
      rank: GRADE_RANK['VG+'],
    };
  }

  // Check VG
  if (/^(vg|very\s*good)$/i.test(rawLower) || /\bvery\s*good\b/i.test(rawLower)) {
    return {
      goldmine: 'VG',
      display: 'Very Good — light surface noise',
      flags,
      rank: GRADE_RANK.VG,
    };
  }

  // Check G+
  if (/^(g\+|good\s*plus|good\+)$/i.test(rawLower)) {
    flags.push('Below VG — expect noticeable surface noise');
    return {
      goldmine: 'G+',
      display: 'Good Plus — audible wear',
      flags,
      rank: GRADE_RANK['G+'],
    };
  }

  // Check G
  if (/^(g|good)$/i.test(rawLower)) {
    flags.push('Below VG — heavy surface wear');
    return {
      goldmine: 'G',
      display: 'Good — significant wear',
      flags,
      rank: GRADE_RANK.G,
    };
  }

  // Check F
  if (/^(f|fair)$/i.test(rawLower)) {
    flags.push('Below VG — filler copy / possible skips');
    return {
      goldmine: 'F',
      display: 'Fair — heavy wear or defects',
      flags,
      rank: GRADE_RANK.F,
    };
  }

  // Check P
  if (/^(p|poor)$/i.test(rawLower)) {
    flags.push('Below VG — unplayable or damaged');
    return {
      goldmine: 'P',
      display: 'Poor — damaged or warped',
      flags,
      rank: GRADE_RANK.P,
    };
  }

  if (lower.includes('used')) {
    return {
      goldmine: null,
      display: 'Ask seller about condition',
      flags,
      rank: 0,
    };
  }

  return {
    goldmine: null,
    display: 'Ask seller about condition',
    flags,
    rank: 0,
  };
}

export function meetsGradeFloor(
  grade: GoldmineGrade | null,
  floor: 'ANY' | 'M' | 'NM' | 'VG+' | 'VG',
): boolean {
  if (floor === 'ANY') return true;
  if (!grade) return false;
  return GRADE_RANK[grade] >= GRADE_RANK[floor];
}

export const GRADE_GUIDE_ENTRIES: ReadonlyArray<{
  code: GoldmineGrade;
  title: string;
  summary: string;
}> = [
  {
    code: 'M',
    title: 'Mint (Sealed)',
    summary:
      'Brand new and never played. If a record has been opened and played even once, it belongs in Near Mint (NM).',
  },
  {
    code: 'NM',
    title: 'Like New — Played Once',
    summary:
      'Looks and plays like new with no visible scuffs, marks, or surface noise. Sleeve is crisp with no seam splits.',
  },
  {
    code: 'VG+',
    title: 'Very Good Plus / Excellent',
    summary:
      'Light signs of careful play. Minor hairlines may be visible under bright light without affecting playback.',
  },
  {
    code: 'VG',
    title: 'Very Good',
    summary:
      'Noticeable wear and light surface noise in quiet passages, yet still plays through without skipping.',
  },
  {
    code: 'G+',
    title: 'Good Plus / Good',
    summary:
      'Significant groove wear and consistent background crackle. Collect only if rare or budget filler.',
  },
];
