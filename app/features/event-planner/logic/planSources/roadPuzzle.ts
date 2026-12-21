// Pure road puzzle plan figures: which rounds the plan covers and the tiles and rewards they take.
import type { EventData } from '~/types/plannerData';
import type { RoadPuzzleConfig, RoadPuzzleResult } from '~/types/minigame/roadPuzzle';
import { ROAD_PUZZLE_MAPS } from '~/data/roadPuzzleMaps';
import { solveRoadPuzzle, type SolveResult } from '~/features/event-planner/logic/solveRoadPuzzle';
import type { RoundInfo } from '~/features/event-planner/logic/roadPuzzleSim';

type RoadPuzzleData = NonNullable<EventData['minigame_road_puzzle']>;

// Shortest solutions per map name; the maps are static, so one solve serves every planner and reload-free revisit.
const solvedMaps = new Map<string, SolveResult>();

/** Shortest solution of every known map in the rounds. */
export function solveRoadPuzzleMaps(roundInfos: RoundInfo[]): Record<string, SolveResult> {
  const results: Record<string, SolveResult> = {};
  for (const roundInfo of roundInfos) {
    for (const m of roundInfo.maps) {
      const mapData = ROAD_PUZZLE_MAPS[m.name];
      if (!mapData) continue;
      let solved = solvedMaps.get(m.name);
      if (!solved) {
        solved = solveRoadPuzzle(mapData.grid, mapData.rowOffset, undefined, mapData.goalEntry, mapData.startEntry);
        solvedMaps.set(m.name, solved);
      }
      results[m.name] = solved;
    }
  }
  return results;
}

/** Cost goods consumed per rail placed. */
export function getRoadPuzzleCostGoods(roadPuzzleData: RoadPuzzleData) {
  const info = roadPuzzleData.info?.[0];
  if (!info?.CostGoods) return null;
  return { parcelId: info.CostGoods.ConsumeParcelId[0], parcelAmount: info.CostGoods.ConsumeParcelAmount[0], parcelTypeStr: info.CostGoods.ConsumeParcelTypeStr[0] };
}

/** Rail set rewards given once per round. */
export function getRoadPuzzleRailSetRewards(roadPuzzleData: RoadPuzzleData): Record<string, number> {
  const rewards: Record<string, number> = {};
  const rewardItems = roadPuzzleData.rail_set_reward ?? [];
  for (const rewardId of roadPuzzleData.info?.map((i) => i.RailSetRewardId) ?? []) {
    const reward = rewardItems.find((r) => r.UniqueId === rewardId);
    reward?.RewardParcelId.forEach((id, idx) => {
      const key = `${reward.RewardParcelTypeStr[idx]}_${id}`;
      rewards[key] = (rewards[key] ?? 0) + reward.RewardParcelAmount[idx];
    });
  }
  return rewards;
}

/**
 * The planned stage range as game rounds. Stages 1..lastNonLoopRound are the one-time rounds, later stages are loop
 * iterations.
 */
export function getRoadPuzzleSelection(roundInfos: RoundInfo[], config: RoadPuzzleConfig) {
  const nonLoopRounds = roundInfos.filter((r) => !r.isLoop);
  const lastNonLoopRound = nonLoopRounds.length > 0 ? Math.max(...nonLoopRounds.map((r) => r.round)) : roundInfos.length;
  const loopRound = roundInfos.find((r) => r.isLoop) ?? null;
  const startStage = Math.max(1, config.startStage ?? 1);
  const effectiveEndStage = (config.endStage ?? 0) <= 0 ? lastNonLoopRound : config.endStage;
  const loopCount = Math.max(0, effectiveEndStage - lastNonLoopRound);
  const includesLoop = loopRound != null && loopCount > 0;
  const nonLoop = nonLoopRounds.filter((r) => r.round >= startStage && r.round <= Math.min(effectiveEndStage, lastNonLoopRound));
  const selectedRounds = includesLoop && loopRound ? [...nonLoop, loopRound] : nonLoop;
  return { lastNonLoopRound, loopRound, startStage, effectiveEndStage, loopCount, includesLoop, selectedRounds };
}

/** Rails and rewards of the planned rounds, using each map's shortest solution. */
export function computeRoadPuzzleResult(roadPuzzleData: RoadPuzzleData, roundInfos: RoundInfo[], config: RoadPuzzleConfig, autoSolveResults: Record<string, SolveResult>): RoadPuzzleResult {
  const { selectedRounds, loopCount } = getRoadPuzzleSelection(roundInfos, config);
  const costGoodsInfo = getRoadPuzzleCostGoods(roadPuzzleData);
  const railSetRewards = getRoadPuzzleRailSetRewards(roadPuzzleData);
  const cost: Record<string, number> = {};
  const rewards: Record<string, number> = {};

  // Total tiles across the planned plays, averaged over each round's solvable maps
  let totalTiles = 0;
  for (const roundInfo of selectedRounds) {
    const mapsWithData = roundInfo.maps.filter((m) => autoSolveResults[m.name]?.found);
    if (mapsWithData.length === 0) continue;
    const plays = roundInfo.isLoop ? loopCount : 1;
    totalTiles += (mapsWithData.reduce((s, m) => s + (autoSolveResults[m.name]?.minTiles ?? 0), 0) / mapsWithData.length) * plays;
  }
  if (costGoodsInfo && totalTiles > 0) cost[`${costGoodsInfo.parcelTypeStr}_${costGoodsInfo.parcelId}`] = Math.ceil(totalTiles * costGoodsInfo.parcelAmount);

  for (const roundInfo of selectedRounds) {
    const multiplier = roundInfo.isLoop ? loopCount : 1;
    // Main reward
    const reward = roundInfo.reward;
    reward?.parcelId.forEach((id, idx) => {
      const key = `${reward.parcelTypeStr[idx]}_${id}`;
      rewards[key] = (rewards[key] ?? 0) + reward.parcelAmount[idx] * multiplier;
    });
    // Additional rewards
    for (const addReward of roundInfo.additionalRewards) {
      addReward.parcelId.forEach((id, idx) => {
        const key = `${addReward.parcelTypeStr[idx]}_${id}`;
        rewards[key] = (rewards[key] ?? 0) + addReward.parcelAmount[idx] * multiplier;
      });
    }
    // Rail set rewards (one per round)
    for (const [key, amount] of Object.entries(railSetRewards)) rewards[key] = (rewards[key] ?? 0) + amount * multiplier;
  }
  return { cost, rewards };
}
