import type { DifficultyName } from '~/utils/difficultyPolicy';
import type { DistributionBucket } from './DistributionTooltip';
import { formatHistogramTime, MAX_HISTOGRAM_BINS, scoreGrid } from './histogramGrid';

export interface DifficultySeries {
  difficulty: DifficultyName;
  scores: number[];
  ranks: number[];
  zero: number | undefined;
  perSecond: number;
  size: number;
  timeout?: number;
  showTimeout?: boolean;
}

export interface DifficultyBin extends DistributionBucket {
  key: string;
  axisScore: number;
  axisTime: string;
  /** Width of a regular bin in seconds of clear time. */
  seconds: number;
}

interface Observations {
  count: number;
  minScore: number;
  maxScore: number;
  minRank: number;
  maxRank: number;
}

export function buildDifficultyBins(series: DifficultySeries[], scale: number) {
  const points: DifficultyBin[] = [];
  const timeWidths: Partial<Record<DifficultyName, number>> = {};
  let canHalve = false;
  let canDouble = false;
  let halfCount = 0;

  for (const { difficulty, scores, ranks, zero, perSecond, size, timeout, showTimeout } of series) {
    const byTime = timeout !== undefined;
    const cutoff = byTime ? Math.ceil(timeout * perSecond - 1e-7) : Infinity;
    const base = scoreGrid(size, zero, perSecond, scores, timeout);
    // Resolve every step from the original grid so rounding an odd frame count is reversible.
    // Keep its origin even if the new width crosses the frame-alignment threshold.
    const gridAt = (factor: number) => {
      if (factor === 1) return base;
      const requested = Math.max(1, (base.numerator * factor) / base.denominator);
      return scoreGrid(requested, zero, perSecond, scores, timeout);
    };
    const { numerator, denominator } = gridAt(scale);
    const half = gridAt(scale / 2);
    const width = numerator / denominator;
    if (byTime) timeWidths[difficulty] = (100 * width) / perSecond;

    // Time bins include the faster endpoint. Score bins include the lower score.
    const origin = byTime ? (zero ?? 0) : base.origin;
    const timeAt = (score: number) => {
      if (zero === undefined || perSecond <= 0 || score > zero) return '';
      return formatHistogramTime((zero - score) / perSecond);
    };
    const bins = new Map<number, Observations>();
    let minDelta = Infinity;
    let maxDelta = -Infinity;
    for (const [offset, score] of scores.entries()) {
      const delta = byTime ? origin - score : score - origin;
      const index = delta >= cutoff ? Infinity : Math.floor((delta * denominator) / numerator);
      if (index !== Infinity) {
        minDelta = Math.min(minDelta, delta);
        maxDelta = Math.max(maxDelta, delta);
      }
      const rank = ranks[offset];
      const bin = bins.get(index);
      if (bin) {
        bin.count++;
        bin.minScore = Math.min(bin.minScore, score);
        bin.maxScore = Math.max(bin.maxScore, score);
        bin.minRank = Math.min(bin.minRank, rank);
        bin.maxRank = Math.max(bin.maxRank, rank);
      } else {
        bins.set(index, { count: 1, minScore: score, maxScore: score, minRank: rank, maxRank: rank });
      }
    }

    const first = Math.floor((minDelta * denominator) / numerator);
    const last = Math.floor((maxDelta * denominator) / numerator);
    if (first <= last) {
      halfCount += Math.floor((maxDelta * half.denominator) / half.numerator) - Math.floor((minDelta * half.denominator) / half.numerator) + 1;
      if (maxDelta > minDelta && half.numerator / half.denominator < width) canHalve = true;
      if (first < last && (first < -1 || last > 0)) canDouble = true;
    }

    const append = (index: number) => {
      const bin = bins.get(index);
      const lower = (index * numerator) / denominator;
      const upper = ((index + 1) * numerator) / denominator;
      let minScore: number;
      let maxScore: number;
      let fastest: string;
      let slowest: string;
      if (byTime) {
        const overflow = index === Infinity;
        maxScore = origin - (overflow ? cutoff : Math.ceil(lower));
        minScore = overflow ? (bin?.minScore ?? maxScore) : origin - Math.min(cutoff, Math.ceil(upper)) + 1;
        const start = overflow ? timeout : lower / perSecond;
        const end = overflow ? (origin - minScore) / perSecond : Math.min(timeout, upper / perSecond);
        fastest = formatHistogramTime(start);
        slowest = formatHistogramTime(end);
      } else {
        minScore = origin + Math.ceil(lower);
        maxScore = origin + Math.ceil(upper) - 1;
        fastest = timeAt(Math.min(zero ?? Infinity, origin + upper));
        slowest = timeAt(origin + lower);
      }
      points.push({
        key: `${difficulty}|${index}`,
        difficulty,
        minScore,
        maxScore,
        fastest,
        slowest,
        axisScore: byTime ? maxScore : origin + lower,
        axisTime: byTime ? fastest : slowest,
        seconds: perSecond > 0 ? width / perSecond : Infinity,
        count: bin?.count ?? 0,
        observed: bin && {
          minRank: bin.minRank,
          maxRank: bin.maxRank,
          minScore: bin.minScore,
          maxScore: bin.maxScore,
          fastest: timeAt(bin.maxScore),
          slowest: timeAt(bin.minScore),
        },
      });
    };
    if (byTime) {
      for (let index = first; index <= last; index++) append(index);
      if (showTimeout && bins.has(Infinity)) append(Infinity);
    } else {
      for (let index = last; index >= first; index--) append(index);
    }
  }

  return { points, timeWidths, canHalve: canHalve && halfCount <= MAX_HISTOGRAM_BINS, canDouble: canDouble || scale < 1 };
}
