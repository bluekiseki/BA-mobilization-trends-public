import { calculateAffectionExp } from '~/utils/calculatedGrowthNeeds';
import { FAVOR_BRACKET_END, getFavorStatGain } from '~/utils/student/favorStats';

/** One outfit whose bond rank adds stats to the student being planned. */
export interface BondSource {
  types: readonly string[];
  values: number[][];
  /** Rank the plan starts from (its current rank) */
  from: number;
  /** Highest rank the plan may reach */
  max: number;
}

/** Bond stats stop growing after this rank. */
export const FAVOR_STAT_MAX_RANK = FAVOR_BRACKET_END[FAVOR_BRACKET_END.length - 1];

/** The flat amount of `stat` the source adds at `rank`. */
export function bondStatAt(source: BondSource, stat: string, rank: number): number {
  return getFavorStatGain(source.types, source.values, 1, rank)[stat] ?? 0;
}

/** Total of `stat` over all sources at the given ranks. */
export function bondStatTotal(sources: readonly BondSource[], stat: string, ranks: readonly number[]): number {
  return sources.reduce((sum, source, i) => sum + bondStatAt(source, stat, ranks[i] ?? source.from), 0);
}

/** One rank-up of the path: source `source` goes from rank `from` to `to`. */
export interface BondStep {
  source: number;
  from: number;
  to: number;
  gain: number;
  exp: number;
  /** Stat summed over the sources after this step */
  total: number;
  /** Bond EXP spent from the current ranks up to this step */
  totalExp: number;
  /** Rank of every source after this step */
  ranks: number[];
}

/**
 * The order of rank-ups that adds `stat` for the least bond EXP at each step: the next step is the jump (over ranks that add nothing,
 * if need be) with the most stat per EXP. Every goal along the way is a prefix of the same path, so raising a goal never lowers a rank.
 */
export function planBondPath(sources: readonly BondSource[], stat: string): BondStep[] {
  const ranks = sources.map((source) => source.from);
  let total = bondStatTotal(sources, stat, ranks);
  let totalExp = 0;
  const steps: BondStep[] = [];
  for (;;) {
    let best: { source: number; to: number; gain: number; exp: number } | null = null;
    for (const [i, source] of sources.entries()) {
      const top = Math.min(source.max, FAVOR_STAT_MAX_RANK);
      const at = bondStatAt(source, stat, ranks[i]);
      for (let to = ranks[i] + 1; to <= top; to++) {
        const gain = bondStatAt(source, stat, to) - at;
        if (gain <= 0) continue;
        const exp = calculateAffectionExp(ranks[i], to);
        if (!best || gain / exp > best.gain / best.exp) best = { source: i, to, gain, exp };
      }
    }
    if (!best) return steps;
    const { source, to, gain, exp } = best;
    const from = ranks[source];
    ranks[source] = to;
    total += gain;
    totalExp += exp;
    steps.push({ source, from, to, gain, exp, total, totalExp, ranks: [...ranks] });
  }
}

/** Ranks that reach `goal` of `stat` along `planBondPath`; past its end, the last step's ranks. */
export function planBondRanks(sources: readonly BondSource[], stat: string, goal: number): number[] {
  const start = sources.map((source) => source.from);
  if (goal <= bondStatTotal(sources, stat, start)) return start;
  const steps = planBondPath(sources, stat);
  return (steps.find((step) => step.total >= goal) ?? steps[steps.length - 1])?.ranks ?? start;
}

/** The path one rank at a time: a step that jumps several ranks is split into single rank-ups (some may add nothing on their own). */
export function expandBondSteps(sources: readonly BondSource[], stat: string, steps: readonly BondStep[]): BondStep[] {
  const rows: BondStep[] = [];
  let total = bondStatTotal(
    sources,
    stat,
    sources.map((source) => source.from),
  );
  let totalExp = 0;
  for (const step of steps) {
    const ranks = rows[rows.length - 1]?.ranks ?? sources.map((source) => source.from);
    for (let rank = step.from; rank < step.to; rank++) {
      const gain = bondStatAt(sources[step.source], stat, rank + 1) - bondStatAt(sources[step.source], stat, rank);
      const exp = calculateAffectionExp(rank, rank + 1);
      total += gain;
      totalExp += exp;
      const next = [...(rows[rows.length - 1]?.ranks ?? ranks)];
      next[step.source] = rank + 1;
      rows.push({ source: step.source, from: rank, to: rank + 1, gain, exp, total, totalExp, ranks: next });
    }
  }
  return rows;
}
