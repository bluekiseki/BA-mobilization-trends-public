import { describe, expect, it } from 'vitest';
import { isReliableReviewDetection, resolveProvisionalQuantity, resolveRepeatedQuantity } from './reviewRules';

describe('isReliableReviewDetection', () => {
  it('keeps uncertain high quantities out of automatic inventory totals', () => {
    expect(isReliableReviewDetection({ iconKey: 'Item_1', quantity: 999, uncertain: true })).toBe(false);
  });

  it('requires both a matched item and a quantity', () => {
    expect(isReliableReviewDetection({ iconKey: null, quantity: 5, uncertain: false })).toBe(false);
    expect(isReliableReviewDetection({ iconKey: 'Item_1', quantity: null, uncertain: false })).toBe(false);
    expect(isReliableReviewDetection({ iconKey: 'Item_1', quantity: 5, uncertain: false })).toBe(true);
  });
});

describe('resolveRepeatedQuantity', () => {
  it('uses the highest-frequency captured quantity', () => {
    expect(resolveRepeatedQuantity([12, 12, 12, 10, 10])).toBe(12);
  });

  it('uses the median of tied mode candidates', () => {
    expect(resolveRepeatedQuantity([10, 10, 12, 12, 14, 14, 16])).toBe(12);
  });

  it('uses the larger middle candidate when tied modes are even', () => {
    expect(resolveRepeatedQuantity([10, 10, 12, 12])).toBe(12);
    expect(resolveRepeatedQuantity([10, 10, 12, 12, 14, 14, 16, 16])).toBe(14);
  });
});

describe('resolveProvisionalQuantity', () => {
  it('selects the strongest positive OCR reading', () => {
    expect(
      resolveProvisionalQuantity([
        { quantity: 0, confidence: 0.99 },
        { quantity: 42, confidence: 0.8 },
        { quantity: 40, confidence: 0.7 },
      ]),
    ).toBe(42);
  });

  it('returns no provisional value when OCR produced no positive quantity', () => {
    expect(resolveProvisionalQuantity([{ quantity: 0, confidence: 1 }])).toBeNull();
  });
});
