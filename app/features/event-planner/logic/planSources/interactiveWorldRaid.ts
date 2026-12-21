// Pure ticket and reward figures of the interactive world raid, shared by its tab and the event totals.
import type { EventData, InteractiveWorldRaidStage, StageReward, WorldRaidStageReward } from '~/types/plannerData';
import type { InteractiveWorldRaidConfig, InteractiveWorldRaidResult } from '~/types/minigame/interactiveWorldRaid';

export const IWR_DIFFS = [1, 2, 3, 4] as const;
// Boss groups shown in each phase tab
export const PHASE_BOSS_IDS: number[][] = [
  [8540000], // Binah
  [], // JEHOVAH ELOHIM
  [8540100, 8540200, 8540300, 8540400, 8540500, 8540600], // Hesed ~ Hokma
  [8540700], // Yesod
  [], // Da'at
  [8540800], // Malkuth
  [8540900], // Malkuth Phase 2
  [8541000], // Deca
  [8541100], // Deca Ending
];
// Ticket shop (0..2) that each phase's battles draw from
export const PHASE_TO_SHOP_IDX = [0, 0, 1, 1, 2, 2, 2, 2, 2];
// Daily maximum based on 1 ticket per 30 mins, up to 40 for natural recharge
export const FREE_TICKETS_PER_DAY = 40;
const DEFAULT_PYRO_PRICES = [5, 10, 15, 25, 35, 45];

type IwrData = NonNullable<EventData['interactive_world_raid']>;

/** Pyroxene cost of buying `count` tickets in one day; the price rises every 10 tickets. */
export function calcPyroCost(count: number, prices: number[]): number {
  let cost = 0;
  let rem = count;
  for (const p of prices) {
    const n = Math.min(rem, 10);
    cost += n * p;
    rem -= n;
    if (rem <= 0) break;
  }
  return cost;
}

export function sumRewards(rewardMap: Record<string, WorldRaidStageReward[]>, groupId: number, multiplier: number, acc: Record<string, number>) {
  if (!groupId) return;
  const list = rewardMap[String(groupId)];
  if (!list) return;
  for (const r of list) {
    if (r.ClearStageRewardProb <= 0) continue;
    const key = `${r.ClearStageRewardParcelTypeStr}_${r.ClearStageRewardParcelUniqueId}`;
    acc[key] = (acc[key] ?? 0) + (r.ClearStageRewardProb / 10000) * r.ClearStageRewardAmount * multiplier;
  }
}

export function sumEventStageRewards(rewards: StageReward[], acc: Record<string, number>) {
  for (const r of rewards) {
    if (r.RewardProb <= 0) continue;
    const key = `${r.RewardParcelTypeStr}_${r.RewardId}`;
    acc[key] = (acc[key] ?? 0) + (r.RewardProb / 10000) * r.RewardAmount;
  }
}

export const getIwrShopPhases = (eventData: EventData) => eventData.shop?.['13'] ?? [];

/** Stages per boss group and difficulty (0 = story). */
export function getIwrStagesByBossAndDiff(iwrData: IwrData | undefined): Record<number, Record<number, InteractiveWorldRaidStage>> {
  if (!iwrData) return {};
  const r: Record<number, Record<number, InteractiveWorldRaidStage>> = {};
  for (const s of Object.values(iwrData.interactive_world_raid_stage)) {
    if (!r[s.WorldRaidBossGroupId]) r[s.WorldRaidBossGroupId] = {};
    r[s.WorldRaidBossGroupId][s.WorldRaidDifficulty] = s;
  }
  return r;
}

/** Tickets the planned runs need, per ticket shop. */
export function computeIwrTicketsNeeded(config: InteractiveWorldRaidConfig, stagesByBossAndDiff: Record<number, Record<number, InteractiveWorldRaidStage>>): number[] {
  const byShop = [0, 0, 0];
  for (const bc of config.bossConfigs) {
    const phaseIdx = PHASE_BOSS_IDS.findIndex((ids) => ids.includes(bc.bossGroupId));
    if (phaseIdx < 0) continue;
    const shopIdx = PHASE_TO_SHOP_IDX[phaseIdx];
    for (const diff of IWR_DIFFS) {
      const count = bc.diffRunCounts?.[String(diff)] ?? 0;
      if (count <= 0) continue;
      const extra = bc.diffExtraParties?.[String(diff)] ?? 0;
      const stage = stagesByBossAndDiff[bc.bossGroupId]?.[diff];
      if (stage) byShop[shopIdx] += (stage.RaidEnterAmount + extra * stage.ReEnterAmount) * count;
    }
  }
  return byShop;
}

/** Free and bought tickets and their pyroxene cost, per ticket shop. */
export function computeIwrTicketSupply(config: InteractiveWorldRaidConfig, shopPhases: ReturnType<typeof getIwrShopPhases>) {
  const periodDays = config.ticketPeriodDays ?? [0, 0, 0];
  const dailyPurchase = config.ticketDailyPurchase ?? [0, 0, 0];
  const pyroPerPhase = periodDays.map((d, i) => d * calcPyroCost(dailyPurchase[i], shopPhases[i]?.Goods?.[0]?.ConsumeExtraAmount ?? DEFAULT_PYRO_PRICES));
  return {
    periodDays,
    dailyPurchase,
    freeTicketsByShopIdx: periodDays.map((d) => d * FREE_TICKETS_PER_DAY),
    boughtTicketsByShopIdx: periodDays.map((d, i) => d * dailyPurchase[i]),
    totalAvailableByShopIdx: periodDays.map((d, i) => d * (FREE_TICKETS_PER_DAY + dailyPurchase[i])),
    pyroPerPhase,
    totalPyros: pyroPerPhase.reduce((s, n) => s + n, 0),
  };
}

const ticketKey = (shopPhases: ReturnType<typeof getIwrShopPhases>, i: number) => {
  const goods = shopPhases[i]?.Goods?.[0];
  return `${goods?.ParcelTypeStr?.[0] ?? 'Currency'}_${String(goods?.ParcelId?.[0] ?? 19 + i)}`;
};

/** Battle, story and event-story rewards plus the tickets acquired. */
export function computeIwrTotalRewards(
  eventData: EventData,
  config: InteractiveWorldRaidConfig,
  stagesByBossAndDiff: Record<number, Record<number, InteractiveWorldRaidStage>>,
  totalAvailableByShopIdx: number[],
  shopPhases: ReturnType<typeof getIwrShopPhases>,
): Record<string, number> {
  const iwrData = eventData.interactive_world_raid;
  if (!iwrData) return {};
  const acc: Record<string, number> = {};
  const eventStoryCleared = config.eventStoryCleared ?? [false, false];

  for (const bc of config.bossConfigs) {
    for (const diff of IWR_DIFFS) {
      const count = bc.diffRunCounts?.[String(diff)] ?? 0;
      if (count <= 0) continue;
      const extra = bc.diffExtraParties?.[String(diff)] ?? 0;
      const stage = stagesByBossAndDiff[bc.bossGroupId]?.[diff];
      if (stage) {
        // Every party gets the battle-end reward; the kill reward comes once per run
        sumRewards(iwrData.world_raid_stage_reward, stage.RaidBattleEndRewardGroupId, count * (1 + extra), acc);
        sumRewards(iwrData.world_raid_stage_reward, stage.RaidRewardGroupId, count, acc);
      }
    }
    if (bc.storyCleared) {
      const s = stagesByBossAndDiff[bc.bossGroupId]?.[0];
      if (s) sumRewards(iwrData.world_raid_stage_reward, s.RaidRewardGroupId, 1, acc);
    }
  }

  // Event story rewards
  (eventData.stage?.story ?? []).forEach((s, i) => {
    if (eventStoryCleared[i]) sumEventStageRewards(s.EventContentStageReward, acc);
  });

  // Total available tickets acquired (Auto-recharge + Purchase)
  for (let i = 0; i < 3; i++) {
    const totalAvailable = totalAvailableByShopIdx[i] ?? 0;
    if (totalAvailable > 0) {
      const key = ticketKey(shopPhases, i);
      acc[key] = (acc[key] ?? 0) + totalAvailable;
    }
  }
  return acc;
}

export function computeIwrResult(eventData: EventData, config: InteractiveWorldRaidConfig): InteractiveWorldRaidResult | null {
  const iwrData = eventData.interactive_world_raid;
  if (!iwrData) return null;
  const shopPhases = getIwrShopPhases(eventData);
  const stagesByBossAndDiff = getIwrStagesByBossAndDiff(iwrData);
  const ticketsNeededByShopIdx = computeIwrTicketsNeeded(config, stagesByBossAndDiff);
  const { totalAvailableByShopIdx, totalPyros } = computeIwrTicketSupply(config, shopPhases);
  const rewards = computeIwrTotalRewards(eventData, config, stagesByBossAndDiff, totalAvailableByShopIdx, shopPhases);
  const cost: Record<string, number> = {};
  // Ticket consumption from runs
  for (let i = 0; i < 3; i++) {
    const needed = ticketsNeededByShopIdx[i] ?? 0;
    if (needed > 0) {
      const key = ticketKey(shopPhases, i);
      cost[key] = (cost[key] ?? 0) + needed;
    }
  }
  // Pyroxene consumption
  if (totalPyros > 0) cost['Currency_4'] = (cost['Currency_4'] ?? 0) + totalPyros;
  return { cost, rewards };
}
