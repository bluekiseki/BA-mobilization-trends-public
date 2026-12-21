// Results of the minigames whose figures come from a simulation (run in the tab or precomputed on the CDN).
import type { ConcentrationReward, EventData, TreasureRound } from '~/types/plannerData';
import type { TreasureGoal, TreasureResult, TreasureSimConfig } from '~/types/minigame/treasure';
import type { FortuneGachaAvgRates, FortuneGachaResult } from '~/types/minigame/fortuneGacha';
import type { CardMatchResult } from '~/types/minigame/cardMatch';
import {
  cardMatchFlipsSim,
  findPrecomputed,
  simKey,
  treasureRoundArgs,
  treasureRoundSim,
  type SimBundle,
  type TreasureCertainOpenMode,
  type TreasureRoundArgs,
  type TreasureRoundStats,
} from '~/features/event-planner/sim/simDefs';

// --- Treasure hunt ---

type TreasureData = NonNullable<EventData['treasure']>;

/** Whether the event has the guaranteed-open gauge, which makes the spending mode matter. */
export const hasTreasureCertainOpen = (treasureData: TreasureData): boolean => !!treasureData.info[0].IsCertainOpen && treasureData.round.some((r) => (r.CertainOpenChargeCount ?? 0) > 0);

/** Simulation arguments of every round before the loop plus the loop round itself. */
export function getTreasureRoundArgs(
  treasureData: TreasureData,
  config: Pick<TreasureSimConfig, 'strategy' | 'goal'>,
  mode: TreasureCertainOpenMode,
): { roundData: TreasureRound; args: TreasureRoundArgs }[] {
  const loop = treasureData.info[0].LoopRound;
  const rounds = treasureData.round.filter((r) => r.TreasureRound < loop);
  const repeatingRound = treasureData.round.find((r) => r.TreasureRound === loop);
  const simRounds = repeatingRound ? [...rounds, repeatingRound] : rounds;
  return simRounds.map((roundData) => ({ roundData, args: treasureRoundArgs(treasureData, roundData, { strategy: config.strategy, goal: config.goal, mode }) }));
}

/** Identifies the simulation settings the cells-per-round figures belong to. */
export const getTreasureSettingsKey = (roundArgs: { args: TreasureRoundArgs }[]): string => roundArgs.map(({ args }) => simKey(treasureRoundSim, args)).join(',');

/** Cells-per-round figures from the precomputed bundle, or null when any round is missing. */
export function precomputedTreasureStats(roundArgs: { roundData: TreasureRound; args: TreasureRoundArgs }[], bundle: SimBundle | undefined): Record<number, TreasureRoundStats> | null {
  if (!bundle || roundArgs.length === 0) return null;
  const stats: Record<number, TreasureRoundStats> = {};
  for (const { roundData, args } of roundArgs) {
    const entry = findPrecomputed(treasureRoundSim, args, bundle);
    if (!entry) return null;
    stats[roundData.TreasureRound] = entry.output;
  }
  return stats;
}

/** Average cost and rewards of one round (at most the loop round); null when the round is unknown or has no figure. */
export function treasureRoundOutcome(
  treasureData: TreasureData,
  goal: TreasureGoal,
  simStats: Record<number, TreasureRoundStats> | null,
  roundNum: number,
): { cost: number; rewards: Record<string, number> } | null {
  const roundData = treasureData.round.find((r) => r.TreasureRound === roundNum);
  const avgCells = simStats?.[roundNum]?.avg ?? 0;
  if (!roundData || avgCells === 0) return null;
  const costPerCell = treasureData.round[0].CellCheckGoods.ConsumeParcelAmount[0];

  const rewards: Record<string, number> = {};
  // Cell base reward (reward for opening each cell)
  const cellReward = treasureData.cell_reward[roundData.CellRewardId];
  if (cellReward) {
    const cellKey = `${cellReward.RewardParcelTypeStr[0]}_${cellReward.RewardParcelId[0]}`;
    rewards[cellKey] = (rewards[cellKey] || 0) + cellReward.RewardParcelAmount[0] * avgCells;
  }

  // Treasure discovery reward
  const treasuresInRound = roundData.RewardId.map((id) => treasureData.reward[id]);
  const biggestTreasure = [...treasuresInRound].sort((a, b) => b.CellUnderImageWidth * b.CellUnderImageHeight - a.CellUnderImageWidth * a.CellUnderImageHeight)[0];
  roundData.RewardId.forEach((treasureId, index) => {
    const treasure = treasureData.reward[treasureId];
    // Decide whether to sum rewards based on the goal
    if (goal !== 'clear_all' && !(goal === 'biggest_only' && treasure.Id === biggestTreasure.Id)) return;
    // A treasure might appear multiple times in a round, so repeat by its quantity
    for (let q = 0; q < roundData.RewardAmount[index]; q++) {
      treasure.RewardParcelId.forEach((id, rIndex) => {
        const key = `${treasure.RewardParcelTypeStr[rIndex]}_${id}`;
        rewards[key] = (rewards[key] || 0) + treasure.RewardParcelAmount[rIndex];
      });
    }
  });
  return { cost: avgCells * costPerCell, rewards };
}

/** Cost and rewards of the planned rounds; null when the range is empty. */
export function computeTreasureResult(
  treasureData: TreasureData,
  goal: TreasureGoal,
  simStats: Record<number, TreasureRoundStats>,
  startRound: number,
  finalTotalRounds: number,
): TreasureResult | null {
  if (finalTotalRounds < startRound) return null;
  const loopRoundNum = treasureData.info[0].LoopRound;
  const costGoods = treasureData.round[0].CellCheckGoods;
  let totalCost = 0;
  const totalRewards: Record<string, number> = {};
  for (let i = startRound; i <= finalTotalRounds; i++) {
    const outcome = treasureRoundOutcome(treasureData, goal, simStats, Math.min(i, loopRoundNum));
    if (!outcome) continue;
    totalCost += outcome.cost;
    for (const [key, amount] of Object.entries(outcome.rewards)) totalRewards[key] = (totalRewards[key] || 0) + amount;
  }
  return { cost: { key: `${costGoods.ConsumeParcelTypeStr[0]}_${costGoods.ConsumeParcelId[0]}`, amount: totalCost }, rewards: totalRewards };
}

// --- Fortune gacha ---

/** Cost and rewards of the planned pulls; null when none are planned. */
export function computeFortuneGachaResult(gachaData: NonNullable<EventData['fortune_gacha']>, avgRates: FortuneGachaAvgRates, finalPulls: number): FortuneGachaResult | null {
  if (finalPulls <= 0) return null;
  const costInfo = gachaData.shop[0].CostGoods;
  const totalRewards: Record<string, number> = {};
  for (const [key, amount] of Object.entries(avgRates.avgRewards)) totalRewards[key] = amount * finalPulls;
  return { cost: { key: `${costInfo.ConsumeParcelTypeStr[0]}_${costInfo.ConsumeParcelId[0]}`, amount: avgRates.avgCost * finalPulls }, rewards: totalRewards };
}

// --- Card match ---

type ConcentrationData = NonNullable<EventData['concentration']>;

/** Rewards of one cleared round, given the round from which every clear is an instant clear. */
export function buildCardMatchRoundReward(concentrationData: ConcentrationData): (round: number, instantClearRound: number) => Record<string, number> {
  // Pairs per rarity in one deck (a deck of more than 6 cards lists each card twice)
  const deckRarityCounts: Record<number, number> = {};
  concentrationData.card.forEach((card) => {
    deckRarityCounts[card.Rarity] = (deckRarityCounts[card.Rarity] || 0) + (concentrationData.card.length <= 6 ? 1 : 0.5);
  });
  const rewardsByRound: Record<number, ConcentrationReward[]> = {};
  const loopRewards: ConcentrationReward[] = [];
  concentrationData.reward.forEach((r) => {
    if (!rewardsByRound[r.Round]) rewardsByRound[r.Round] = [];
    rewardsByRound[r.Round].push(r);
    if (r.IsLoop) loopRewards.push(r);
  });

  return (round, instantClearRound) => {
    const roundTotal: Record<string, number> = {};
    // PairMatch rewards (defined in round 0) come with every matched pair, so they scale with the pairs per rarity
    (rewardsByRound[0] || []).forEach((reward) => {
      if (reward.ConcentrationRewardTypeStr !== 'PairMatch') return;
      const pairCount = deckRarityCounts[reward.Rarity] || 0;
      if (pairCount <= 0) return;
      reward.RewardParcelId.forEach((pid, idx) => {
        const key = `${reward.RewardParcelTypeStr[idx]}_${pid}`;
        roundTotal[key] = (roundTotal[key] || 0) + reward.RewardParcelAmount[idx] * pairCount;
      });
    });

    // RoundRenewal rewards for finishing the round; rounds without data (the loop section) use the last clear round or loop data
    const effectiveRound = round >= instantClearRound ? instantClearRound : round;
    let renewalRewards = rewardsByRound[effectiveRound];
    if (!renewalRewards || renewalRewards.length === 0) renewalRewards = rewardsByRound[instantClearRound] || loopRewards;
    renewalRewards?.forEach((reward) => {
      if (reward.ConcentrationRewardTypeStr !== 'RoundRenewal') return;
      reward.RewardParcelId.forEach((pid, idx) => {
        const key = `${reward.RewardParcelTypeStr[idx]}_${pid}`;
        roundTotal[key] = (roundTotal[key] || 0) + reward.RewardParcelAmount[idx];
      });
    });
    return roundTotal;
  };
}

/** Cost and rewards of `targetClears` rounds from `startRound`, at the given average flips per round. */
export function computeCardMatchResult(
  concentrationData: ConcentrationData,
  startRound: number,
  targetClears: number,
  flips: { avgFlips: number; stdFlips?: number },
  roundReward: (round: number, instantClearRound: number) => Record<string, number> = buildCardMatchRoundReward(concentrationData),
): CardMatchResult {
  const info = concentrationData.info[0];
  const costKey = `Item_${info.CostGoods.ConsumeParcelId[0]}`;
  const instantClearRound = info.InstantClearRound || 10;
  const totalRewards: Record<string, number> = {};
  for (let i = 0; i < targetClears; i++) {
    for (const [key, amount] of Object.entries(roundReward(startRound + i, instantClearRound))) totalRewards[key] = (totalRewards[key] || 0) + amount;
  }
  return {
    totalCosts: { [costKey]: flips.avgFlips * targetClears * info.CostGoods.ConsumeParcelAmount[0] },
    totalRewards,
    avgFlipsPerRound: flips.avgFlips,
    stdFlipsPerRound: flips.stdFlips,
    targetClears,
  };
}

/** Precomputed average flips per round, or null when the bundle has none. */
export function precomputedCardMatchFlips(concentrationData: ConcentrationData, bundle: SimBundle | undefined): { avgFlips: number; stdFlips: number } | null {
  const entry = findPrecomputed(cardMatchFlipsSim, { maxOpenCount: concentrationData.info[0].MaxCardOpenCount }, bundle);
  return entry ? { avgFlips: entry.output.avg, stdFlips: entry.output.stdDev } : null;
}
