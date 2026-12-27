import { describe, expect, it } from 'vitest';
import { affectionDeficit } from './affectionPool';

const plan = (from: number, exp: number, to: number) => ({ current: { affection: from, affectionExp: exp }, target: { affection: to } });

describe('affectionDeficit', () => {
  it('sums the EXP from the current rank up to the target rank, minus the EXP already in it', () => {
    expect(affectionDeficit(plan(1, 0, 2))).toBe(15);
    expect(affectionDeficit(plan(1, 5, 3))).toBe(15 + 30 - 5);
    expect(affectionDeficit(plan(99, 0, 100))).toBe(7215);
  });

  it('is 0 once the target is reached', () => {
    expect(affectionDeficit(plan(50, 100, 50))).toBe(0);
    expect(affectionDeficit(plan(60, 0, 40))).toBe(0);
  });
});
