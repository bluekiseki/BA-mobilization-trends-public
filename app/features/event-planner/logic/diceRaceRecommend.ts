import type { EventData } from '~/types/plannerData';
import type { DiceRaceSimConfig } from '~/types/minigame/diceRace';
import type { WithNonNullable } from '~/utils/WithNonNullable';
import { runSimulation } from '~/features/event-planner/logic/diceRaceSim';

// Fixed-dice tile recommendation ("auto select") for the dice race. Deterministic (fixed seeds), so the precompute
// script can reproduce what the button picks.

type SimulationResult = ReturnType<typeof runSimulation>;

// What the recommendation optimizes: fewest rolls, or the most of one reward per ticket spent (the ticket is the AP-bought cost).
export type RecommendCriterion = { type: 'rolls' } | { type: 'perTicket'; rewardKey: string };

export type Strategy = { fixedDicePriority: number[]; allowDoubleFixedDice: boolean };

export type StrategyStats = { avgRolls: number; perTicket: number | null };

export type Recommendation = {
  status: 'improved' | 'noGain';
  strategy: Strategy;
  current: StrategyStats;
  recommended: StrategyStats;
  // Positive = better than the current strategy, in the criterion's own unit (rolls saved, or reward per ticket gained).
  gain: number;
  inputKey: string;
};

const SCREEN_RUNS = 1000;
const VERIFY_RUNS = 10000;
const MAX_RECOMMENDED_TILES = 8;
// Fixed seeds: screening and verification use different luck so the winner's score is not just its screening luck.
const SCREEN_SEED = 0x5eed01;
const VERIFY_SEED = 0x5eed02;

// Everything a recommendation depends on, including the current strategy it is compared against.
export const getSimInputKey = (simConfig: DiceRaceSimConfig): string => JSON.stringify({ ...simConfig, simRuns: 0, allowDoubleFixedDice: simConfig.allowDoubleFixedDice ?? false });
export const getRecommendInputKey = (criterion: RecommendCriterion, simConfig: DiceRaceSimConfig): string => JSON.stringify([criterion, getSimInputKey(simConfig)]);

// Inputs that make a simulation meaningless (used to disable run/recommend and explain why).
export type GoalIssue = 'noTargetItem' | 'targetUnreachable';
export const getDiceRaceGoalIssue = (diceRaceData: NonNullable<EventData['dice_race']>, simConfig: DiceRaceSimConfig): GoalIssue | null => {
  if (simConfig.endConditionType !== 'item' || simConfig.targetItemAmount <= 0) return null;
  if (simConfig.targetItemId <= 0) return 'noTargetItem';
  const obtainableOnTiles = diceRaceData.race_node.some((node) => node.RewardParcelId?.includes(simConfig.targetItemId));
  if (obtainableOnTiles) return null;
  const fromLaps = diceRaceData.total_reward.reduce((sum, r) => sum + r.RewardParcelId.reduce((acc, id, i) => (id === simConfig.targetItemId ? acc + r.RewardParcelAmount[i] : acc), 0), 0);
  return simConfig.targetItemAmount > fromLaps ? 'targetUnreachable' : null;
};

const strategyConfig = (simConfig: DiceRaceSimConfig, strategy: Strategy, simRuns: number): DiceRaceSimConfig => ({ ...simConfig, simRuns, ...strategy });

const sameStrategy = (a: Strategy, b: Strategy) =>
  a.allowDoubleFixedDice === b.allowDoubleFixedDice && a.fixedDicePriority.length === b.fixedDicePriority.length && a.fixedDicePriority.every((tile) => b.fixedDicePriority.includes(tile));

export const recommendFixedDiceRouting = (
  diceRaceData: NonNullable<EventData['dice_race']>,
  simConfig: DiceRaceSimConfig,
  eventData: WithNonNullable<EventData, 'currency' | 'dice_race'>,
  criterion: RecommendCriterion,
): Recommendation => {
  const rewardKey = criterion.type === 'perTicket' ? criterion.rewardKey : undefined;
  const boardSize = diceRaceData.race_node.length;
  const costPerRoll = diceRaceData.info[0].DiceCostGoods.ConsumeParcelAmount[0];
  const current: Strategy = { fixedDicePriority: simConfig.fixedDicePriority, allowDoubleFixedDice: simConfig.allowDoubleFixedDice ?? false };

  const evaluate = (strategy: Strategy, runs: number, seed: number) => runSimulation(diceRaceData, strategyConfig(simConfig, strategy, runs), eventData, { seed, perRunRewardKey: rewardKey ?? '' });
  const stats = (result: SimulationResult): StrategyStats => {
    const cost = result.avgRolls * costPerRoll;
    return { avgRolls: result.avgRolls, perTicket: rewardKey !== undefined && cost > 0 ? (result.perRun ? meanOf(result.perRun.reward) : 0) / cost : null };
  };
  // Higher is better for both criteria.
  const score = (result: SimulationResult) => {
    if (rewardKey === undefined) return -result.avgRolls;
    const cost = result.avgRolls * costPerRoll;
    return cost > 0 && result.perRun ? meanOf(result.perRun.reward) / cost : 0;
  };

  // 1) Screening: greedy tile selection, all candidates simulated with the same seed (paired luck).
  const screen = (strategy: Strategy) => score(evaluate(strategy, SCREEN_RUNS, SCREEN_SEED));
  const chosen: number[] = [];
  let chosenScore = screen({ fixedDicePriority: [], allowDoubleFixedDice: false });
  while (chosen.length < Math.min(MAX_RECOMMENDED_TILES, boardSize)) {
    let bestTile = -1;
    let bestScore = chosenScore;
    for (let tile = 0; tile < boardSize; tile++) {
      if (chosen.includes(tile)) continue;
      const candidateScore = screen({ fixedDicePriority: [...chosen, tile], allowDoubleFixedDice: false });
      if (candidateScore > bestScore) {
        bestScore = candidateScore;
        bestTile = tile;
      }
    }
    // Stop when the best addition no longer moves the score beyond a small relative margin.
    if (bestTile < 0 || bestScore - chosenScore <= Math.abs(chosenScore) * 0.002) break;
    chosen.push(bestTile);
    chosenScore = bestScore;
  }

  // 2) Verification on fresh luck: current strategy vs. the greedy set (double use off/on) vs. every tile (the efficiency tab's default).
  const everyTile = Array.from({ length: boardSize }, (_, i) => i);
  const candidates: Strategy[] = [
    { fixedDicePriority: chosen, allowDoubleFixedDice: false },
    { fixedDicePriority: chosen, allowDoubleFixedDice: true },
    { fixedDicePriority: everyTile, allowDoubleFixedDice: false },
    { fixedDicePriority: everyTile, allowDoubleFixedDice: true },
  ].filter((candidate) => candidate.fixedDicePriority.length > 0);
  const currentResult = evaluate(current, VERIFY_RUNS, VERIFY_SEED);
  let best: { strategy: Strategy; result: SimulationResult } = { strategy: current, result: currentResult };
  for (const candidate of candidates) {
    const result = evaluate(candidate, VERIFY_RUNS, VERIFY_SEED);
    // Strictly better only, so ties keep the current strategy and then the simpler candidate.
    if (score(result) > score(best.result)) best = { strategy: candidate, result };
  }

  const inputKey = getRecommendInputKey(criterion, simConfig);
  const currentStats = stats(currentResult);
  const recommendedStats = stats(best.result);
  if (sameStrategy(best.strategy, current)) {
    return { status: 'noGain', strategy: current, current: currentStats, recommended: currentStats, gain: 0, inputKey };
  }

  // Paired difference per run (same luck for both strategies): improvement must clear two standard errors.
  const gainPerRun = pairedGains(currentResult, best.result, costPerRoll, rewardKey !== undefined);
  const improved = gainPerRun.mean > 2 * gainPerRun.standardError && gainPerRun.mean > 0;
  return improved
    ? {
        status: 'improved',
        strategy: best.strategy,
        current: currentStats,
        recommended: recommendedStats,
        gain: rewardKey !== undefined ? (recommendedStats.perTicket ?? 0) - (currentStats.perTicket ?? 0) : currentStats.avgRolls - recommendedStats.avgRolls,
        inputKey,
      }
    : { status: 'noGain', strategy: current, current: currentStats, recommended: currentStats, gain: 0, inputKey };
};

const meanOf = (values: Float64Array): number => {
  let sum = 0;
  for (const value of values) sum += value;
  return values.length === 0 ? 0 : sum / values.length;
};

// Mean and standard error of (recommended - current) per run, in "rolls saved" or "reward per ticket" units.
const pairedGains = (current: SimulationResult, recommended: SimulationResult, costPerRoll: number, perTicket: boolean): { mean: number; standardError: number } => {
  const a = current.perRun;
  const b = recommended.perRun;
  if (!a || !b || a.rolls.length === 0) return { mean: 0, standardError: Infinity };
  const n = a.rolls.length;
  const diffs = new Float64Array(n);
  if (perTicket) {
    // Ratio-of-means estimator linearized per run so a paired standard error exists.
    const ratio = (r: { rolls: Float64Array; reward: Float64Array }) => meanOf(r.reward) / (meanOf(r.rolls) * costPerRoll);
    const ratioA = ratio(a);
    const ratioB = ratio(b);
    const meanCostA = meanOf(a.rolls) * costPerRoll;
    const meanCostB = meanOf(b.rolls) * costPerRoll;
    for (let i = 0; i < n; i++) {
      diffs[i] = (b.reward[i] - ratioB * b.rolls[i] * costPerRoll) / meanCostB - (a.reward[i] - ratioA * a.rolls[i] * costPerRoll) / meanCostA;
    }
    const mean = ratioB - ratioA;
    return { mean, standardError: standardErrorOf(diffs) };
  }
  for (let i = 0; i < n; i++) diffs[i] = a.rolls[i] - b.rolls[i];
  return { mean: meanOf(diffs), standardError: standardErrorOf(diffs) };
};

const standardErrorOf = (values: Float64Array): number => {
  const n = values.length;
  if (n < 2) return Infinity;
  const mean = meanOf(values);
  let sumSq = 0;
  for (const value of values) sumSq += (value - mean) ** 2;
  return Math.sqrt(sumSq / (n - 1) / n);
};
