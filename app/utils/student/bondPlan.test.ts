import { describe, expect, it } from 'vitest';
import { bondStatTotal, expandBondSteps, planBondPath, planBondRanks, type BondSource } from './bondPlan';

// Per-rank gain in each bracket (2-5, 6-10, 11-15, 16-20, 21-30, 31-40, 41-50)
const values = [
  [10, 0],
  [10, 0],
  [20, 0],
  [20, 0],
  [30, 0],
  [30, 0],
  [40, 0],
];
const source = (from: number): BondSource => ({ types: ['MaxHP_Base', 'AttackPower_Base'], values, from, max: 100 });

describe('planBondRanks', () => {
  it('reaches the goal from the current ranks', () => {
    const sources = [source(1)];
    const ranks = planBondRanks(sources, 'MaxHP', 40);
    expect(ranks).toEqual([5]);
    expect(bondStatTotal(sources, 'MaxHP', ranks)).toBe(40);
  });

  it('raises the cheaper outfit first', () => {
    // The second outfit is already at rank 20, where each rank-up costs far more EXP than early ranks of the first one
    const ranks = planBondRanks([source(1), source(20)], 'MaxHP', 1000);
    expect(ranks[0]).toBeGreaterThan(1);
    expect(bondStatTotal([source(1), source(20)], 'MaxHP', ranks)).toBeGreaterThanOrEqual(1000);
  });

  it('stops when no rank-up adds the stat', () => {
    expect(planBondRanks([source(1)], 'AttackPower', 10)).toEqual([1]);
    expect(planBondRanks([source(50)], 'MaxHP', 1e9)).toEqual([50]);
  });
});

describe('planBondRanks with ranks that add nothing', () => {
  it('looks past ranks with no gain instead of maxing one outfit first', () => {
    // HP only from rank 11 on (like real data); both outfits start at rank 1
    const hpLate = (from: number): BondSource => ({ types: ['MaxHP_Base'], values: [[0], [0], [50], [50], [50], [50], [50]], from, max: 100 });
    const ranks = planBondRanks([hpLate(1), hpLate(1)], 'MaxHP', 500);
    // The first step jumps over the ranks that add nothing
    expect(ranks[0]).toBeGreaterThan(10);
    expect(bondStatTotal([hpLate(1), hpLate(1)], 'MaxHP', ranks)).toBeGreaterThanOrEqual(500);
    // Reaching the goal across both outfits when one alone stops at 50
    const big = planBondRanks([hpLate(1), hpLate(1)], 'MaxHP', 3000);
    expect(big.every((rank) => rank > 10)).toBe(true);
  });
});

describe('planBondPath', () => {
  it('never lowers a rank as the goal rises', () => {
    const sources = [source(1), source(15)];
    const steps = planBondPath(sources, 'MaxHP');
    for (let i = 1; i < steps.length; i++) steps[i].ranks.forEach((rank, s) => expect(rank).toBeGreaterThanOrEqual(steps[i - 1].ranks[s]));
    expect(steps[steps.length - 1].ranks).toEqual([50, 50]);
  });
});

describe('planBondRanks at the current total', () => {
  it('keeps the current ranks when the goal is already met', () => {
    expect(planBondRanks([source(1), source(3)], 'MaxHP', 20)).toEqual([1, 3]);
  });
});

describe('expandBondSteps', () => {
  it('splits jumps into single rank-ups with the same totals', () => {
    const hpLate: BondSource = { types: ['MaxHP_Base'], values: [[0], [0], [50], [50], [50], [50], [50]], from: 1, max: 100 };
    const steps = planBondPath([hpLate], 'MaxHP');
    const rows = expandBondSteps([hpLate], 'MaxHP', steps);
    expect(rows).toHaveLength(49);
    expect(rows.every((row) => row.to === row.from + 1)).toBe(true);
    expect(rows[rows.length - 1].total).toBe(steps[steps.length - 1].total);
    expect(rows[rows.length - 1].totalExp).toBe(steps[steps.length - 1].totalExp);
  });
});
