import { describe, expect, it } from 'vitest';
import { interpolateAtRank, type RankRow } from './interpolateAtRank';

const rows: RankRow[] = [
  { rank: 1, Lunatic: 100, originalScores: { Lunatic: 1000 } },
  { rank: 1000, Lunatic: null, originalScores: {} },
  { rank: 2000, Lunatic: 50, originalScores: { Lunatic: 500 } },
  { rank: 3000, Lunatic: 20, originalScores: { Lunatic: 200 } },
];

describe('interpolateAtRank', () => {
  it('interpolates between non-null neighbours, skipping null rows', () => {
    const [p] = interpolateAtRank(rows, 1000.5, ['Lunatic']);
    expect(p?.yValue).toBeCloseTo(100 - (999.5 / 1999) * 50);
    expect(p?.score).toBeCloseTo(1000 - (999.5 / 1999) * 500);
  });

  it('returns the exact value on a data point', () => {
    const [p] = interpolateAtRank(rows, 2000, ['Lunatic']);
    expect(p?.score).toBe(500);
  });

  it('omits difficulties outside their covered range', () => {
    expect(interpolateAtRank(rows, 0, ['Lunatic'])).toEqual([]);
    expect(interpolateAtRank(rows, 3500, ['Lunatic'])).toEqual([]);
  });

  it('omits unknown difficulties', () => {
    expect(interpolateAtRank(rows, 1500, ['Torment'])).toEqual([]);
  });
});
