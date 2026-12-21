// Pure results of the goal and farming tabs, computed from the saved plan so they never depend on which tab is open.
import type { EventData, Stage } from '~/types/plannerData';
import type { FarmingResult } from '~/features/event-planner/components/FarmingPlannerTypes';
import type { MissionResult, TotalBonusMap, TotalRewardResult } from '~/features/event-planner/types';
import { applyRepeatableEventBonus } from '~/features/event-planner/logic/eventBonus';

export type PlannerStage = Stage & { type: 'stage' | 'story' | 'challenge' };

/** Expected drops and AP of the planned stage runs and first clears. */
export function computeFarmingResult(
  eventData: EventData,
  allStages: PlannerStage[],
  runCounts: Record<number, number> | undefined,
  firstClears: Record<number, boolean> | undefined,
  totalBonus: TotalBonusMap,
): FarmingResult {
  const totalItems: FarmingResult['totalItems'] = {};
  let totalApUsed = 0;
  if (!eventData.currency) return { totalItems, totalApUsed };
  const eventItemIds = eventData.currency.map((c) => c.ItemUniqueId);
  allStages.forEach((stage) => {
    const runs = runCounts?.[stage.Id] || 0;
    const isFirstClearedInCalc = firstClears?.[stage.Id];
    if (runs > 0) totalApUsed += runs * stage.StageEnterCostAmount;
    if (stage.type === 'stage' && isFirstClearedInCalc && runs === 0) totalApUsed += stage.StageEnterCostAmount;
    stage.EventContentStageReward.forEach((reward) => {
      const key = `${reward.RewardParcelTypeStr}_${reward.RewardId}`;
      let amount = 0;
      let isBonusApplied = false;
      const baseAmountPerRun = reward.RewardAmount * (reward.RewardProb / 10000);
      if (['Event', 'Default', 'Rare'].includes(reward.RewardTagStr) && runs > 0) {
        if (eventItemIds.includes(reward.RewardId) && stage.type == 'stage') {
          const bonusPercent = totalBonus[reward.RewardId] || 0;
          amount += applyRepeatableEventBonus(baseAmountPerRun, bonusPercent) * runs;
          isBonusApplied = true;
        } else {
          amount += baseAmountPerRun * runs;
        }
      }
      if (!['Event', 'Default', 'Rare'].includes(reward.RewardTagStr)) {
        if ((stage.type === 'stage' && isFirstClearedInCalc) || (stage.type !== 'stage' && runs > 0)) {
          amount += reward.RewardAmount * (reward.RewardProb / 10000);
        }
      }
      if (amount > 0) {
        totalItems[key] = {
          amount: (totalItems[key]?.amount || 0) + amount,
          isBonusApplied: totalItems[key]?.isBonusApplied || isBonusApplied,
        };
      }
    });
  });
  return { totalItems, totalApUsed: Math.round(totalApUsed) };
}

export type MissionType = 'DailyMission' | 'Achievement';

/** Daily missions repeat every day of the event; an EventFixed mission counts as daily when it only depends on daily ones. */
export function getMissionTypes(missionData: NonNullable<EventData['mission']>): Record<number, MissionType> {
  const types: Record<number, MissionType> = {};
  missionData.forEach((mission) => {
    if (mission.CategoryStr === 'Daily') {
      types[mission.Id] = 'DailyMission';
    } else if (mission.CategoryStr === 'EventAchievement') {
      types[mission.Id] = 'Achievement';
    } else if (mission.CategoryStr === 'EventFixed') {
      const dependencies = mission.CompleteConditionParameter.filter((p) => Number(p) > 20000);
      if (dependencies.length > 0 && dependencies.every((depId) => missionData.find((m) => m.Id === depId)?.CategoryStr === 'Daily')) {
        types[mission.Id] = 'DailyMission';
      } else {
        types[mission.Id] = 'Achievement';
      }
    } else {
      types[mission.Id] = 'Achievement';
    }
  });
  return types;
}

/** Rewards of the completed missions; daily ones count once per event day. */
export function computeMissionResult(eventData: EventData, completedMissions: number[] | undefined, durationDays: number | undefined): MissionResult {
  const missionData = eventData.mission || [];
  const missionTypes = getMissionTypes(missionData);
  const rewards: Record<string, number> = {};
  completedMissions?.forEach((missionId) => {
    const mission = missionData.find((m) => m.Id === missionId);
    if (!mission) return;
    const multiplier = missionTypes[missionId] === 'DailyMission' ? durationDays || 0 : 1;
    mission.MissionRewardParcelId.forEach((rewardId, index) => {
      const key = `${mission.MissionRewardParcelTypeStr[index]}_${rewardId}`;
      rewards[key] = (rewards[key] || 0) + mission.MissionRewardAmount[index] * multiplier;
    });
  });
  return { rewards };
}

/** The point item that cumulative rewards are counted in. */
export const getTotalRewardItemId = (eventData: EventData): number | undefined => eventData.currency?.filter((v) => v.EventContentItemType == 0)[0]?.ItemUniqueId;

/** Cumulative rewards newly reached between the current and target point totals. */
export function getClaimedTotalRewardIds(eventData: EventData, currentAmount: number, targetAmount: number): Set<number> {
  const ids = new Set<number>();
  for (const reward of eventData.total_reward ?? []) {
    if (reward.RequiredEventItemAmount > currentAmount && reward.RequiredEventItemAmount <= targetAmount) ids.add(reward.Id);
  }
  return ids;
}

/** Rewards of the cumulative-point goal and the points still needed for it; null when there is neither. */
export function computeTotalRewardResult(eventData: EventData, currentAmount: number, targetAmount: number): TotalRewardResult | null {
  const totalRewardData = eventData.total_reward;
  if (!totalRewardData) return null;
  const rewards: Record<string, number> = {};
  getClaimedTotalRewardIds(eventData, currentAmount, targetAmount).forEach((rewardId) => {
    const rewardInfo = totalRewardData.find((r) => r.Id === rewardId);
    rewardInfo?.RewardParcelId.forEach((id, index) => {
      const key = `${rewardInfo.RewardParcelTypeStr[index]}_${id}`;
      rewards[key] = (rewards[key] || 0) + rewardInfo.RewardParcelAmount[index];
    });
  });
  const requiredItemId = getTotalRewardItemId(eventData);
  const neededAmount = targetAmount - currentAmount;
  const cost = neededAmount > 0 && requiredItemId ? { key: `Item_${requiredItemId}`, amount: neededAmount } : null;
  return Object.keys(rewards).length > 0 || cost ? { rewards, cost } : null;
}
