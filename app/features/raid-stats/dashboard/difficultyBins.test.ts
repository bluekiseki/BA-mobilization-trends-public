import { describe, expect, it } from 'vitest';
import { buildDifficultyBins, type DifficultySeries } from './difficultyBins';
import { integerBinWidth, visibleBinIndices } from './histogramGrid';
import { timePrecision, xLabelLines, type XLabelKind } from './xLabel';

const series: DifficultySeries = {
  difficulty: 'Torment',
  zero: 10_000,
  perSecond: 2400,
  size: 160,
  scores: [10_000, 9920, 9840, 9840, 9760, 9680],
  ranks: [1, 2, 4, 3, 5, 6],
};

describe('difficulty histograms', () => {
  it('keeps boundary scores and tied ranks in one bucket across repeated width changes', () => {
    for (const scale of [1, 0.5, 1, 2, 1]) {
      const { points } = buildDifficultyBins([series], scale);
      expect(points.reduce((total, point) => total + point.count, 0)).toBe(series.scores.length);
      for (const score of series.scores) {
        const matches = points.filter((point) => point.minScore <= score && score <= point.maxScore);
        expect(matches).toHaveLength(1);
        expect(matches[0].count).toBe(series.scores.filter((value) => matches[0].minScore <= value && value <= matches[0].maxScore).length);
      }
    }
    const split = buildDifficultyBins([series], 0.5);
    expect(split.points.map((point) => point.count)).toEqual([1, 1, 2, 1, 1]);
    expect(split.points[2].observed).toMatchObject({ minRank: 3, maxRank: 4 });
    expect(split.canHalve).toBe(false);
  });

  it('clips regular bins at the timeout and includes the cutoff in the optional overflow bin', () => {
    const timed = { ...series, timeout: 0.1, showTimeout: true };
    for (const scale of [0.5, 1, 2]) {
      const { points } = buildDifficultyBins([timed], scale);
      expect(points.at(-1)).toMatchObject({ count: 2, maxScore: 9760, minScore: 9680 });
      expect(points.at(-2)?.minScore).toBe(9761);
      const hidden = buildDifficultyBins([{ ...timed, showTimeout: false }], scale);
      expect(hidden.points).toEqual(points.slice(0, -1));
    }
  });

  it('resolves odd frame widths from the base grid and respects subframe data', () => {
    const timed = { ...series, timeout: 1, size: 240 };
    expect(buildDifficultyBins([timed], 0.5).timeWidths.Torment).toBeCloseTo(200 / 30);
    expect(buildDifficultyBins([timed], 1).timeWidths.Torment).toBeCloseTo(10);
    expect(buildDifficultyBins([{ ...series, size: 80, scores: [9960, 9920] }], 1).canHalve).toBe(true);
  });

  it('adds time decimals only when neighboring labels are less than a second apart', () => {
    const time = new Set<XLabelKind>(['time']);
    expect(xLabelLines(time, '', '02:17.800', undefined, timePrecision(2.4))).toEqual(['02:17']);
    expect(xLabelLines(time, '', '02:16.533', undefined, timePrecision(11 / 30))).toEqual(['02:16.5']);
    expect(xLabelLines(time, '', '02:16.533', undefined, timePrecision(1 / 30))).toEqual(['02:16.53']);
  });

  it('limits dense charts and preserves short interior gaps on sparse charts', () => {
    expect(buildDifficultyBins([{ ...series, size: 2000, scores: [2_000_000, 10_000] }], 1).canHalve).toBe(false);
    expect(visibleBinIndices([10_000_000, 4, 1], 2)).toEqual([1, 2, 3, 4, 10_000_000]);
    expect(integerBinWidth(1, 0.5)).toBe(1);
  });
});
