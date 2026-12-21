import { describe, expect, it } from 'vitest';
import match, { fromLatinLayout } from './ko';

describe('Korean keyboard search', () => {
  it('converts Latin keys typed on the wrong layout, including shifted and compound characters', () => {
    expect(fromLatinLayout('dkfn')).toBe('ㅇㅏㄹㅜ');
    expect(match('아루', fromLatinLayout('dkfn') ?? '')).toBe(true);
    expect(match('꽤', fromLatinLayout('Rho') ?? '')).toBe(true);
    expect(fromLatinLayout('d')).toBeNull();
    expect(fromLatinLayout('아루')).toBeNull();
  });

  it('reads a Latin query as wrong-layout input for Hangul targets only', () => {
    expect(match('아루', 'dkfn')).toBe(true);
    expect(match('기', 'rl')).toBe(false);
    expect(match('아루', 'dkf')).toBe(true);
    expect(match('Aru', 'dkfn')).toBe(false);
    expect(match('아루', 'd')).toBe(false);
  });

  it('retains direct text, initial consonant and incremental Hangul matches', () => {
    expect(match('Aru', 'a')).toBe(true);
    expect(match('라면', 'ㄹㅁ')).toBe(true);
    expect(match('라면', '람')).toBe(true);
  });
});
