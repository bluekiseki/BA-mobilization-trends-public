import { solveLpSolution } from '~/utils/lpSimplex';

export interface GiftAllocationInput {
  /** EXP each student still needs to reach the goal. */
  deficits: number[];
  /** Owned count of each gift. */
  owned: number[];
  /** EXP one gift gives one student: value[gift][student]. */
  value: number[][];
}

export interface GiftAllocation {
  /** Whole gifts handed to each student: counts[gift][student]. */
  counts: number[][];
  /** EXP counted toward the goals; EXP past a student's deficit is not counted. */
  filled: number;
  /** No allocation can fill more than this (the LP relaxation's optimum). */
  upperBound: number;
}

/**
 * Hands the owned gifts out so the EXP counted toward the goals is as large as possible.
 *
 * Whole-gift optimisation is a multiple-subset-sum problem, so this solves the relaxation that allows fractional
 * gifts (its optimum is an upper bound), floors that solution to whole gifts and hands the remaining gifts out one at
 * a time by the largest gain. On generated inputs it stayed within about one gift of the upper bound.
 */
export function allocateGifts({ deficits, owned, value }: GiftAllocationInput): GiftAllocation {
  const counts = owned.map(() => deficits.map(() => 0));
  const students = deficits.flatMap((d, s) => (d > 0 ? [s] : []));
  const gifts = owned.flatMap((n, g) => (n > 0 && students.some((s) => value[g][s] > 0) ? [g] : []));
  if (students.length === 0 || gifts.length === 0) return { counts, filled: 0, upperBound: 0 };

  // Variables: x[g][s] gift counts, then f[s] the EXP counted for each student. EXP is scaled by the largest gift
  // value so the tableau stays well conditioned.
  const scale = Math.max(...gifts.flatMap((g) => students.map((s) => value[g][s])));
  const S = students.length;
  const nx = gifts.length * S;
  const width = nx + S;
  const A: number[][] = [];
  const b: number[] = [];
  students.forEach((s, j) => {
    // f[s] <= EXP received
    const received = new Array<number>(width).fill(0);
    received[nx + j] = 1;
    gifts.forEach((g, i) => (received[i * S + j] = -value[g][s] / scale));
    A.push(received);
    b.push(0);
    // f[s] <= deficit
    const cap = new Array<number>(width).fill(0);
    cap[nx + j] = 1;
    A.push(cap);
    b.push(deficits[s] / scale);
  });
  gifts.forEach((g, i) => {
    // gifts handed out <= owned
    const row = new Array<number>(width).fill(0);
    for (let j = 0; j < S; j++) row[i * S + j] = 1;
    A.push(row);
    b.push(owned[g]);
  });
  const objective = new Array<number>(width).fill(0);
  for (let j = 0; j < S; j++) objective[nx + j] = 1;
  const lp = solveLpSolution(objective, A, b);

  const received = deficits.map(() => 0);
  const left = owned.slice();
  if (lp.feasible && lp.x.length > 0) {
    gifts.forEach((g, i) =>
      students.forEach((s, j) => {
        const k = Math.min(left[g], Math.floor(lp.x[i * S + j] + 1e-6));
        counts[g][s] = k;
        left[g] -= k;
        received[s] += k * value[g][s];
      }),
    );
  }
  const gain = (g: number, s: number) => Math.min(deficits[s], received[s] + value[g][s]) - Math.min(deficits[s], received[s]);
  for (;;) {
    let best = 0;
    let bg = -1;
    let bs = -1;
    for (const g of gifts) {
      if (left[g] <= 0) continue;
      for (const s of students) {
        const d = gain(g, s);
        if (d > best) [best, bg, bs] = [d, g, s];
      }
    }
    if (bg < 0) break;
    counts[bg][bs]++;
    left[bg]--;
    received[bs] += value[bg][bs];
  }

  const filled = students.reduce((sum, s) => sum + Math.min(deficits[s], received[s]), 0);
  const upperBound = lp.feasible && Number.isFinite(lp.value) ? Math.max(filled, lp.value * scale) : filled;
  return { counts, filled, upperBound };
}
