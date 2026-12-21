// Pure results of the minigame tabs whose inputs are all in the saved plan.
import type { EventData, MinigameJankenStage, MinigameTankCharacter } from '~/types/plannerData';
import type { BoxGachaResult } from '~/types/minigame/boxGacha';
import type { CustomGameItem, CustomGameResult } from '~/types/minigame/customGame';
import type { CcgRunInput, MinigameCCGResult } from '~/types/minigame/ccg';
import type { JankenConfig, MinigameJankenResult } from '~/types/minigame/janken';
import type { MinigameTankResult, TankConfig } from '~/types/minigame/tank';
import { getStageCost, type FieldEventConfig, type FieldEventResult } from '~/types/minigame/fieldEvent';
import type { ClueSearchConfig, ClueSearchResult } from '~/types/minigame/clueSearch';
import { getClueSearchCostModel, searchesForFragments } from '~/features/event-planner/logic/clueSearch';

type MissionStatus = Record<number, boolean>;

const addTo = (target: Record<string, number>, key: string, amount: number) => {
  target[key] = (target[key] || 0) + amount;
};

/** Rewards of the checked minigame missions. */
function addMissionRewards(eventData: EventData, missionStatus: MissionStatus, rewards: Record<string, number>) {
  (eventData.minigame_mission || []).forEach((mission) => {
    if (!missionStatus[mission.Id]) return;
    mission.MissionRewardParcelId.forEach((rid, idx) => addTo(rewards, `${mission.MissionRewardParcelTypeStr[idx]}_${rid}`, mission.MissionRewardAmount[idx]));
  });
}

// --- Box gacha ---

type BoxGachaData = NonNullable<EventData['box_gacha']>;

/** Cost and contents of every box (round). */
export function buildBoxContents(boxGachaData: BoxGachaData): Record<number, { cost: number; rewards: Record<string, number> }> {
  const contents: Record<number, { cost: number; rewards: Record<string, number> }> = {};
  const costPerDraw = boxGachaData.manage[0].Goods.ConsumeParcelAmount[0];
  for (const roundInfo of boxGachaData.manage) {
    const roundNum = roundInfo.Round;
    let totalItemsInBox = 0;
    const rewards: Record<string, number> = {};
    for (const item of boxGachaData.shop.filter((shopItem) => shopItem.Round === roundNum)) {
      totalItemsInBox += item.GroupElementAmount;
      const rewardInfo = item.Goods[0];
      addTo(rewards, `${rewardInfo.ParcelTypeStr[0]}_${rewardInfo.ParcelId[0]}`, rewardInfo.ParcelAmount[0] * item.GroupElementAmount);
    }
    contents[roundNum] = { cost: totalItemsInBox * costPerDraw, rewards };
  }
  return contents;
}

/** The round that repeats once the one-time boxes are done. */
export const getRepeatingBoxNum = (boxGachaData: BoxGachaData): number | undefined => boxGachaData.manage.find((m) => m.IsLoop)?.Round;

/** Cost and rewards of the planned box range (null when the range is empty). */
export function computeBoxGachaResult(boxGachaData: BoxGachaData, startBox: number, endBox: number): BoxGachaResult | null {
  const repeatingBoxNum = getRepeatingBoxNum(boxGachaData);
  if (endBox < startBox || repeatingBoxNum === undefined) return null;
  const boxContents = buildBoxContents(boxGachaData);
  const costInfo = boxGachaData.manage[0].Goods;
  let amount = 0;
  const rewards: Record<string, number> = {};
  for (let i = startBox; i <= endBox; i++) {
    const box = boxContents[Math.min(i, repeatingBoxNum)];
    amount += box.cost;
    for (const [key, reward] of Object.entries(box.rewards)) addTo(rewards, key, reward);
  }
  return { cost: { key: `${costInfo.ConsumeParcelTypeStr[0]}_${costInfo.ConsumeParcelId[0]}`, amount }, rewards };
}

// --- Custom exchange ---

export function computeCustomGameResult(cost: CustomGameItem | null, rewards: CustomGameItem[], oneTimeRewards: CustomGameItem[], plays: number): CustomGameResult | null {
  if (!cost || cost.amount <= 0 || plays < 0) return null;
  const totalRewards: Record<string, number> = {};
  if (plays > 0) {
    for (const reward of rewards) if (reward.amount > 0) addTo(totalRewards, `${reward.type}_${reward.id}`, reward.amount * plays);
  }
  for (const reward of oneTimeRewards) if (reward.amount > 0) addTo(totalRewards, `${reward.type}_${reward.id}`, reward.amount);
  return { cost: { key: `${cost.type}_${cost.id}`, amount: cost.amount * plays }, rewards: totalRewards };
}

// --- Card game (CCG) ---

export function getCcgEntry(eventData: EventData) {
  const gameInfo = eventData.minigame_ccg?.info?.[0];
  return { entryCost: gameInfo?.CostParcelAmount || 2000, entryItemId: gameInfo?.CostParcelId || 80650, entryItemTypeStr: gameInfo?.CostParcelTypeStr || 'Item' };
}

/** Rewards of the checked minigame missions. */
export function computeMinigameMissionRewards(eventData: EventData, missionStatus: MissionStatus): Record<string, number> {
  const rewards: Record<string, number> = {};
  addMissionRewards(eventData, missionStatus, rewards);
  return rewards;
}

/** Rewards, run count and entry cost of the planned card-game runs (missions excluded). */
export function computeCcgRunRewards(eventData: EventData, runInputs: CcgRunInput[]) {
  const rewardItems = eventData.minigame_ccg?.reward_item || [];
  const { entryCost } = getCcgEntry(eventData);
  const rewards: Record<string, number> = {};
  let totalRuns = 0;
  let totalCost = 0;
  runInputs.forEach((input) => {
    if (input.count <= 0) return;
    totalRuns += input.count;
    totalCost += input.count * entryCost;
    rewardItems.filter((r) => r.MinPoint <= input.stage).forEach((r) => addTo(rewards, `${r.RewardParcelTypeStr}_${r.RewardParcelId}`, r.RewardParcelAmount * input.count));
  });
  return { rewards, totalRuns, totalCost };
}

export function computeCcgResult(eventData: EventData, runInputs: CcgRunInput[], missionStatus: MissionStatus): MinigameCCGResult {
  const run = computeCcgRunRewards(eventData, runInputs);
  const rewards = { ...run.rewards };
  for (const [key, amount] of Object.entries(computeMinigameMissionRewards(eventData, missionStatus))) addTo(rewards, key, amount);
  const { entryItemId, entryItemTypeStr } = getCcgEntry(eventData);
  return { cost: { [`${entryItemTypeStr}_${entryItemId}`]: run.totalCost }, rewards };
}

// --- Rock-paper-scissors (janken) ---

export function groupJankenStages(eventData: EventData) {
  const story: MinigameJankenStage[] = [];
  const normal: MinigameJankenStage[] = [];
  let challenge: MinigameJankenStage | undefined;
  const stageMap = new Map<number, MinigameJankenStage>();
  (eventData.minigame_janken?.stage || []).forEach((s) => {
    stageMap.set(s.Id, s);
    if (s.JankenStageType === 1) story.push(s);
    else if (s.JankenStageType === 2) normal.push(s);
    else if (s.JankenStageType === 3) challenge = s;
  });
  return {
    storyStages: story.sort((a, b) => a.StageNumber - b.StageNumber),
    normalStages: normal.sort((a, b) => a.StageNumber - b.StageNumber),
    challengeStage: challenge,
    allStagesMap: stageMap,
  };
}

/** Challenge score tiers in ascending order of required score. */
export function getJankenChallengeLadder(eventData: EventData) {
  const rewardScore = eventData.minigame_janken?.reward_score?.[0];
  const rewardScoreItems = eventData.minigame_janken?.reward_score_item || [];
  if (!rewardScore) return [];
  return rewardScore.ScoreRewardId.map((id, idx) => ({
    id,
    requiredScore: rewardScore.StackedScore[idx],
    item: rewardScoreItems.find((r) => r.Id === id),
  })).sort((a, b) => a.requiredScore - b.requiredScore);
}

export function getJankenInfo(eventData: EventData) {
  const gameInfo = eventData.minigame_janken?.info?.[0];
  const entryItemTypeStr = gameInfo?.CostParcelTypeStr || 'Item';
  return {
    gameInfo,
    entryItemId: gameInfo?.CostParcelId || 0,
    entryItemTypeStr,
    equipItemId: gameInfo?.CostParcelEquipUpgradeId || 0,
    equipItemTypeStr: gameInfo?.CostParcelEquipUpgradeTypeStr || entryItemTypeStr,
    // Tier-up cost of tiers 2..5
    tierCosts: [gameInfo?.NeedItemAmountT2 ?? 0, gameInfo?.NeedItemAmountT3 ?? 0, gameInfo?.NeedItemAmountT4 ?? 0, gameInfo?.NeedItemAmountT5 ?? 0],
  };
}

export function computeJankenResult(eventData: EventData, config: JankenConfig, missionStatus: MissionStatus): MinigameJankenResult & { totalCost: number } {
  const { storyStages, normalStages, challengeStage } = groupJankenStages(eventData);
  const { entryItemId, entryItemTypeStr, equipItemId, equipItemTypeStr, tierCosts } = getJankenInfo(eventData);
  const cost: Record<string, number> = {};
  const rewards: Record<string, number> = {};
  let totalCost = 0;

  // Repeated runs: drops only
  [...normalStages, ...(challengeStage ? [challengeStage] : [])].forEach((stage) => {
    const runs = config.normalRunCounts[stage.Id] || 0;
    if (runs <= 0) return;
    totalCost += stage.StageEnterCostAmount * runs;
    (stage.EventContentStageReward || []).forEach((r) => {
      if (['Default', 'Rare'].includes(r.RewardTagStr)) addTo(rewards, `${r.RewardParcelTypeStr}_${r.RewardId}`, r.RewardAmount * (r.RewardProb / 10000) * runs);
    });
  });

  // First clears: one-time rewards plus the drops of that run
  [...storyStages, ...normalStages, ...(challengeStage ? [challengeStage] : [])].forEach((stage) => {
    if (!config.clearStatus[stage.Id]) return;
    totalCost += stage.StageEnterCostAmount;
    (stage.EventContentStageReward || []).forEach((r) => {
      const key = `${r.RewardParcelTypeStr}_${r.RewardId}`;
      if (['FirstClear', 'ThreeStar'].includes(r.RewardTagStr)) addTo(rewards, key, r.RewardAmount);
      else if (['Default', 'Rare'].includes(r.RewardTagStr)) addTo(rewards, key, r.RewardAmount * (r.RewardProb / 10000));
    });
  });

  const tierUpCost = tierCosts.slice(0, Math.max(0, config.equipmentTargetTier - 1)).reduce((sum, v) => sum + v, 0);
  if (tierUpCost > 0 && equipItemId) addTo(cost, `${equipItemTypeStr}_${equipItemId}`, tierUpCost);

  getJankenChallengeLadder(eventData).forEach((tier) => {
    const item = tier.item;
    if (!item) return;
    if (tier.requiredScore > config.challengeCurrentScore && tier.requiredScore <= config.challengeTargetScore) {
      item.ParcelUniqueId.forEach((id, idx) => addTo(rewards, `${item.ParcelTypeStr[idx]}_${id}`, item.Amount[idx]));
    }
  });

  addMissionRewards(eventData, missionStatus, rewards);

  if (totalCost > 0 && entryItemId) addTo(cost, `${entryItemTypeStr}_${entryItemId}`, totalCost);
  return { cost, rewards, totalCost };
}

// --- Tank ---

const TANK_REPEATABLE_TAGS = ['Default', 'Rare'];
const TANK_ONE_TIME_TAGS = ['FirstClear', 'ThreeStar'];

/** Stages with rewards (time-attack stages have none), by stage number. */
export const getTankStages = (eventData: EventData) => (eventData.minigame_tank?.stage || []).filter((s) => (s.EventContentStageReward?.length ?? 0) > 0).sort((a, b) => a.StageNumber - b.StageNumber);

/** Tank grades per tank group, lowest first. */
export function getTankGroups(eventData: EventData) {
  const groups = new Map<number, MinigameTankCharacter[]>();
  (eventData.minigame_tank?.character || []).forEach((c) => groups.set(c.TankGroupId, [...(groups.get(c.TankGroupId) || []), c]));
  return [...groups.entries()].map(([groupId, grades]) => ({ groupId, grades: grades.sort((a, b) => a.Grade - b.Grade) }));
}

/** Owned and goal grade clamped to the tank's grades; the goal is never below the owned grade. */
export const resolveTankGrades = (grades: MinigameTankCharacter[], ownedGrade: number | undefined, goalGrade: number | undefined) => {
  const maxGrade = grades.at(-1)?.Grade ?? 1;
  const current = Math.min(ownedGrade ?? 1, maxGrade);
  const target = Math.max(current, Math.min(goalGrade ?? current, maxGrade));
  return { current, target };
};

export function computeTankResult(eventData: EventData, config: TankConfig, missionStatus: MissionStatus): MinigameTankResult {
  const cost: Record<string, number> = {};
  const rewards: Record<string, number> = {};

  getTankStages(eventData).forEach((stage) => {
    const totalRuns = config.runCounts[stage.UniqueId] || 0;
    if (totalRuns <= 0) return;
    // One-time rewards come with the first of the runs.
    const cleared = config.clearStatus[stage.UniqueId] ?? false;
    addTo(cost, `${stage.CostParcelTypeStr}_${stage.CostParcelId}`, stage.CostParcelAmount * totalRuns);
    (stage.EventContentStageReward ?? []).forEach((r) => {
      const key = `${r.RewardParcelTypeStr}_${r.RewardId}`;
      if (TANK_REPEATABLE_TAGS.includes(r.RewardTagStr)) addTo(rewards, key, r.RewardAmount * (r.RewardProb / 10000) * totalRuns);
      else if (cleared && TANK_ONE_TIME_TAGS.includes(r.RewardTagStr)) addTo(rewards, key, r.RewardAmount);
    });
  });

  getTankGroups(eventData).forEach(({ groupId, grades }) => {
    const { current, target } = resolveTankGrades(grades, config.currentGrade[groupId], config.targetGrade[groupId]);
    grades.filter((c) => c.Grade > current && c.Grade <= target).forEach((c) => addTo(cost, `${c.UpgradeItemParcelTypeStr ?? 'Item'}_${c.UpgradeItemParcelId}`, c.UpgradeItemAmount));
  });

  addMissionRewards(eventData, missionStatus, rewards);
  return { cost, rewards };
}

// --- Field event ---

type FieldData = NonNullable<EventData['field']>;

/** Highest mastery level that still gives a reward. */
export function getFieldMaxLevel(levels: FieldData['FieldMasteryLevel']): number {
  const levelsWithReward = levels.filter((l) => l.Reward && l.Reward.length > 0);
  return levelsWithReward.length > 0 ? Math.max(...levelsWithReward.map((l) => l.Level)) : levels.length;
}

export function computeFieldEventResult(eventData: EventData, eventId: number, cfg: FieldEventConfig): FieldEventResult | null {
  const fieldData = eventData.field;
  if (!fieldData) return null;
  const { FieldQuest: quests, FieldMasteryLevel: levels, FieldContentStageReward: stageRewards } = fieldData;
  const entryCurrencyId = eventData.currency?.[0]?.ItemUniqueId;
  const cost: Record<string, number> = {};
  const rewards: Record<string, number> = {};

  // Quest rewards: completions to be done
  for (const quest of quests) {
    const toBeDone = cfg.questCompletions[String(quest.FieldSeasonId)] ?? 0;
    if (toBeDone <= 0) continue;
    for (const r of quest.Reward) addTo(rewards, `${r.RewardParcelType}_${r.RewardId}`, r.RewardAmount * toBeDone);
  }

  // Mastery level rewards
  const start = Math.max(1, cfg.masteryStartLevel);
  const end = Math.min(getFieldMaxLevel(levels), cfg.masteryEndLevel);
  for (const level of levels) {
    if (level.Level < start || level.Level > end || !level.Reward) continue;
    for (const r of level.Reward) addTo(rewards, `${r.RewardParcelType}_${r.RewardId}`, r.RewardAmount);
  }

  // Stage farming rewards and cost
  if (entryCurrencyId) {
    for (const [stageId, rewardItems] of Object.entries(stageRewards)) {
      const runs = cfg.stageRunCounts[stageId] ?? 0;
      const includeFirstClear = cfg.stageFirstClears[stageId] ?? false;
      if (runs > 0) addTo(cost, `Item_${entryCurrencyId}`, getStageCost(eventId, stageId) * runs);
      for (const r of rewardItems) {
        if (r.RewardProb === 0) continue;
        const isSpecial = r.RewardTag === 'FirstClear' || r.RewardTag === 'ThreeStar';
        if (isSpecial) {
          if (includeFirstClear) addTo(rewards, `${r.RewardParcelType}_${r.RewardId}`, r.RewardAmount);
        } else if (runs > 0) {
          addTo(rewards, `${r.RewardParcelType}_${r.RewardId}`, ((r.RewardAmount * r.RewardProb) / 10000) * runs);
        }
      }
    }
  }

  return { cost, rewards };
}

// --- Clue search ---

export function computeClueSearchResult(eventData: EventData, cfg: ClueSearchConfig): ClueSearchResult | null {
  const clueData = eventData.clue;
  if (!clueData) return null;
  const { startRound, endRound } = cfg;
  if (startRound > endRound) return null;

  const roundMap: Record<number, (typeof clueData.round)[0]> = {};
  clueData.round.forEach((r) => (roundMap[r.Round] = r));
  const loopRound = clueData.round.find((r) => r.IsLoop) ?? null;
  const clueMap: Record<number, (typeof clueData.clue)[0]> = {};
  clueData.clue.forEach((c) => (clueMap[c.ClueId] = c));
  const searchModel = getClueSearchCostModel(clueData);

  const rewards: Record<string, number> = {};
  const cost: Record<string, number> = {};
  let totalFragments = 0;

  for (let round = startRound; round <= endRound; round++) {
    const roundData = roundMap[round] ?? loopRound;
    if (!roundData) continue;

    // Round completion rewards
    roundData.Reward.RewardParcelId.forEach((id, idx) => addTo(rewards, `${roundData.Reward.RewardParcelTypeStr[idx]}_${id}`, roundData.Reward.RewardParcelAmount[idx]));

    // Per-clue-slot: cost is the actual Clue item; reward is the submission reward × amount
    roundData.ClueId.forEach((clueId, slotIdx) => {
      const amount = roundData.ClueCostAmount[slotIdx];
      totalFragments += amount;
      // Search-based events pay currency per search instead of the clue item
      if (!searchModel) addTo(cost, `Item_${clueId}`, amount);
      const clue = clueMap[clueId];
      clue?.RewardParcelId.forEach((rewardId, rewardIdx) => addTo(rewards, `${clue.RewardParcelTypeStr[rewardIdx]}_${rewardId}`, clue.RewardParcelAmount[rewardIdx] * amount));
    });
  }

  let searches: number | undefined;
  if (searchModel) {
    searches = searchesForFragments(totalFragments, searchModel.inspirationConvertCount);
    cost[searchModel.costKey] = searches * searchModel.costPerSearch;
  }
  return { cost, rewards, searches };
}
