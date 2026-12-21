// Every planner source of one event, computed from the saved plan so the totals do not depend on which tab is open.
import { useEffect, useMemo, useState } from 'react';
import type { EventData, StudentData } from '~/types/plannerData';
import type { TotalBonusMap } from '~/features/event-planner/types';
import type { AcquiredItemsInput } from '~/features/event-planner/logic/acquiredItems';
import { usePlanForEvent } from '~/store/planner/useEventPlanStore';
import { useGlobalStore } from '~/store/planner/useGlobalStore';
import { useEventSettings } from '~/features/event-planner/useSettingsStore';
import { useSimBundle } from '~/features/event-planner/sim/cachedSim';
import { cardShopRatesSim, diceRaceArgs, diceRaceSim, findPrecomputed, fortuneGachaSim, simKey } from '~/features/event-planner/sim/simDefs';
import { calculatedGrowthNeeds } from '~/utils/calculatedGrowthNeeds';
import { computeFarmingResult, computeMissionResult, computeTotalRewardResult, type PlannerStage } from '~/features/event-planner/logic/planSources/goals';
import {
  computeBoxGachaResult,
  computeCcgResult,
  computeClueSearchResult,
  computeCustomGameResult,
  computeFieldEventResult,
  computeJankenResult,
  computeTankResult,
} from '~/features/event-planner/logic/planSources/minigames';
import { computeIwrResult } from '~/features/event-planner/logic/planSources/interactiveWorldRaid';
import { computeRoadPuzzleResult, solveRoadPuzzleMaps } from '~/features/event-planner/logic/planSources/roadPuzzle';
import { buildRoundInfos } from '~/features/event-planner/logic/roadPuzzleSim';
import type { SolveResult } from '~/features/event-planner/logic/solveRoadPuzzle';
import {
  computeCardMatchResult,
  computeFortuneGachaResult,
  computeTreasureResult,
  getTreasureRoundArgs,
  getTreasureSettingsKey,
  hasTreasureCertainOpen,
  precomputedCardMatchFlips,
  precomputedTreasureStats,
} from '~/features/event-planner/logic/planSources/simMinigames';

/** Inputs of `computeAcquiredItems` except the ones only a tab reports (dream maker, defense) and the ones the page derives itself. */
export type EventPlanResults = Omit<AcquiredItemsInput, 'dreamMakerResult' | 'minigameDefenseResult' | 'locationState' | 'shopResult'>;

/**
 * Plan-derived sources are recomputed from the plan. Simulation sources apply the current plan to a simulation figure:
 * the one this device ran (kept in the settings store), else the precomputed one. Without a figure for the current
 * simulation settings the source is left out until its tab runs it. `pending` is set while a figure is still being
 * worked out (the precomputed bundle loading, the road puzzle solver), so the totals are not saved half-done.
 */
export function useEventPlanResults({
  eventId,
  eventData,
  allStudents,
  allStages,
  totalBonus,
}: {
  eventId: number;
  eventData: EventData;
  allStudents: StudentData;
  allStages: PlannerStage[];
  totalBonus: TotalBonusMap;
}): { results: EventPlanResults; pending: boolean } {
  const plan = usePlanForEvent(eventId);
  const settings = useEventSettings(eventId);
  const simBundle = useSimBundle(eventId);
  const growthPlans = useGlobalStore((s) => s.growthPlans);

  // --- Goals ---
  const farmingResult = useMemo(
    () => (eventData.currency && eventData.stage ? computeFarmingResult(eventData, allStages, plan.runCounts, plan.firstClears, totalBonus) : null),
    [eventData, allStages, plan.runCounts, plan.firstClears, totalBonus],
  );
  const missionResult = useMemo(() => (eventData.mission ? computeMissionResult(eventData, plan.completedMissions, plan.durationDays) : null), [eventData, plan.completedMissions, plan.durationDays]);
  const totalRewardResult = useMemo(
    () => computeTotalRewardResult(eventData, plan.totalRewardCurrentAmount ?? 0, plan.totalRewardTargetAmount ?? 0),
    [eventData, plan.totalRewardCurrentAmount, plan.totalRewardTargetAmount],
  );
  const studentGrowthNeeds = useMemo(
    () =>
      calculatedGrowthNeeds(
        growthPlans.filter((p) => p.includedInEvents.includes(eventId)),
        allStudents,
      ),
    [growthPlans, eventId, allStudents],
  );

  // --- Minigames whose figures follow from the plan alone ---
  const missionStatus = useMemo(() => plan.minigameMissionStatus ?? {}, [plan.minigameMissionStatus]);
  const boxGachaResult = useMemo(
    () => (eventData.box_gacha ? computeBoxGachaResult(eventData.box_gacha, plan.boxGachaStartBox, plan.boxGachaEndBox) : null),
    [eventData.box_gacha, plan.boxGachaStartBox, plan.boxGachaEndBox],
  );
  // usePlanForEvent fills missing lists with fresh arrays on every render; the raw plan values keep the memos stable
  const { customGameRewards, customGameOneTimeRewards, minigameCCGConfig } = plan.plan;
  const customGameResult = useMemo(
    () => computeCustomGameResult(plan.customGameCost, customGameRewards ?? [], customGameOneTimeRewards ?? [], plan.customGamePlays),
    [plan.customGameCost, customGameRewards, customGameOneTimeRewards, plan.customGamePlays],
  );
  // A missing run list plans nothing (the tab's default single run has a count of 0)
  const minigameCCGResult = useMemo(() => (eventData.minigame_ccg ? computeCcgResult(eventData, minigameCCGConfig ?? [], missionStatus) : null), [eventData, minigameCCGConfig, missionStatus]);
  const minigameJankenResult = useMemo(() => {
    if (!eventData.minigame_janken) return null;
    const { cost, rewards } = computeJankenResult(eventData, plan.minigameJankenConfig, missionStatus);
    return { cost, rewards };
  }, [eventData, plan.minigameJankenConfig, missionStatus]);
  const minigameTankResult = useMemo(
    () => (eventData.minigame_tank ? computeTankResult(eventData, plan.minigameTankConfig, missionStatus) : null),
    [eventData, plan.minigameTankConfig, missionStatus],
  );
  const fieldEventResult = useMemo(
    () => (eventData.field && eventData.currency ? computeFieldEventResult(eventData, eventId, plan.fieldEventConfig) : null),
    [eventData, eventId, plan.fieldEventConfig],
  );
  const clueSearchResult = useMemo(() => (eventData.clue ? computeClueSearchResult(eventData, plan.clueSearchConfig) : null), [eventData, plan.clueSearchConfig]);
  const interactiveWorldRaidResult = useMemo(() => computeIwrResult(eventData, plan.interactiveWorldRaidConfig), [eventData, plan.interactiveWorldRaidConfig]);

  // --- Road puzzle: deterministic, but the map solver runs after mount so it never blocks the first render ---
  const roadPuzzleData = eventData.minigame_road_puzzle;
  const roundInfos = useMemo(() => (roadPuzzleData ? buildRoundInfos(roadPuzzleData) : null), [roadPuzzleData]);
  const [solved, setSolved] = useState<{ roundInfos: ReturnType<typeof buildRoundInfos>; results: Record<string, SolveResult> } | null>(null);
  useEffect(() => {
    if (roundInfos) setSolved({ roundInfos, results: solveRoadPuzzleMaps(roundInfos) });
  }, [roundInfos]);
  const roadPuzzleResult = useMemo(() => {
    if (!roadPuzzleData || !roundInfos) return null;
    if (solved?.roundInfos !== roundInfos) return null;
    return computeRoadPuzzleResult(roadPuzzleData, roundInfos, plan.roadPuzzleConfig, solved.results);
  }, [roadPuzzleData, roundInfos, solved, plan.roadPuzzleConfig]);

  // --- Simulation sources ---
  const treasureResult = useMemo(() => {
    const treasureData = eventData.treasure;
    if (!treasureData) return null;
    if (plan.treasureFinalTotalRounds < plan.treasureStartRound) return null;
    const mode = hasTreasureCertainOpen(treasureData) ? settings.treasureCertainOpenMode : 'none';
    const roundArgs = getTreasureRoundArgs(treasureData, plan.treasureSimConfig, mode);
    const stats = settings.treasureSimResults[getTreasureSettingsKey(roundArgs)] ?? precomputedTreasureStats(roundArgs, simBundle);
    if (!stats) return null;
    return computeTreasureResult(treasureData, plan.treasureSimConfig.goal, stats, plan.treasureStartRound, plan.treasureFinalTotalRounds);
  }, [eventData.treasure, plan.treasureSimConfig, plan.treasureStartRound, plan.treasureFinalTotalRounds, settings.treasureCertainOpenMode, settings.treasureSimResults, simBundle]);

  const fortuneGachaResult = useMemo(() => {
    const gacha = eventData.fortune_gacha;
    if (!gacha) return null;
    if (plan.fortuneGachaFinalPulls <= 0) return null;
    const args = { gacha };
    const rates = (settings.fortuneGachaRatesKey === simKey(fortuneGachaSim, args) ? settings.fortuneGachaAvgRates : null) ?? findPrecomputed(fortuneGachaSim, args, simBundle)?.output;
    if (!rates) return null;
    return computeFortuneGachaResult(gacha, rates, plan.fortuneGachaFinalPulls);
  }, [eventData.fortune_gacha, plan.fortuneGachaFinalPulls, settings.fortuneGachaRatesKey, settings.fortuneGachaAvgRates, simBundle]);

  const diceRaceResult = useMemo(() => {
    const { currency, dice_race } = eventData;
    if (!currency || !dice_race) return null;
    const args = diceRaceArgs({ ...eventData, currency, dice_race }, plan.diceRaceSimConfig);
    const inMemory = settings.diceRaceSimResult;
    if (inMemory && inMemory.inputKey === simKey(diceRaceSim, args)) return { cost: inMemory.avgCost, rewards: inMemory.avgRewards };
    const precomputed = findPrecomputed(diceRaceSim, args, simBundle)?.output;
    if (precomputed) return { cost: precomputed.avgCost, rewards: precomputed.avgRewards };
    return null;
  }, [eventData, plan.diceRaceSimConfig, settings.diceRaceSimResult, simBundle]);

  const cardMatchResult = useMemo(() => {
    const concentration = eventData.concentration;
    if (!concentration || !eventData.currency) return null;
    // Flips per round depend only on the deck, so a run of the tab serves any start round and clear count
    const ran = settings.cardMatchDisplayResult;
    const flips = ran ? { avgFlips: ran.avgFlipsPerRound, stdFlips: ran.stdFlipsPerRound } : precomputedCardMatchFlips(concentration, simBundle);
    if (!flips) return null;
    return computeCardMatchResult(concentration, plan.cardMatchSimConfig.startRound, plan.cardMatchSimConfig.targetClears, flips);
  }, [eventData.concentration, eventData.currency, settings.cardMatchDisplayResult, plan.cardMatchSimConfig, simBundle]);

  // Card shop rates: a run of the tab under the planned strategy, else the precomputed ones for it
  const cardShopRates = useMemo(() => {
    if (!eventData.season.EventContentTypeStr.includes('CardShop') || plan.finalCardFlips <= 0) return null;
    if (settings.cardShopRatesStrategy === plan.cardShopConfig.strategy && settings.cardShopRates) return settings.cardShopRates;
    return findPrecomputed(cardShopRatesSim, { cardShop: eventData.card_shop ?? [], strategy: plan.cardShopConfig.strategy }, simBundle)?.output ?? null;
  }, [eventData.season.EventContentTypeStr, eventData.card_shop, plan.finalCardFlips, plan.cardShopConfig.strategy, settings.cardShopRates, settings.cardShopRatesStrategy, simBundle]);

  // One object per change of any source, so the page's totals memo does not recompute on every render
  const finalCardFlips = plan.finalCardFlips;
  const results = useMemo(
    () => ({
      finalCardFlips,
      cardShopRates,
      treasureResult,
      boxGachaResult,
      customGameResult,
      farmingResult,
      fortuneGachaResult,
      totalRewardResult,
      missionResult,
      diceRaceResult,
      minigameCCGResult,
      cardMatchResult,
      studentGrowthNeeds,
      clueSearchResult,
      fieldEventResult,
      interactiveWorldRaidResult,
      roadPuzzleResult,
      minigameJankenResult,
      minigameTankResult,
    }),
    [
      finalCardFlips,
      cardShopRates,
      treasureResult,
      boxGachaResult,
      customGameResult,
      farmingResult,
      fortuneGachaResult,
      totalRewardResult,
      missionResult,
      diceRaceResult,
      minigameCCGResult,
      cardMatchResult,
      studentGrowthNeeds,
      clueSearchResult,
      fieldEventResult,
      interactiveWorldRaidResult,
      roadPuzzleResult,
      minigameJankenResult,
      minigameTankResult,
    ],
  );
  const pending = simBundle === undefined || (roundInfos !== null && solved?.roundInfos !== roundInfos);
  return { results, pending };
}
