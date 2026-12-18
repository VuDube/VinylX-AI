import { describe, expect, it } from 'vitest';
import { meetsGradeFloor, normalizeGrade } from '../shared/grades';

describe('Goldmine grade normalization (§11.5)', () => {
  it('normalizes Sealed/Sigillato/New to M', () => {
    expect(normalizeGrade('Sealed').goldmine).toBe('M');
    expect(normalizeGrade('Sigillato').goldmine).toBe('M');
    expect(normalizeGrade('Unplayed').display).toBe('Mint (Sealed)');
  });

  it('downgrades opened or played Mint claims to NM with flag', () => {
    const res = normalizeGrade('Mint', 'Opened and played once to check audio');
    expect(res.goldmine).toBe('NM');
    expect(res.flags.length).toBeGreaterThan(0);
  });

  it('aligns EX / EX+ / VG++ to VG+ with note', () => {
    const res = normalizeGrade('EX+');
    expect(res.goldmine).toBe('VG+');
    expect(res.display).toBe('Excellent — light wear');
    expect(res.flags.some((f) => f.includes('VG+'))).toBe(true);
  });

  it('returns null and prompt text for unknown grade', () => {
    const res = normalizeGrade(null);
    expect(res.goldmine).toBeNull();
    expect(res.display).toBe('Ask seller about condition');
  });

  it('enforces grade floor filtering', () => {
    expect(meetsGradeFloor('NM', 'NM')).toBe(true);
    expect(meetsGradeFloor('VG+', 'NM')).toBe(false);
    expect(meetsGradeFloor(null, 'VG+')).toBe(false);
    expect(meetsGradeFloor(null, 'ANY')).toBe(true);
  });
});
