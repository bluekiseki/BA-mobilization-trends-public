import { describe, expect, it } from 'vitest';
import type { IconEntry } from '~/features/scanner/core/types';
import { groupCategory } from './useItemReview';

const icon = (inventoryKey: string, itemCategory?: number, isGift = false): IconEntry => ({
  inventoryKey,
  name: inventoryKey,
  numericId: inventoryKey.split('_')[1] ?? '0',
  dataUrl: '',
  isGift,
  itemCategory,
  localizeEtc: { NameEn: inventoryKey, NameKr: inventoryKey, NameJp: inventoryKey },
});

describe('groupCategory', () => {
  it('uses shared inventory categories and item metadata for gifts and eleph', () => {
    expect(groupCategory(icon('Currency_1'))).toBe('credits');
    expect(groupCategory(icon('Item_120', 3))).toBe('opart');
    expect(groupCategory(icon('Item_12345', 2))).toBe('eleph');
    expect(groupCategory(icon('Item_777', 6, true))).toBe('gifts');
    expect(groupCategory(icon('Equipment_1', 1))).toBe('equipEnh');
  });
});
