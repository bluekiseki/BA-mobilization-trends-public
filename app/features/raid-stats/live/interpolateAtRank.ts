// Linear interpolation of per-difficulty series at an arbitrary rank (used by the chart's free-cursor mode).

export interface RankRow {
  readonly rank: number;
  readonly originalScores: Readonly<Record<string, number>>;
  readonly [key: string]: unknown;
}

export interface InterpolatedPoint {
  readonly difficulty: string;
  readonly rank: number;
  // Interpolated Y coordinate in the chart's display space (panel coordinate or seconds).
  readonly yValue: number;
  readonly score: number;
}

/**
 * For each requested difficulty, find the two rows (sorted ascending by rank) that bracket
 * `rank` and linearly interpolate both the display value and the original score.
 * Difficulties whose points do not cover `rank` are omitted.
 */
export const interpolateAtRank = (rows: readonly RankRow[], rank: number, difficulties: readonly string[]): InterpolatedPoint[] => {
  const result: InterpolatedPoint[] = [];
  for (const difficulty of difficulties) {
    let lower: { rank: number; y: number; score: number } | null = null;
    let upper: { rank: number; y: number; score: number } | null = null;
    for (const row of rows) {
      const y = row[difficulty];
      const score = row.originalScores[difficulty];
      if (typeof y !== 'number' || score === undefined) continue;
      const point = { rank: row.rank, y, score };
      if (row.rank <= rank) lower = point;
      else {
        upper = point;
        break;
      }
    }
    if (!lower) continue;
    if (!upper || lower.rank === rank) {
      // Beyond the last point there is nothing to interpolate towards; only an exact hit counts.
      if (lower.rank === rank) result.push({ difficulty, rank, yValue: lower.y, score: lower.score });
      continue;
    }
    const t = (rank - lower.rank) / (upper.rank - lower.rank);
    result.push({
      difficulty,
      rank,
      yValue: lower.y + (upper.y - lower.y) * t,
      score: lower.score + (upper.score - lower.score) * t,
    });
  }
  return result;
};
