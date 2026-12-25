import { expect, it } from 'vitest';
import { commonTierName } from './commonTierName';

it('keeps the words the top two tiers share', () => {
  expect(commonTierName(['볼프세크 철광석', '볼프세크 철조각', '저순도 볼프세크 강철', '고순도 볼프세크 강철'])).toBe('볼프세크 강철');
  expect(commonTierName(['에테르 가루', '에테르 조각', '에테르 결정', '에테르 정수'])).toBe('에테르');
  expect(commonTierName(['Wolfsegg Iron Ore', 'Wolfsegg Steel', 'Low-Purity Wolfsegg Steel', 'High-Purity Wolfsegg Steel'])).toBe('Wolfsegg Steel');
});

it('compares names without spaces by character and leaves their adjectives out', () => {
  expect(commonTierName(['ヴォルフスエックの鉄鉱石', 'ヴォルフスエック鋼鉄の欠片', '低純度のヴォルフスエック鋼鉄', '高純度のヴォルフスエック鋼鉄'])).toBe('ヴォルフスエック鋼鉄');
  expect(commonTierName(['ミステリーストーンの欠片', '壊れたミステリーストーン', '不完全なミステリーストーン', '完全なミステリーストーン'])).toBe('ミステリーストーン');
  expect(commonTierName(['エーテルの粉', 'エーテルの欠片', 'エーテルの結晶', 'エーテルのエッセンス'])).toBe('エーテル');
  expect(commonTierName(['圖騰柱碎片', '破損的圖騰柱', '修復的圖騰柱', '完整的圖騰柱'])).toBe('圖騰柱');
  expect(commonTierName(['乙太粉末', '乙太碎片', '乙太結晶', '乙太精髓'])).toBe('乙太');
});

it('falls back to the top name when less than two characters are shared', () => {
  expect(commonTierName(['푸른 돌', '붉은 돌', '검은 돌'])).toBe('검은 돌');
  expect(commonTierName(['가나', '다라'])).toBe('다라');
  expect(commonTierName(['가나'])).toBe('가나');
});
