import { describe, expect, it } from 'vitest';
import { parseTier, resolveTier } from './tier';
import { NO_BADGE_BLUE_FRACTION, TIER_CNN_MIN_CONFIDENCE } from './tierBadge';

const options = { noBadgeBlue: NO_BADGE_BLUE_FRACTION, minConfidence: TIER_CNN_MIN_CONFIDENCE };

describe('equipment tier parsing', () => {
  it('accepts only T-prefixed values like the Python parser', () => {
    expect(parseTier('T1', 10)).toBe(1);
    expect(parseTier(' T10 ', 10)).toBe(10);
    expect(parseTier('TD', 10)).toBe(1);
    expect(parseTier('1', 10)).toBeNull();
    expect(parseTier('L', 10)).toBeNull();
    expect(parseTier('', 10)).toBeNull();
  });

  it('enforces the gear tier limit', () => {
    expect(parseTier('T2', 2)).toBe(2);
    expect(parseTier('T3', 2)).toBeNull();
  });
});

describe('tier fallback', () => {
  const cnn = (tier: number, confidence: number, blue = 0.2) => ({ tier, confidence, blue });
  it('keeps the OCR tier even when the CNN disagrees', () => {
    expect(resolveTier('T4', 10, cnn(7, 0.99), options)).toEqual({ tier: 4, source: 'ocr' });
  });
  it('uses the CNN only when OCR read no tier and the badge is visible and confident', () => {
    expect(resolveTier('7', 10, cnn(7, 0.88), options)).toEqual({ tier: 7, source: 'cnn' });
    expect(resolveTier('', 10, cnn(3, 0.7), options)).toEqual({ tier: 3, source: 'cnn' });
    expect(resolveTier('(T', 10, cnn(3, 0.69), options)).toEqual({ tier: null, source: null });
  });
  it('leaves an unequipped slot null instead of letting the CNN answer T1', () => {
    expect(resolveTier('0', 10, cnn(1, 0.99, 0.01), options)).toEqual({ tier: null, source: null });
  });
  it('does not turn an unsupported tier like T11 into T1..T10', () => {
    expect(resolveTier('T11', 10, cnn(1, 0.95), options)).toEqual({ tier: null, source: null });
  });
  it('stays null without a CNN result', () => {
    expect(resolveTier('', 10, null, options)).toEqual({ tier: null, source: null });
  });
});
