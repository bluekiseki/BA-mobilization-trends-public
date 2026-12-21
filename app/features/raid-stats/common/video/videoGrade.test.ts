import { describe, expect, it } from 'vitest';
import { getVideoStudentStar, parseGrade, UNKNOWN_STAR } from './videoGrade';

describe('video grade', () => {
  it('parses plain star and UE grades regardless of letter case', () => {
    expect(parseGrade('3★')).toEqual({ num: 3, isUE: false });
    expect(parseGrade('ue2')).toEqual({ num: 2, isUE: true });
    expect(parseGrade('UE2')).toEqual({ num: 2, isUE: true });
    expect(parseGrade('')).toEqual({ num: 0, isUE: false });
    expect(parseGrade(null)).toEqual({ num: 0, isUE: false });
  });

  it('maps grades onto the raid-report star scale', () => {
    expect(getVideoStudentStar('4★')).toBe(4);
    expect(getVideoStudentStar('5★')).toBe(5);
    expect(getVideoStudentStar('ue1')).toBe(7);
    expect(getVideoStudentStar('UE4')).toBe(10);
    expect(getVideoStudentStar('ue')).toBe(6);
  });

  it('treats missing or unreadable grades as unknown', () => {
    expect(getVideoStudentStar('')).toBe(UNKNOWN_STAR);
    expect(getVideoStudentStar(null)).toBe(UNKNOWN_STAR);
    expect(getVideoStudentStar('???')).toBe(UNKNOWN_STAR);
  });
});
