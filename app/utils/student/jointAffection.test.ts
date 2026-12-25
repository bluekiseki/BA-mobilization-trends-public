import { describe, expect, it } from 'vitest';
import { allocateSharedGifts, rankAfterExp } from './jointAffection';

describe('rankAfterExp', () => {
  it('climbs ranks with the gained EXP and stops at the cap', () => {
    // Rank 1 -> 2 costs 15, 2 -> 3 costs 30
    expect(rankAfterExp(1, 0, 14, 10)).toBe(1);
    expect(rankAfterExp(1, 0, 45, 10)).toBe(3);
    expect(rankAfterExp(1, 0, 1e9, 10)).toBe(10);
  });
});

describe('allocateSharedGifts', () => {
  it('gives each gift to the student who values it', () => {
    const lists = [[{ id: '1', rarity: 2, affectionPoints: 60 }], [{ id: '1', rarity: 2, affectionPoints: 20 }]];
    const { filledByStudent } = allocateSharedGifts(lists, [120, 40], () => 4, 0);
    expect(filledByStudent).toEqual([120, 40]);
  });

  it("values a selection box at each student's best normal gift", () => {
    const lists = [[{ id: '1', rarity: 2, affectionPoints: 60 }], [{ id: '1', rarity: 2, affectionPoints: 20 }]];
    expect(allocateSharedGifts(lists, [120, 40], () => 0, 0).boxValueByStudent).toEqual([60, 20]);
  });

  it('applies the gift rule and crafts pairs of gifts no one is given', () => {
    const lists = [
      [
        { id: '1', rarity: 2, affectionPoints: 60 },
        { id: '2', rarity: 2, affectionPoints: 20 },
      ],
      [
        { id: '1', rarity: 2, affectionPoints: 40 },
        { id: '2', rarity: 2, affectionPoints: 20 },
      ],
    ];
    const owned = (id: string) => (id === '1' ? 0 : 4);
    const preferredOnly = { isGiven: (gift: { affectionPoints: number }) => gift.affectionPoints >= 40 };
    expect(allocateSharedGifts(lists, [200, 200], owned, 0, preferredOnly).filled).toBe(0);
    // Four excluded gifts craft into two, worth each student's best normal gift
    expect(allocateSharedGifts(lists, [200, 200], owned, 0, { ...preferredOnly, convert: true }).filled).toBe(120);
    expect(allocateSharedGifts(lists, [200, 200], owned, 0, { ...preferredOnly, convert: true, stoneLimit: 1 }).filled).toBe(60);
  });
});
