import { describe, expect, it } from 'vitest';
import { needsIconReview, passesIconDiscardThreshold } from './recognitionPolicy';

describe('icon discard threshold', () => {
  it('keeps only finite raw icon scores above 0.7', () => {
    expect(passesIconDiscardThreshold(0.7)).toBe(false);
    expect(passesIconDiscardThreshold(0.700001)).toBe(true);
    expect(passesIconDiscardThreshold(0.5)).toBe(false);
    expect(passesIconDiscardThreshold(Number.NaN)).toBe(false);
    expect(passesIconDiscardThreshold(undefined)).toBe(false);
  });

  it('rescues scores of 0.5 to 0.7 only with a margin of at least 0.5', () => {
    expect(passesIconDiscardThreshold(0.629, 0.39)).toBe(false);
    expect(passesIconDiscardThreshold(0.629, 0.5)).toBe(true);
    expect(passesIconDiscardThreshold(0.5, 0.9)).toBe(true);
    expect(passesIconDiscardThreshold(0.499, 0.9)).toBe(false);
    expect(passesIconDiscardThreshold(0.6, undefined)).toBe(false);
    expect(passesIconDiscardThreshold(0.6, Number.NaN)).toBe(false);
  });

  it('keeps readings of 0.5 to 0.7 with a margin of 0.4 to 0.5 only as items to review', () => {
    expect(needsIconReview(0.6449, 0.4806)).toBe(true);
    expect(passesIconDiscardThreshold(0.6449, 0.4806)).toBe(true);
    expect(needsIconReview(0.629, 0.4)).toBe(true);
    expect(needsIconReview(0.629, 0.399)).toBe(false);
    expect(needsIconReview(0.629, 0.5)).toBe(false);
    expect(needsIconReview(0.499, 0.45)).toBe(false);
    expect(needsIconReview(0.85, 0.45)).toBe(false);
    expect(needsIconReview(0.6, undefined)).toBe(false);
  });
});
