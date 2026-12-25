import type { BannerPeriod } from '~/utils/gachaData';
import type { GachaHistoryEntry } from '~/types/gachaHistory';
import { createRng } from '~/utils/rng';

export interface ProbabilityPoint {
  value: number;
  probability: number;
}

export interface DistributionSummary {
  actual: number;
  actualPointValue: number;
  pointWidth: number;
  expected: number;
  median?: number;
  topPercentMin: number;
  topPercentMax: number;
  points: ProbabilityPoint[];
}

export interface GachaHistoryStats {
  threeStar: DistributionSummary | null;
  halfPity: DistributionSummary | null;
  goals: DistributionSummary | null;
  eligiblePulls: number;
  normalThreeStars: number;
  halfPityCount: number;
  halfPityPickupCount: number;
  goalCount: number;
}

export interface BannerGachaHistoryStats {
  bannerId: string;
  stats: GachaHistoryStats;
}

export type StudentRecruitmentScope = 'all' | 'normal';

export interface RecruitedStudentRankGroup {
  studentIds: number[];
  count: number;
}

export const DEFAULT_SIMULATION_COUNT = 100_000;
/** Counts below this re-run on their own as they are typed; from here up the run is started with the button. */
export const AUTO_RUN_BELOW_SIMULATION_COUNT = 10_000;
export const MIN_SIMULATION_COUNT = 100;
export const MAX_SIMULATION_COUNT = 10_000_000;
/** Samples between progress callbacks, each carrying the stats of the samples finished so far. */
const PROGRESS_STEP = 10_000;

/** Default run size: 10,000 samples per recorded recruitment. */
export function defaultGachaHistorySimulationCount(recordCount: number): number {
  return Math.min(MAX_SIMULATION_COUNT, Math.max(MIN_SIMULATION_COUNT, AUTO_RUN_BELOW_SIMULATION_COUNT * recordCount));
}

export function isValidGachaHistorySimulationCount(value: number): boolean {
  return Number.isInteger(value) && value >= MIN_SIMULATION_COUNT && value <= MAX_SIMULATION_COUNT;
}

export function shouldAutoRunGachaHistorySimulation(value: number): boolean {
  return isValidGachaHistorySimulationCount(value) && value < AUTO_RUN_BELOW_SIMULATION_COUNT;
}

export function calculateTopRecruitedStudentGroups(entries: GachaHistoryEntry[], scope: StudentRecruitmentScope): RecruitedStudentRankGroup[] {
  const counts = new Map<number, number>();
  for (const result of entries.flatMap((entry) => entry.results)) {
    if (scope === 'normal' && result.source !== 'normal') continue;
    counts.set(result.studentId, (counts.get(result.studentId) ?? 0) + 1);
  }

  const groups = new Map<number, number[]>();
  for (const [studentId, count] of counts) {
    if (count <= 1) continue;
    const studentIds = groups.get(count) ?? [];
    studentIds.push(studentId);
    groups.set(count, studentIds);
  }

  return [...groups.entries()]
    .map(([count, studentIds]) => ({ count, studentIds: studentIds.sort((left, right) => left - right) }))
    .sort((left, right) => right.count - left.count)
    .slice(0, 3);
}

function clampPercent(value: number): number {
  return Math.max(0.1, Math.min(99.9, value * 100));
}

function normalPmf(mean: number, variance: number, actual: number): ProbabilityPoint[] {
  const deviation = Math.sqrt(Math.max(variance, 0.25));
  const min = Math.max(0, Math.floor(Math.min(mean - 4 * deviation, actual - 3 * deviation)));
  const max = Math.ceil(Math.max(mean + 4 * deviation, actual + 3 * deviation));
  const raw: ProbabilityPoint[] = [];
  let total = 0;
  for (let value = min; value <= max; value++) {
    const z = (value - mean) / deviation;
    const probability = Math.exp(-0.5 * z * z);
    raw.push({ value, probability });
    total += probability;
  }
  return raw.map((point) => ({ ...point, probability: point.probability / total }));
}

function binomialPmf(trials: number, probability: number): ProbabilityPoint[] {
  if (probability <= 0) return [{ value: 0, probability: 1 }];
  if (probability >= 1) return [{ value: trials, probability: 1 }];

  const mode = Math.floor((trials + 1) * probability);
  const weights = Array.from<number>({ length: trials + 1 }).fill(0);
  weights[mode] = 1;

  for (let value = mode; value > 0; value -= 1) {
    weights[value - 1] = weights[value] * (value / (trials - value + 1)) * ((1 - probability) / probability);
  }
  for (let value = mode; value < trials; value += 1) {
    weights[value + 1] = weights[value] * ((trials - value) / (value + 1)) * (probability / (1 - probability));
  }

  const total = weights.reduce((sum, weight) => sum + weight, 0);
  return weights.map((weight, value) => ({ value, probability: weight / total }));
}

function binomialSummary(trials: number, probability: number, actual: number): DistributionSummary | null {
  if (trials <= 0) return null;
  const expected = trials * probability;
  const points = binomialPmf(trials, probability);
  const strictBetter = points.filter((point) => point.value > actual).reduce((sum, point) => sum + point.probability, 0);
  const equalOrBetter = points.filter((point) => point.value >= actual).reduce((sum, point) => sum + point.probability, 0);
  return { actual, actualPointValue: actual, pointWidth: 1, expected, topPercentMin: clampPercent(strictBetter), topPercentMax: clampPercent(equalOrBetter), points };
}

function buildHistogram(samples: number[], actual: number, lowerIsBetter: boolean): DistributionSummary | null {
  if (samples.length === 0) return null;
  const expected = samples.reduce((sum, sample) => sum + sample, 0) / samples.length;
  const sortedSamples = samples.slice().sort((left, right) => left - right);
  const middle = Math.floor(sortedSamples.length / 2);
  const median = sortedSamples.length % 2 === 0 ? (sortedSamples[middle - 1] + sortedSamples[middle]) / 2 : sortedSamples[middle];
  const width = 10;
  const counts = new Map<number, number>();
  for (const sample of samples) {
    const bucket = Math.floor(sample / width) * width;
    counts.set(bucket, (counts.get(bucket) ?? 0) + 1);
  }
  const actualPointValue = Math.floor(actual / width) * width;
  if (!counts.has(actualPointValue)) counts.set(actualPointValue, 0);
  const points = [...counts.entries()].sort(([left], [right]) => left - right).map(([value, count]) => ({ value, probability: count / samples.length }));
  const strictBetter = samples.filter((sample) => (lowerIsBetter ? sample < actual : sample > actual)).length / samples.length;
  const equalOrBetter = samples.filter((sample) => (lowerIsBetter ? sample <= actual : sample >= actual)).length / samples.length;
  return { actual, actualPointValue, pointWidth: width, expected, median, topPercentMin: clampPercent(strictBetter), topPercentMax: clampPercent(equalOrBetter), points };
}

const PICKUP_RATE = 0.007;
const MAX_GOAL_SIM_PULLS = 20_000;

/** Target students of a record, each counted once. */
function goalStudentIds(entry: GachaHistoryEntry): Set<number> {
  return new Set(entry.results.filter((result) => result.countTowardGoal).map((result) => result.studentId));
}

/** The goal pull count of a record: the pull the goal was met at, or the whole recruitment when that was left empty. */
function recordedGoalPulls(entry: GachaHistoryEntry): number {
  return entry.goalPullCount ?? entry.pullCount;
}

/** Recruitment runs in 10-pull batches; a record without any multiple of 10 was made with single pulls. */
function pullBatchSize(entry: GachaHistoryEntry): number {
  return entry.pullCount % 10 === 0 || recordedGoalPulls(entry) % 10 === 0 ? 10 : 1;
}

/**
 * Whether the goal pull count is the exact pull (175) and not the batch it was in (180). Only the last target
 * ends there: the batches of the earlier ones were pulled to the end.
 */
function endsOnExactPull(entry: GachaHistoryEntry): boolean {
  return recordedGoalPulls(entry) % 10 !== 0;
}

/** One stretch of goal pulls in the simulation. `counter` is null on a legacy spark-point banner. */
interface GoalStep {
  targetCount: number;
  batchSize: number;
  /** The run stops on the pull that meets the last target instead of finishing its batch. */
  endsOnExactPull: boolean;
  /** Recruit-charge counter the pulls build: normal and limited are separate, and so is each server. */
  counter: string | null;
  /** Charge to start from; null carries on with the charge the simulated run has left on the counter. */
  startCharge: number | null;
}

/**
 * Recruit-charge goal sim for one counter: pulls until `targetCount` pickups land, starting from and updating
 * the counter in `charges`. Targets are pulled for in whole batches; the pulls left after a pickup still build charge.
 */
function simulateChargeGoal(step: GoalStep, counter: string, charges: Map<string, number>, rng: () => number): number {
  let pulls = 0;
  let acquired = 0;
  let charge = step.startCharge ?? charges.get(counter) ?? 0;
  while (acquired < step.targetCount && pulls < MAX_GOAL_SIM_PULLS) {
    let hit = false;
    for (let index = 0; index < step.batchSize; index++) {
      charge += 1;
      // Pull 100 is a guaranteed 3-star with even odds; its other half is never the pickup.
      if (charge === 200 || rng() < (charge === 100 ? 0.5 : PICKUP_RATE)) {
        hit = true;
        charge = 0;
        if (step.endsOnExactPull && acquired + 1 === step.targetCount) {
          charges.set(counter, charge);
          return pulls + index + 1;
        }
      }
    }
    pulls += step.batchSize;
    if (hit) acquired += 1;
  }
  charges.set(counter, charge);
  return pulls;
}

/** Legacy spark-point goal sim: one exchange per 200 pulls, plus natural pickups, in whole batches. */
function simulatePointGoal({ targetCount, batchSize, endsOnExactPull }: GoalStep, rng: () => number): number {
  let pulls = 0;
  let acquired = 0;
  while (acquired + Math.floor(pulls / 200) < targetCount && pulls < MAX_GOAL_SIM_PULLS) {
    let hit = false;
    for (let index = 0; index < batchSize; index++) {
      if (rng() >= PICKUP_RATE) continue;
      hit = true;
      if (endsOnExactPull && acquired + 1 + Math.floor(pulls / 200) >= targetCount) return pulls + index + 1;
    }
    pulls += batchSize;
    if (hit) acquired += 1;
  }
  return pulls;
}

/**
 * Turns the records into the steps every simulated run goes through, in date order. The first record on a
 * recruit-charge counter starts from its recorded charge and later ones carry on from the run's own charge.
 * Pulls the goal statistics leave out (a record without a goal, or pulls after the goal) are not simulated,
 * so the next record on that counter starts from its recorded charge again.
 */
function buildGoalSteps(entries: GachaHistoryEntry[], banners: Map<string, BannerPeriod>): GoalStep[] {
  const steps: GoalStep[] = [];
  const linkedCounters = new Set<string>();
  for (const entry of entries.slice().sort((left, right) => left.date.localeCompare(right.date))) {
    const banner = banners.get(entry.bannerId);
    if (!banner) continue;
    const goalIds = goalStudentIds(entry);
    const batchSize = pullBatchSize(entry);
    if (!banner.useChargeSystem) {
      if (goalIds.size > 0) steps.push({ targetCount: goalIds.size, batchSize, endsOnExactPull: endsOnExactPull(entry), counter: null, startCharge: null });
      continue;
    }

    const hasNormalPickup = banner.pickupStudents.some((student) => !student.isLimited);
    const limitedTargetCount = banner.pickupStudents.filter((student) => student.isLimited && goalIds.has(student.id)).length;
    const hasLeftOutPulls = goalIds.size === 0 || recordedGoalPulls(entry) < entry.pullCount;
    // When the banner has no normal-recruitment pickup, the single initialCharge field is the limited counter.
    for (const { isLimited, recordedCharge } of [
      { isLimited: false, recordedCharge: entry.initialCharge },
      { isLimited: true, recordedCharge: hasNormalPickup ? entry.initialChargeLimited : entry.initialCharge },
    ]) {
      const pickups = banner.pickupStudents.filter((student) => student.isLimited === isLimited);
      if (pickups.length === 0) continue;
      const counter = `${entry.server}:${isLimited ? 'limited' : 'normal'}`;
      const targetCount = pickups.filter((student) => goalIds.has(student.id)).length;
      if (targetCount > 0) {
        const isLastStep = isLimited || limitedTargetCount === 0;
        steps.push({ targetCount, batchSize, endsOnExactPull: isLastStep && endsOnExactPull(entry), counter, startCharge: linkedCounters.has(counter) ? null : (recordedCharge ?? 0) });
        linkedCounters.add(counter);
      }
      if (hasLeftOutPulls) linkedCounters.delete(counter);
    }
  }
  return steps;
}

/** Total pulls of one simulated run through all steps. */
function simulateGoalSteps(steps: GoalStep[], rng: () => number): number {
  const charges = new Map<string, number>();
  return steps.reduce((sum, step) => sum + (step.counter === null ? simulatePointGoal(step, rng) : simulateChargeGoal(step, step.counter, charges, rng)), 0);
}

export function calculateGachaHistoryStats(
  entries: GachaHistoryEntry[],
  banners: Map<string, BannerPeriod>,
  simulationCount = DEFAULT_SIMULATION_COUNT,
  /** Called every PROGRESS_STEP simulated samples with the number finished so far and the stats those samples give. */
  onProgress?: (completed: number, partial: GachaHistoryStats) => void,
): GachaHistoryStats {
  let eligiblePulls = 0;
  let normalThreeStars = 0;
  let normalMean = 0;
  let normalVariance = 0;
  let halfPityCount = 0;
  let halfPityPickupCount = 0;
  let actualGoalPulls = 0;
  let goalCount = 0;

  for (const entry of entries) {
    const banner = banners.get(entry.bannerId);
    if (!banner) continue;
    const guaranteedResults = entry.results.filter((result) => result.source === 'half_pity' || result.source === 'hard_pity').length;
    const normalResults = entry.results.filter((result) => result.source === 'normal');
    const validPulls = Math.max(0, entry.pullCount - guaranteedResults);
    const threeRate = banner.isFes ? 0.06 : 0.03;
    eligiblePulls += validPulls;
    normalThreeStars += normalResults.length;
    normalMean += validPulls * threeRate;
    normalVariance += validPulls * threeRate * (1 - threeRate);
    const halfPityResults = entry.results.filter((result) => result.source === 'half_pity');
    halfPityCount += halfPityResults.length;
    halfPityPickupCount += halfPityResults.filter((result) => result.isPickup).length;

    const goals = goalStudentIds(entry);
    if (goals.size > 0) {
      actualGoalPulls += recordedGoalPulls(entry);
      goalCount += goals.size;
    }
  }

  const threeStar =
    eligiblePulls > 0
      ? (() => {
          const points = normalPmf(normalMean, normalVariance, normalThreeStars);
          const strictBetter = points.filter((point) => point.value > normalThreeStars).reduce((sum, point) => sum + point.probability, 0);
          const equalOrBetter = points.filter((point) => point.value >= normalThreeStars).reduce((sum, point) => sum + point.probability, 0);
          return {
            actual: normalThreeStars,
            actualPointValue: normalThreeStars,
            pointWidth: 1,
            expected: normalMean,
            topPercentMin: clampPercent(strictBetter),
            topPercentMax: clampPercent(equalOrBetter),
            points,
          };
        })()
      : null;

  const halfPity = binomialSummary(halfPityCount, 0.5, halfPityPickupCount);
  const statsFor = (goalSamples: number[]): GachaHistoryStats => ({
    threeStar,
    halfPity,
    goals: buildHistogram(goalSamples, actualGoalPulls, true),
    eligiblePulls,
    normalThreeStars,
    halfPityCount,
    halfPityPickupCount,
    goalCount,
  });

  const goalSamples: number[] = [];
  const goalSteps = buildGoalSteps(entries, banners);
  if (goalSteps.length > 0) {
    for (let sampleIndex = 0; sampleIndex < simulationCount; sampleIndex++) {
      const rng = createRng(0x9e3779b9 ^ sampleIndex);
      goalSamples.push(simulateGoalSteps(goalSteps, rng));
      if (onProgress && (sampleIndex + 1) % PROGRESS_STEP === 0 && sampleIndex + 1 < simulationCount) onProgress(sampleIndex + 1, statsFor(goalSamples));
    }
  }

  return statsFor(goalSamples);
}

export function calculateGachaHistoryStatsByBanner(entries: GachaHistoryEntry[], banners: Map<string, BannerPeriod>, simulationCount = DEFAULT_SIMULATION_COUNT): BannerGachaHistoryStats[] {
  const entriesByBanner = new Map<string, GachaHistoryEntry[]>();
  for (const entry of entries) {
    if (!banners.has(entry.bannerId)) continue;
    const groupedEntries = entriesByBanner.get(entry.bannerId);
    if (groupedEntries) groupedEntries.push(entry);
    else entriesByBanner.set(entry.bannerId, [entry]);
  }

  return [...entriesByBanner.entries()]
    .sort(([leftId], [rightId]) => {
      const left = banners.get(leftId);
      const right = banners.get(rightId);
      const startOrder = (left?.startTime ?? '').localeCompare(right?.startTime ?? '');
      return startOrder || leftId.localeCompare(rightId);
    })
    .map(([bannerId, groupedEntries]) => ({
      bannerId,
      stats: calculateGachaHistoryStats(groupedEntries, banners, simulationCount),
    }));
}
