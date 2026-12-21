// Expected income of an event the user has not planned, from the resource efficiency model (resourceApCost.ts):
// the limited shop goods of the chosen kinds are bought with the least AP, and the "repeat" strategy also spends
// the rest of the event's AP on one chosen resource. Pure; runs in a worker (see eventIncome.worker.ts).
import type { EventData, LocalizeEtc } from '~/types/plannerData';
import type { ApCalculatorConfig } from '~/types/minigame/apCalculator';
import type { SimBundle } from '~/features/event-planner/sim/simDefs';
import { getDefaultApConfig } from '~/utils/ApCalculatorConfig';
import { isoAddDays } from '~/utils/dateUtils';
import { getShopItemType } from '~/utils/itemType';
import { getAllStages } from '~/utils/missionDescription';
import type { TotalBonusMap } from '~/features/event-planner/types';
import { computeDailyAp, gmt9WallClock, toGmt9DateString } from './apDaily';
import { calculateBonusMap } from './eventBonus';
import { openLotteryBoxes } from './lotteryBoxes';
import {
  ALL_FIRST_CLAIMED_ID,
  buildResourceApIndex,
  defaultResourceTarget,
  hasSimulatedResourceSource,
  isFirstTimeRewardClaimed,
  precomputedSimulatedSources,
  type Ctx,
  type ResourceApIndex,
  type SourceLabelKey,
  type SourceRef,
  type JointRefLabel,
} from './resourceApCost';
import type { JointStep } from './jointPlan';
import { groupPlanRows } from './planRows';
import { SHOP_GOODS_KINDS, purchaseAllCounts, shopGoodsKind, type ShopGoodsKind } from './shopPurchaseAll';

/** fixedOnly: buy the limited goods, then leave (AP goes to campaign double drops). repeat: farm one resource with the rest. */
export type AutoIncomeStrategy = 'fixedOnly' | 'repeat';

export interface AutoIncomeSettings {
  strategy: AutoIncomeStrategy;
  /** Kinds of limited shop goods that are bought; null = every kind. Goods of kinds outside SHOP_GOODS_KINDS are always bought. */
  shopTypes: ShopGoodsKind[] | null;
  /** Resource the repeat strategy farms; null picks the calculator's default (a farmable student Eleph first). */
  targetKey: string | null;
  /** Farm areas 9-12 first (their Opart by-products) instead of the least AP, as the event planner's area option. */
  highAreaFirst: boolean;
}

/** An event's run in the server's schedule (KST "YYYY-MM-DD HH:MM:SS"), not the first-release dates in the event data. */
export interface EventWindow {
  open: string;
  close: string;
}

export interface AutoIncomeJob {
  eventId: number;
  window: EventWindow;
  settings: AutoIncomeSettings;
  /** Students counted for the event bonus (the best 4 strikers and 2 specials per currency are applied). */
  bonusStudentIds: string[];
  ap: AutoIncomeApSettings;
  /** AP allocated by the outlook's shared calendar, when the estimate is run there. */
  apBudget?: number;
  /** For an event already running: what the player has collected, so only the rest counts as income. */
  progress?: AutoIncomeProgress;
}

export interface AutoIncomeProgress {
  /** Every first-time reward (stage first clears, one-time ladders) is claimed already. */
  firstClaimed: boolean;
  /** Limited shop kinds already bought out. */
  bought: ShopGoodsKind[];
  /** Days of the event already gone by the server's schedule; the AP still to come starts at the next day's reset. */
  daysIn: number;
}

/** The AP calculator's daily settings, applied over each event's own window. */
export type AutoIncomeApSettings = Pick<ApCalculatorConfig, 'cafeRank' | 'gemRefills' | 'pvpRefills' | 'hardStages' | 'exchangeRuns' | 'exchangeCost' | 'miscDailySpend'> & {
  /** Keep the two-week AP package running through the event. */
  apPackage: boolean;
};

export interface AutoIncomeResult {
  eventId: number;
  /** Positive net amount per resource the plan ends with; event currencies are left out. */
  totals: Record<string, number>;
  apUsed: number;
  apBudget: number;
  /** Resource the repeat strategy farmed (the default when none is set); null for fixedOnly. */
  targetKey: string | null;
  /** Bonus per event currency key (Item_id) that students can boost, in percent, in the event's currency order. */
  bonus: Record<string, number>;
  /** Resources the event yields anywhere, for the repeat target picker. */
  selectableKeys: string[];
  /** Kinds of the event's limited shop goods, in SHOP_GOODS_KINDS order. */
  shopTypes: ShopGoodsKind[];
  /** The event has simulated minigames but no precomputed results, so they are left out. */
  approximate: boolean;
  /** Where the plan spends its AP and currencies, as the event planner's "farming and purchases" list. */
  planRows: AutoIncomePlanRow[];
  /** Names of the resources the rows refer to (shop currencies), since the page has no event data to name them. */
  names: Record<string, LocalizeEtc>;
}

/** One line of the plan: first clears, a repeated stage or activity, or purchases paid with one currency. */
export interface AutoIncomePlanRow {
  kind: 'clear' | 'repeat' | 'shop';
  /** Absent for merged first clears and purchases. */
  sourceLabel?: SourceLabelKey;
  /** Runs (repeat), purchases (shop) or stages cleared (clear). */
  count: number;
  ap: number;
  /** Currency the purchases are paid with. */
  costKey?: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const AP_PACKAGE_DAYS = 14;

/** AP the player gains over the event's scheduled window under the AP calculator's model. */
export function eventApSupply(window: EventWindow, ap: AutoIncomeApSettings, daysIn = 0): number {
  // An event already running only has the AP from today's reset on to offer (written with the schedule's separator).
  const { open } = window;
  const openFrom = daysIn > 0 ? `${isoAddDays(open.slice(0, 10), daysIn)}${open[10] ?? ' '}04:00` : open;
  const config = getDefaultApConfig(openFrom, window.close);
  const start = gmt9WallClock(config.startDate);
  const end = gmt9WallClock(config.endDate);
  const packageDates: string[] = [];
  if (ap.apPackage) for (let at = start.getTime(); at <= end.getTime(); at += AP_PACKAGE_DAYS * DAY_MS) packageDates.push(toGmt9DateString(new Date(at)));
  const { apPackage: _apPackage, ...daily } = ap;
  // Attendance is counted from the window's start rather than the clock, so a given `from` always gives the same result.
  return computeDailyAp({ ...config, ...daily, attendanceStartDate: config.startDate.slice(0, 10), attendanceStartDay: 1, apPackageDates: packageDates }).total;
}

type ShopGoods = NonNullable<EventData['shop']>[string][number];

/** The event's resource efficiency model under an estimate's shop kinds, bonus students and progress; built once per job. */
export interface AutoIncomeModel {
  index: ResourceApIndex;
  /** Limited shop goods with their kind. */
  typed: { item: ShopGoods; type: ShopGoodsKind | null }[];
  totalBonus: TotalBonusMap;
  /** `${stage group}|${item key}` of what the event's stages drop by name, not out of the random boxes stages share (see stageGroup). */
  directStageRewards: ReadonlySet<string>;
  /** The event has simulated minigames but no precomputed results, so they are left out. */
  approximate: boolean;
  /** Lottery box items the event yields, by box key: the expected amount of each content one box opens into. */
  lotteryContents: Record<string, Record<string, number>>;
}

export function buildAutoIncomeModel(eventData: EventData, simBundle: SimBundle | null, job: AutoIncomeJob): AutoIncomeModel {
  const { eventId, settings } = job;
  const limitedGoods = Object.values(eventData.shop ?? {})
    .flat()
    .filter((item) => item.PurchaseCountLimit > 0);
  const typed = limitedGoods.map((item) => ({ item, type: shopGoodsKind(item, eventData) }));
  const chosen = settings.shopTypes === null ? null : new Set(settings.shopTypes);
  const bought = typed.filter(({ type }) => chosen === null || type === null || !SHOP_GOODS_KINDS.includes(type) || chosen.has(type));
  const purchaseCounts = purchaseAllCounts(bought.map(({ item }) => item));
  // Without student data the squad falls back to the id range (strikers below 20000), which matches every student.
  const totalBonus = calculateBonusMap(job.bonusStudentIds, eventData, {});
  const ctx: Ctx = {
    allStages: getAllStages(eventData),
    eventData,
    eventId,
    window: job.window,
    totalBonus,
    // Kinds bought out already sit at their limit, so the model buys nothing more of them.
    shopGoals: { purchaseCounts, alreadyPurchasedCounts: alreadyBoughtCounts(typed, job.progress) },
    includeStoryClears: true,
    highAreaFirst: settings.highAreaFirst,
  };
  let approximate = false;
  if (hasSimulatedResourceSource(eventData)) {
    const simulated = simBundle ? precomputedSimulatedSources({ ...ctx, includeSimulations: true }, simBundle) : null;
    if (simulated) Object.assign(ctx, { includeSimulations: true, simulatedSources: simulated });
    else approximate = true;
  }
  const directStageRewards = new Set<string>();
  const addDirect = (group: string, rewards: readonly { RewardParcelTypeStr: string; RewardId: number }[] | undefined) => {
    for (const reward of rewards ?? []) if (reward.RewardParcelTypeStr !== 'GachaGroup') directStageRewards.add(`${group}|${reward.RewardParcelTypeStr}_${reward.RewardId}`);
  };
  for (const stage of ctx.allStages) addDirect(stage.type, stage.EventContentStageReward);
  for (const stage of eventData.minigame_defense?.stage ?? []) addDirect('minigame_defense', stage.EventContentStageReward);
  for (const stage of eventData.minigame_tank?.stage ?? []) addDirect('minigame_tank', stage.EventContentStageReward);
  for (const stage of eventData.minigame_janken?.stage ?? []) addDirect('janken', stage.EventContentStageReward);
  const index = buildResourceApIndex(ctx);
  const lotteryContents: Record<string, Record<string, number>> = {};
  for (const key of index.resourceKeys) {
    const contents = openLotteryBoxes({ [key]: 1 }, eventData);
    if (!(key in contents)) lotteryContents[key] = contents;
  }
  return { index, typed, totalBonus, directStageRewards, approximate, lotteryContents };
}

export function computeAutoIncome(eventData: EventData, simBundle: SimBundle | null, job: AutoIncomeJob, model: AutoIncomeModel = buildAutoIncomeModel(eventData, simBundle, job)): AutoIncomeResult {
  const { eventId, settings } = job;
  const { index, typed, totalBonus, approximate } = model;
  const shopTypes = SHOP_GOODS_KINDS.filter((type) => typed.some((entry) => entry.type === type));
  const apBudget = job.apBudget ?? Math.max(0, eventApSupply(job.window, job.ap, job.progress?.daysIn));
  // Student Elephs are the Eleph items other than Eligma (Item_23); the worker has no student list.
  const isStudentEleph = (id: number) => id !== 23 && getShopItemType('Item', id, eventData.icons.Item?.[String(id)]) === 'SecretStone';
  const targetKey = settings.strategy === 'repeat' ? (settings.targetKey ?? defaultResourceTarget(index, isStudentEleph)) : null;
  const cleared = job.progress?.firstClaimed ? new Set([ALL_FIRST_CLAIMED_ID]) : undefined;
  const plan = index.buildEventIncomePlan({ targetKey, apBudget, cleared });
  const planRows = plan ? toPlanRows(plan.steps, plan.labels) : [];
  const names: Record<string, LocalizeEtc> = {};
  for (const key of planRows.flatMap((row) => [row.costKey, ...(row.sourceLabel?.parts.flatMap((part) => (part.type === 'resource' ? [part.value] : [])) ?? [])])) {
    if (key === undefined || names[key]) continue;
    const sep = key.lastIndexOf('_');
    const info = (eventData.icons[key.slice(0, sep) as keyof EventData['icons']] as Record<string, { LocalizeEtc?: LocalizeEtc }> | undefined)?.[key.slice(sep + 1)];
    if (info?.LocalizeEtc) names[key] = info.LocalizeEtc;
  }
  // Event currencies left unspent expire with the event, so they are not income.
  const currencyKeys = new Set((eventData.currency ?? []).map((currency) => `Item_${currency.ItemUniqueId}`));
  const totals: Record<string, number> = {};
  for (const [key, amount] of Object.entries(openLotteryBoxes(plan?.totals ?? {}, eventData))) if (amount > 1e-6 && !currencyKeys.has(key)) totals[key] = amount;
  // Only the currencies some student boosts, as the event planner's bonus summary lists them.
  const boosted = new Set(Object.values(eventData.bonus ?? {}).flatMap((info) => info.EventContentItemType));
  const bonus = Object.fromEntries(
    (eventData.currency ?? []).flatMap((currency) => (boosted.has(currency.EventContentItemType) ? [[`Item_${currency.ItemUniqueId}`, (totalBonus[currency.ItemUniqueId] ?? 0) / 100]] : [])),
  );
  return { eventId, totals, apUsed: plan?.apUsed ?? 0, apBudget, targetKey, bonus, selectableKeys: index.resourceKeys, shopTypes, approximate, planRows, names };
}

const PLAN_ROW_ORDER: Record<AutoIncomePlanRow['kind'], number> = { clear: 0, repeat: 1, shop: 2 };

/**
 * The plan's steps as serializable rows, totalled per stage, activity and purchase currency (the plan interleaves them
 * as currencies come in): first clears, then what is repeated, then purchases. Steps that round to nothing are left out.
 */
function toPlanRows(steps: readonly JointStep[], labels: readonly JointRefLabel[]): AutoIncomePlanRow[] {
  const rows = new Map<string, AutoIncomePlanRow>();
  const add = (id: string, row: AutoIncomePlanRow) => {
    const existing = rows.get(id);
    if (existing) {
      existing.count += row.count;
      existing.ap += row.ap;
    } else rows.set(id, row);
  };
  for (const { step, purchases, costKey, clears } of groupPlanRows(steps, labels)) {
    if (purchases !== undefined) add(`shop|${costKey ?? ''}`, { kind: 'shop', count: purchases, ap: 0, ...(costKey ? { costKey } : {}) });
    else if (step.kind === 'clear') add('clear', { kind: 'clear', count: clears?.length ?? 1, ap: step.ap });
    else {
      const sourceLabel = step.ref !== undefined ? labels[step.ref]?.sourceLabel : undefined;
      add(`repeat|${JSON.stringify(sourceLabel ?? null)}`, { kind: 'repeat', count: step.count, ap: step.ap, ...(sourceLabel ? { sourceLabel } : {}) });
    }
  }
  return [...rows.values()].filter((row) => row.count >= 0.05 || row.ap >= 0.5).sort((a, b) => PLAN_ROW_ORDER[a.kind] - PLAN_ROW_ORDER[b.kind]);
}

/** One kind of source (stages, card draws, a minigame) through which an event yields an item. */
export interface ItemSourceKind {
  /** Name of the kind: a single planner/game translation key part. */
  label: SourceLabelKey;
  /** AP per item of the cheapest run of the kind (early rounds, first clears); null when it has only fixed rewards. */
  minApPerUnit: number | null;
  /** AP per item of the cheapest run that repeats without end; null when the kind runs out. */
  repeatApPerUnit: number | null;
  /** Any of the rates is a simulation average. */
  isApproximated: boolean;
  /** Sum of the fixed rewards with no AP cost of their own (missions, score ladders). */
  fixedAmount: number;
}

export interface ItemSourceSummary {
  eventId: number;
  /** Cheapest kinds first; kinds with only fixed rewards last. */
  kinds: ItemSourceKind[];
  approximate: boolean;
}

const STAGE_LIKE_KIND_KEY: Record<StageLikeCategory, string> = {
  stage: 'common.stage',
  story: 'game:story',
  challenge: 'common.challenge',
  minigame_defense: 'minigame.minigame_defense',
  minigame_tank: 'minigame.minigame_tank',
  janken_story: 'minigame_janken.title',
  janken_normal: 'minigame_janken.title',
  janken_challenge: 'minigame_janken.title',
};

const SOURCE_KIND_KEY: Partial<Record<SourceRef['type'], string>> = {
  sequenced_prefix_bulk: 'common.stage',
  minigame_janken_score: 'minigame_janken.title',
  shop_unlimited: 'common.shop',
  shop_flat_limit: 'common.shop',
  shop_tier: 'common.shop',
  card_shop_round: 'placeholder.cardGacha',
  box_gacha_round: 'box_gacha.title',
  interactive_world_raid: 'interactive_world_raid.title',
  minigame_ccg_point: 'minigame.minigame_ccg',
  clue_search_round: 'minigame.clue_search',
  clue_search_clue: 'minigame.clue_search',
  road_puzzle_round: 'road_puzzle.title',
  road_puzzle_rail_set: 'road_puzzle.title',
  dice_race: 'minigame.diceRace',
  dice_race_lap: 'minigame.diceRace',
  treasure_round: 'minigame.treasureHunt',
  total_reward: 'label.cumulativeRewards',
  concentration: 'minigame.card_match',
  minigame_dream: 'dream_maker.title',
  fortune_gacha: 'fortune_gacha.title',
  field_quest: 'field_event.title',
  field_mastery: 'field_event.title',
  field_stage: 'field_event.title',
  location_schedule: 'minigame.minigame_location',
};

/** The kind name of a source: the model's labels carry round numbers and English notes, too long for a summary line. */
function sourceKindKey(source: SourceRef, label: SourceLabelKey): string {
  if (source.type === 'stage_like') return STAGE_LIKE_KIND_KEY[source.category];
  return SOURCE_KIND_KEY[source.type] ?? label.parts.find((part) => part.type === 'key')?.value ?? source.type;
}

type StageLikeCategory = Extract<SourceRef, { type: 'stage_like' }>['category'];

/** The stage list a stage-like category comes from (the janken categories share one). */
const stageGroup = (category: StageLikeCategory) => (category.startsWith('janken_') ? 'janken' : category);

/**
 * Where an event yields `itemKey` under the model, one entry per kind of source. Rewards already claimed
 * (progress.firstClaimed) are left out, and so are stage drops that come only out of the random boxes nearly every
 * event's stages share: they would list every event for every Opart.
 */
export function summarizeItemSources(model: AutoIncomeModel, job: AutoIncomeJob, itemKey: string): ItemSourceSummary {
  // The item itself, and the lottery boxes that open into it at their share of a box.
  const yielders: [string, number][] = [
    [itemKey, 1],
    ...Object.entries(model.lotteryContents).flatMap(([boxKey, contents]): [string, number][] => (contents[itemKey] ? [[boxKey, contents[itemKey]]] : [])),
  ];
  const cleared = new Set(job.progress?.firstClaimed ? [ALL_FIRST_CLAIMED_ID] : []);
  const kinds = new Map<string, ItemSourceKind>();
  const kindOf = (source: SourceRef, label: SourceLabelKey) => {
    const key = sourceKindKey(source, label);
    let kind = kinds.get(key);
    if (!kind) {
      kind = { label: { parts: [{ type: 'key', value: key }] }, minApPerUnit: null, repeatApPerUnit: null, isApproximated: false, fixedAmount: 0 };
      kinds.set(key, kind);
    }
    return kind;
  };
  const lower = (current: number | null, next: number) => (current === null ? next : Math.min(current, next));
  for (const [key, share] of yielders) {
    const profile = model.index.resourceKeys.includes(key) ? model.index.resolveProfile(key) : null;
    // A stage group that never drops the item (or its box) by name yields it only out of random boxes.
    const boxedOnly = (source: SourceRef) => source.type === 'stage_like' && !model.directStageRewards.has(`${stageGroup(source.category)}|${key}`);
    for (const segment of profile?.segments ?? []) {
      const amount = segment.amount * share;
      if (amount <= 0 || (!segment.repeatsForever && isFirstTimeRewardClaimed(segment.source, cleared))) continue;
      if (boxedOnly(segment.source)) continue;
      const kind = kindOf(segment.source, segment.sourceLabel);
      const apPerUnit = segment.apCost / amount;
      kind.minApPerUnit = lower(kind.minApPerUnit, apPerUnit);
      if (segment.repeatsForever) kind.repeatApPerUnit = lower(kind.repeatApPerUnit, apPerUnit);
      kind.isApproximated ||= !!segment.isApproximated;
    }
    for (const contribution of profile?.oneTimeContributions ?? []) {
      const amount = contribution.amount * share;
      if (amount <= 0 || isFirstTimeRewardClaimed(contribution.source, cleared)) continue;
      if (boxedOnly(contribution.source)) continue;
      const kind = kindOf(contribution.source, contribution.sourceLabel);
      if (contribution.apCost === undefined) kind.fixedAmount += amount;
      else kind.minApPerUnit = lower(kind.minApPerUnit, contribution.apCost / amount);
    }
  }
  const rank = (kind: ItemSourceKind) => kind.minApPerUnit ?? Infinity;
  const sorted = [...kinds.values()].sort((a, b) => rank(a) - rank(b) || b.fixedAmount - a.fixedAmount);
  return { eventId: job.eventId, kinds: sorted, approximate: model.approximate };
}

function alreadyBoughtCounts(typed: readonly { item: { Id: number; PurchaseCountLimit: number }; type: ShopGoodsKind | null }[], progress: AutoIncomeProgress | undefined): Record<string, number> {
  if (!progress || progress.bought.length === 0) return {};
  const bought = new Set(progress.bought);
  return Object.fromEntries(typed.flatMap(({ item, type }) => (type !== null && bought.has(type) ? [[String(item.Id), item.PurchaseCountLimit]] : [])));
}
