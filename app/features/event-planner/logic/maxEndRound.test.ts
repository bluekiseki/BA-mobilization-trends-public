import { describe, expect, it } from 'vitest';
import { maxEndRound, type RoundRewards } from './maxEndRound';

// Rounds 1-2 are one-time, round 3 repeats. Item 1 is what the planner is short of.
const rewards: Record<number, RoundRewards> = { 1: { Item_1: 100 }, 2: { Item_1: 50 }, 3: { Item_1: 10, Item_2: 5 } };
const rewardsAt = (round: number) => rewards[round];

// The balance the planner would show with rounds start..end planned, starting from `base`.
function remainingWith(base: number, start: number, end: number): Record<number, number> {
  let total = base;
  for (let round = start; round <= end; round++) total += rewardsAt(Math.min(round, 3)).Item_1;
  return { 1: total };
}

describe('maxEndRound', () => {
  it('plays every one-time round, then enough repeats to cover the shortfall', () => {
    // -175 + 150 from the one-time rounds leaves 25 short: three repeats of 10.
    expect(maxEndRound({ remaining: { 1: -175 }, start: 1, plannedEnd: 0, loopRound: 3, rewardsAt })).toBe(5);
  });

  it('does not depend on the end round already planned', () => {
    const results = [0, 2, 5, 9].map((plannedEnd) => maxEndRound({ remaining: remainingWith(-175, 1, plannedEnd), start: 1, plannedEnd, loopRound: 3, rewardsAt }));
    expect(new Set(results)).toEqual(new Set([5]));
  });

  it('returns an empty range when start is past the one-time rounds and nothing is short', () => {
    expect(maxEndRound({ remaining: { 1: 20 }, start: 10, plannedEnd: 9, loopRound: 3, rewardsAt })).toBe(9);
  });

  it('ignores items the repeat round does not pay and non-finite balances', () => {
    expect(maxEndRound({ remaining: { 1: -Infinity, 3: -100 }, start: 1, plannedEnd: 0, loopRound: 3, rewardsAt })).toBe(2);
  });

  it('counts a huge shortfall without stepping round by round', () => {
    expect(maxEndRound({ remaining: { 1: -1e12 }, start: 3, plannedEnd: 2, loopRound: 3, rewardsAt })).toBe(2 + 1e11);
  });

  it('takes a huge planned range back out without stepping round by round', () => {
    let calls = 0;
    const counted = (round: number): RoundRewards => {
      calls++;
      return rewardsAt(round);
    };
    // Rounds 1..1e9 planned and already counted in the balance; the answer must not depend on them.
    const planned = 1e9;
    const remaining = { 1: -175 + rewardsAt(1).Item_1 + rewardsAt(2).Item_1 + (planned - 2) * rewardsAt(3).Item_1 };
    expect(maxEndRound({ remaining, start: 1, plannedEnd: planned, loopRound: 3, rewardsAt: counted })).toBe(5);
    expect(calls).toBeLessThan(20);
  });

  it('treats rounding noise from fractional averages as no shortfall', () => {
    const fractional = (round: number): RoundRewards => (round < 3 ? {} : { Item_1: 0.1 });
    const remaining = { 1: 0.1 * 3 - 0.3 - 1e-12 };
    expect(maxEndRound({ remaining, start: 3, plannedEnd: 2, loopRound: 3, rewardsAt: fractional })).toBe(2);
  });
});
