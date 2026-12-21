import { describe, expect, it } from 'vitest';
import { passesIconDiscardThreshold } from './recognitionPolicy';

describe('icon discard threshold', () => {
  it('keeps only finite raw icon scores above 0.7', () => {
    expect(passesIconDiscardThreshold(0.7)).toBe(false);
    expect(passesIconDiscardThreshold(0.700001)).toBe(true);
    expect(passesIconDiscardThreshold(0.5)).toBe(false);
    expect(passesIconDiscardThreshold(Number.NaN)).toBe(false);
    expect(passesIconDiscardThreshold(undefined)).toBe(false);
  });
});
