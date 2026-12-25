import type { ScheduleItemV2 } from '~/utils/calender.data.v2';
import type { EventPlan } from '~/types/eventPlan';
import { scheduleMs } from '~/features/inventory/logic/plannerDate';
import { normalizeBluprintToEquipment } from '~/utils/blueprintUtils';
import {
  DEFAULT_RAID_CONFIG,
  raidConfigFor,
  raidKindOf,
  seasonClearRewards,
  seasonMaxScore,
  seasonClearSettingFor,
  TROPHY_TIER,
  type RaidKind,
  type RaidModeSettings,
  type SeasonClearSetting,
} from '~/data/raidCoinData';

// eventAuto: an unplanned event estimated with the event planner's resource efficiency model.
// 'farming': the campaign runs the supply outlook spends the AP events leave on. 'bounty' / 'scrimmage': the outlook's daily ticket runs.
// 'relay': its Virtual Aptitude Test runs with leftover AP.
export type IncomeKind = 'event' | 'eventAuto' | RaidKind | 'multifloor' | 'coinShop' | 'farming' | 'bounty' | 'scrimmage' | 'relay';

/**
 * Sources whose full reward can be assumed to be collected even though the user has not planned it.
 * Applies to every item the source grants; `defaultOn` is used until the user chooses.
 */
export const ASSUMABLE_INCOME_SOURCES: ReadonlyArray<{ id: RaidKind; defaultOn: boolean }> = [
  { id: 'raid', defaultOn: true },
  { id: 'eraid', defaultOn: true },
  { id: 'jfd', defaultOn: true },
];

export type IncomeAssumptions = Record<string, boolean>;

export function isIncomeAssumed(assumptions: IncomeAssumptions | undefined, id: RaidKind): boolean {
  return assumptions?.[id] ?? ASSUMABLE_INCOME_SOURCES.find((source) => source.id === id)?.defaultOn ?? false;
}

/** One expected acquisition of an item from a dated source (event plan or raid season reward). */
export interface ItemIncome {
  id: string;
  kind: IncomeKind;
  name: string;
  date: string;
  amount: number;
  prediction: boolean;
}

export type IncomeByKey = Record<string, ItemIncome[]>;

/** Cumulative score threshold and the items granted when it is reached. */
export type SeasonMilestones = Array<[number, Record<string, number>]>;

export type RewardServer = 'kr' | 'jp';

/**
 * Season rewards are exported by the JP schedule's season number. The KR schedule runs behind it,
 * so a KR season maps to the JP season that has the same boss and rewards.
 */
const SCHEDULE_SEASON_OFFSET: Record<RewardServer, Record<'raid' | 'eraid' | 'multifloor', number>> = {
  jp: { raid: 0, eraid: 0, multifloor: 0 },
  kr: { raid: 3, eraid: 0, multifloor: 0 },
};

function rewardSeasonKey(item: ScheduleItemV2, kind: 'raid' | 'eraid' | 'multifloor', server: RewardServer): string | null {
  return item.season === undefined ? null : String(item.season + SCHEDULE_SEASON_OFFSET[server][kind]);
}

/** coin item key -> itemKey -> amount obtained, and coins spent, by buying every limited good of the shop's monthly lineup (refreshed on the 1st). */
export type CoinShopMonthly = Record<string, Record<string, { amount: number; cost: number }>>;

/** Season -> floor number -> items granted for clearing that floor. */
export type MultifloorRewards = Record<string, Record<string, Record<string, number>>>;

/** Ranking reward per tier (4 Platinum, 3 Gold, 2 Silver, 1 Bronze). */
export type SeasonRanking = Partial<Record<string, Record<string, number>>>;

/** Season -> score milestones (and ranking rewards), per raid kind. */
export interface RaidSeasonRewards {
  raid: Record<string, SeasonMilestones>;
  eraid: Record<string, SeasonMilestones>;
  raidRanking?: Record<string, SeasonRanking>;
  eraidRanking?: Record<string, SeasonRanking>;
}

/** The ranking tier assumed for a raid season; 0 counts no ranking reward. */
export type RaidTierOf = (item: ScheduleItemV2, kind: 'raid' | 'eraid') => number;

type PlanCache = { cachedTotalItems?: EventPlan['cachedTotalItems'] };

/** Event ids in the plan store and the event data files are the schedule id without the rerun offset. */
export function scheduleEventId(item: ScheduleItemV2): number | null {
  const raw = parseInt(item.id.replace('event-', ''));
  return isNaN(raw) ? null : raw % 100000;
}

/**
 * Whether content still pays out: with `now`, its end time is later than that moment (a raid that ended at 03:59 is over
 * by 04:15 the same day); without it, it ends on `today` or later.
 */
export function isUpcoming(item: ScheduleItemV2, today: string, now?: number): boolean {
  const end = item.endTime ?? item.startTime;
  return now === undefined ? end.slice(0, 10) >= today : scheduleMs(end) > now;
}

function addIncome(result: IncomeByKey, key: string, income: ItemIncome) {
  if (income.amount <= 0) return;
  (result[key] ??= []).push(income);
}

export function sortIncomes(result: IncomeByKey): IncomeByKey {
  for (const list of Object.values(result)) list.sort((a, b) => a.date.localeCompare(b.date));
  return result;
}

/** Items the user's saved event plans are expected to yield, for events that have not ended. */
export function buildEventIncome(eventPlans: Record<string, PlanCache>, events: ScheduleItemV2[], today: string, getTitle: (item: ScheduleItemV2) => string, now?: number): IncomeByKey {
  const result: IncomeByKey = {};
  for (const item of events) {
    if (!isUpcoming(item, today, now)) continue;
    const eventId = scheduleEventId(item);
    const gained = eventId === null ? undefined : eventPlans[String(eventId)]?.cachedTotalItems?.gained;
    if (!gained) continue;
    for (const [key, value] of Object.entries(gained)) {
      addIncome(result, key, { id: item.id, kind: 'event', name: getTitle(item), date: item.startTime.slice(0, 10), amount: value.amount ?? 0, prediction: !!item.details?.prediction });
    }
  }
  return sortIncomes(result);
}

/**
 * Rewards of raid seasons that have not ended: every clear (`clearSettingOf`), every cumulative score milestone, and the
 * ranking reward of the tier `tierOf` gives. The Joint Firing Drill has only its runs. `skipKeys` are items another
 * model already covers.
 */
export function buildRaidIncome(
  rewards: RaidSeasonRewards,
  raidItems: ScheduleItemV2[],
  today: string,
  getTitle: (item: ScheduleItemV2) => string,
  options: {
    server: RewardServer;
    kinds?: ReadonlySet<RaidKind>;
    skipKeys?: ReadonlySet<string>;
    tierOf?: RaidTierOf;
    clearSettingOf?: (item: ScheduleItemV2) => SeasonClearSetting | null;
    /** The current moment; seasons whose end time has passed are left out (see isUpcoming). */
    now?: number;
  },
): IncomeByKey {
  const result: IncomeByKey = {};
  for (const item of raidItems) {
    const kind = raidKindOf(item);
    if (!kind || !isUpcoming(item, today, options.now) || (options.kinds && !options.kinds.has(kind))) continue;
    const clearSetting = options.clearSettingOf?.(item);
    const totals: Record<string, number> = clearSetting ? seasonClearRewards(clearSetting) : {};
    if (kind !== 'jfd') {
      const seasonKey = rewardSeasonKey(item, kind, options.server);
      const milestones = seasonKey === null ? undefined : rewards[kind][seasonKey];
      // The cumulative score milestones the season's clears reach; without a clear setting, all of them.
      const score = clearSetting && clearSetting.kind !== 'jfd' ? seasonMaxScore(clearSetting) : Infinity;
      if (milestones) addInto(totals, sumMilestones(milestones.filter(([threshold]) => threshold <= score)));
      const tier = options.tierOf?.(item, kind) ?? 0;
      const ranking = seasonKey === null || tier <= 0 ? undefined : rewards[kind === 'raid' ? 'raidRanking' : 'eraidRanking']?.[seasonKey]?.[String(tier)];
      addInto(totals, ranking ?? {});
    }
    for (const [key, amount] of Object.entries(totals)) {
      if (options.skipKeys?.has(key)) continue;
      addIncome(result, key, { id: item.id, kind, name: getTitle(item), date: (item.endTime ?? item.startTime).slice(0, 10), amount, prediction: !!item.details?.prediction });
    }
  }
  return sortIncomes(result);
}

function addInto(target: Record<string, number>, source: Record<string, number>) {
  for (const [key, amount] of Object.entries(source)) target[key] = (target[key] ?? 0) + amount;
}

/** Items granted for clearing every floor up to `maxFloor` in the multifloor season of the schedule item. */
export function multifloorSeasonTotals(rewards: MultifloorRewards, item: ScheduleItemV2, server: RewardServer, maxFloor: number): Record<string, number> {
  const seasonKey = rewardSeasonKey(item, 'multifloor', server);
  const floors = seasonKey === null ? undefined : rewards[seasonKey];
  const totals: Record<string, number> = {};
  for (const [floor, items] of Object.entries(floors ?? {})) {
    if (Number(floor) > maxFloor) continue;
    for (const [key, amount] of Object.entries(items)) {
      const match = /^Equipment_(\d+)$/.exec(key);
      const id = match ? Number(match[1]) : 0;
      const normalizedKey = id >= 100000 && id < 200000 ? `Equipment_${normalizeBluprintToEquipment(id)}` : key;
      totals[normalizedKey] = (totals[normalizedKey] ?? 0) + amount;
    }
  }
  return totals;
}

/** Floor clear rewards of multifloor seasons that have not ended, summed up to the floor the user plans to reach.
 *  Floors are cleared early in a season, so they pay when it opens (today for one already open). */
export function buildMultifloorIncome(
  rewards: MultifloorRewards,
  multifloorItems: ScheduleItemV2[],
  maxFloors: Record<string, number>,
  defaultMaxFloor: number,
  today: string,
  getTitle: (item: ScheduleItemV2) => string,
  server: RewardServer,
  skipKeys?: ReadonlySet<string>,
  now?: number,
): IncomeByKey {
  const result: IncomeByKey = {};
  for (const item of multifloorItems) {
    const maxFloor = maxFloors[item.id] ?? defaultMaxFloor;
    if (!maxFloor || !isUpcoming(item, today, now)) continue;
    const start = item.startTime.slice(0, 10);
    const date = start > today ? start : today;
    for (const [key, amount] of Object.entries(multifloorSeasonTotals(rewards, item, server, maxFloor))) {
      if (skipKeys?.has(key)) continue;
      addIncome(result, key, { id: item.id, kind: 'multifloor', name: getTitle(item), date, amount, prediction: !!item.details?.prediction });
    }
  }
  return sortIncomes(result);
}

const COIN_SHOP_MONTHS_AHEAD = 12;

/** The shop refreshes on the 1st, so on that day this month's lineup is most likely still unbought; on other days its
 *  purchases may already be part of the owned amount, and the count starts at next month. */
const firstRefreshOffset = (today: string) => (Number(today.slice(8, 10)) === 1 ? 0 : 1);

/** Monthly shop refreshes still to buy from, through the month of `last` (0 when `last` is earlier); see firstRefreshOffset. */
export function monthsThrough(today: string, last: string): number {
  const [year, month] = today.split('-').map(Number);
  const [lastYear, lastMonth] = last.split('-').map(Number);
  return Math.max(0, (lastYear - year) * 12 + lastMonth - month + 1 - firstRefreshOffset(today));
}

/**
 * Shops whose goods the per-item auto-buy setting buys (the Joint Firing Drill shop). The raid shops sell many of the
 * same items, so they stay optional (see buildCoinShopOptional) rather than spending raid coins on an older setting.
 */
export const AUTO_BUY_COIN_SHOPS: ReadonlySet<string> = new Set(['Item_60']);

/**
 * Monthly maximum purchases of the items the user marked for auto-buy: the items come in and the coins go out.
 * Starts from next month's refresh, because this month's purchases may already be part of the owned amount.
 */
export function buildCoinShopIncome(monthly: CoinShopMonthly, autoBuy: Record<string, boolean>, today: string): IncomeByKey {
  const result: IncomeByKey = {};
  const [year, month] = today.split('-').map(Number);
  const firstOffset = firstRefreshOffset(today);
  for (const [coinKey, items] of Object.entries(monthly)) {
    if (!AUTO_BUY_COIN_SHOPS.has(coinKey)) continue;
    const bought = Object.entries(items).filter(([key]) => autoBuy[key]);
    const monthlyCost = bought.reduce((sum, [, { cost }]) => sum + cost, 0);
    for (let offset = firstOffset; offset < firstOffset + COIN_SHOP_MONTHS_AHEAD; offset++) {
      const index = month - 1 + offset;
      const monthStart = `${year + Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}-01`;
      const entry = { id: `${coinKey}-${monthStart}`, kind: 'coinShop' as const, name: coinKey, date: monthStart, prediction: false };
      for (const [key, { amount }] of bought) addIncome(result, key, { ...entry, amount });
      if (monthlyCost > 0) (result[coinKey] ??= []).push({ ...entry, amount: -monthlyCost });
    }
  }
  return sortIncomes(result);
}

/**
 * Something one may still get but has not committed to: up to `amount` of `key` for `cost` of `coinKey` (null when no
 * coin limits it, e.g. Hard stage clears). Planned purchases and runs are not offers; they are counted as income.
 */
export interface OptionalOffer {
  key: string;
  amount: number;
  coinKey: string | null;
  cost: number;
}

/**
 * What could still be had of each item beyond the plan, shown as a range rather than counted: each offer capped by its
 * own limit and by the coins left (the budget) if they all went to it. Offers on the same coin compete, so these are
 * per-item ceilings, not amounts that add up across items.
 */
export function buildOptionalRange(offers: Iterable<OptionalOffer>, coinBudget: (coinKey: string) => number): Record<string, number> {
  const result: Record<string, number> = {};
  for (const { key, amount, coinKey, cost } of offers) {
    if (amount <= 0) continue;
    const byCoins = coinKey !== null && cost > 0 ? Math.floor((Math.max(0, coinBudget(coinKey)) * amount) / cost) : amount;
    const extra = Math.min(amount, byCoins);
    if (extra > 0) result[key] = (result[key] ?? 0) + extra;
  }
  return result;
}

/** Coin shop goods beyond the auto-buys, through their monthly limits for `coinMonths` months. */
export function coinShopOffers(monthly: CoinShopMonthly, autoBuy: Record<string, boolean>, coinMonths: (coinKey: string) => number): OptionalOffer[] {
  return Object.entries(monthly).flatMap(([coinKey, items]) => {
    const months = Math.max(0, coinMonths(coinKey));
    return Object.entries(items).flatMap(([key, { amount, cost }]) =>
      (AUTO_BUY_COIN_SHOPS.has(coinKey) && autoBuy[key]) || amount <= 0 ? [] : [{ key, coinKey, amount: amount * months, cost: cost * months }],
    );
  });
}

/** What the coin shops could still sell of each item beyond the auto-buys (buildOptionalRange of coinShopOffers). */
export function buildCoinShopOptional(
  monthly: CoinShopMonthly,
  autoBuy: Record<string, boolean>,
  coinBudget: (coinKey: string) => number,
  coinMonths: (coinKey: string) => number,
): Record<string, number> {
  return buildOptionalRange(coinShopOffers(monthly, autoBuy, coinMonths), coinBudget);
}

export interface ExpectedIncomeInput {
  eventPlans: Record<string, PlanCache>;
  events: ScheduleItemV2[];
  raidItems: ScheduleItemV2[];
  multifloorItems: ScheduleItemV2[];
  multifloor: { rewards: MultifloorRewards | null; maxFloors: Record<string, number>; defaultMaxFloor: number };
  coinShop: { monthly: CoinShopMonthly | null; autoBuy: Record<string, boolean> };
  raidRewards: RaidSeasonRewards | null;
  server: RewardServer;
  assumptions: IncomeAssumptions | undefined;
  today: string;
  /** The current moment: content whose end time has passed no longer counts (see isUpcoming). */
  now?: number;
  getTitle: (item: ScheduleItemV2) => string;
  /** Items another income model already covers, so assumed rewards do not count them twice. */
  skipKeys?: ReadonlySet<string>;
  /** The synced raid settings: kill difficulty, trophy (ranking tier) and Joint Firing Drill coins per season. */
  raidSettings: RaidModeSettings;
}

const EMPTY_RAID_REWARDS: RaidSeasonRewards = { raid: {}, eraid: {} };

/** Event income from the saved event plans plus every source the user chose to assume in full. */
export function buildExpectedIncome({
  eventPlans,
  events,
  raidItems,
  multifloorItems,
  multifloor,
  coinShop,
  raidRewards,
  server,
  assumptions,
  today,
  now,
  getTitle,
  skipKeys,
  raidSettings,
}: ExpectedIncomeInput): IncomeByKey {
  const raidKinds = new Set(ASSUMABLE_INCOME_SOURCES.flatMap(({ id }) => (isIncomeAssumed(assumptions, id) ? [id] : [])));
  // A mode the inventory leaves unplanned (null default) still shows here with the default config.
  const settings: RaidModeSettings = {
    ...raidSettings,
    raidGlobalConfig: raidSettings.raidGlobalConfig ?? DEFAULT_RAID_CONFIG,
    eraidGlobalConfig: raidSettings.eraidGlobalConfig ?? DEFAULT_RAID_CONFIG,
  };
  return mergeIncome(
    buildEventIncome(eventPlans, events, today, getTitle, now),
    raidKinds.size > 0
      ? buildRaidIncome(raidRewards ?? EMPTY_RAID_REWARDS, raidItems, today, getTitle, {
          server,
          kinds: raidKinds,
          skipKeys,
          tierOf: (item, kind) => TROPHY_TIER[(raidConfigFor(item, kind, settings) ?? DEFAULT_RAID_CONFIG).trophy],
          clearSettingOf: (item) => seasonClearSettingFor(item, settings),
          now,
        })
      : {},
    coinShop.monthly ? buildCoinShopIncome(coinShop.monthly, coinShop.autoBuy, today) : {},
    multifloor.rewards ? buildMultifloorIncome(multifloor.rewards, multifloorItems, multifloor.maxFloors, multifloor.defaultMaxFloor, today, getTitle, server, skipKeys, now) : {},
  );
}

function sumMilestones(milestones: SeasonMilestones): Record<string, number> {
  const totals: Record<string, number> = {};
  for (const [, items] of milestones) {
    for (const [key, amount] of Object.entries(items)) totals[key] = (totals[key] ?? 0) + amount;
  }
  return totals;
}

export function mergeIncome(...groups: IncomeByKey[]): IncomeByKey {
  const result: IncomeByKey = {};
  for (const group of groups) {
    for (const [key, list] of Object.entries(group)) (result[key] ??= []).push(...list);
  }
  return sortIncomes(result);
}

/** Whether the expected income closes a shortage of `deficit` (a positive amount still missing). */
export function isCoveredByIncome(deficit: number, incomes: ItemIncome[] = []): boolean {
  return deficit > 0 && incomes.reduce((sum, income) => sum + income.amount, 0) >= deficit;
}
