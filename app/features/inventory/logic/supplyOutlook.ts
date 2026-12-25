// Weekly supply outlook: the AP each week brings, what events take from it, and what the rest yields when it is farmed
// in the campaign (Normal / Hard) or the Commissions. Pure; the page hook (useSupplyOutlook) feeds it schedule data.
import type { CampaignData, CampaignStage, IconInfos } from '~/types/plannerData';
import type { ScheduleItemV2 } from '~/utils/calender.data.v2';
import { calculateExpectedContents } from '~/utils/gachaIcon';
import { normalizeBluprintToEquipment } from '~/utils/blueprintUtils';
import { TACTICAL_RELAY_RUN_AP } from '~/data/tacticalRelayDrops';
import { runDungeonDays, type DungeonStage } from '~/utils/dungeonFarming';
import type { DungeonMode } from '~/utils/dungeonTickets';
import { isoAddDays } from '~/utils/dateUtils';
import { creditsPerAp, factoryReportsPerRun, factoryRunAp } from '~/features/event-planner/logic/shopBenefit';
import { rankToDailyCoins } from '~/data/raidCoinData';
import { scheduleMs } from '~/features/inventory/logic/plannerDate';
import type { StageFarmingPlan } from '~/types/resourcePlan';
import type { OptionalOffer } from '~/utils/itemOutlook';

/** Where a week's AP left after events goes. 'auto' follows the boosts: each day's AP goes to whichever campaign runs
 *  boosted that day, the rest to Normal. */
export type LeftoverDest = 'auto' | 'none' | 'normal' | 'hard' | 'credit' | 'report' | 'relay';
export type FixedLeftoverDest = Exclude<LeftoverDest, 'auto'>;
/** The saved default: its list is fixed by the synced schema, so the Virtual Aptitude Test is picked per week or by its boost. */
export type DefaultLeftoverDest = Exclude<LeftoverDest, 'relay'>;
export const DEFAULT_LEFTOVER_DESTS: readonly DefaultLeftoverDest[] = ['auto', 'normal', 'hard', 'credit', 'report', 'none'];
export const LEFTOVER_DESTS: readonly LeftoverDest[] = ['auto', 'normal', 'hard', 'credit', 'report', 'relay', 'none'];

/** Normal chapters farmed evenly with leftover AP (every stage of each). */
export const NORMAL_FARM_CHAPTERS: readonly number[] = [29, 28, 26, 25];
/** Clears a day per Hard stage; every Hard stage is farmed, highest chapter and stage first. */
export const HARD_DAILY_RUNS = 3;
const HARD_RUN_AP = 20;
const COMMISSION_LEVEL = 'N';
const CREDIT_KEY = 'Currency_1';

export interface OutlookWeek {
  /** First and last day (YYYY-MM-DD, inclusive). */
  start: string;
  end: string;
  days: string[];
}

/** Weeks from the one holding `from` until the one holding `to`, each starting on `startDay` (0 = Sunday). */
export function buildWeeks(from: string, to: string, startDay: number): OutlookWeek[] {
  const weekday = new Date(`${from}T00:00:00Z`).getUTCDay();
  let start = isoAddDays(from, -((weekday - startDay + 7) % 7));
  const weeks: OutlookWeek[] = [];
  while (start <= to) {
    const days = Array.from({ length: 7 }, (_, i) => isoAddDays(start, i));
    weeks.push({ start, end: days[6], days });
    start = isoAddDays(start, 7);
  }
  return weeks;
}

/** Highest multiplier of a campaign type ('Normal', 'Hard', 'Commission', …) per game day it runs. */
export function campaignMultiplierByDate(items: readonly ScheduleItemV2[], type: string): Record<string, number> {
  const byDate: Record<string, number> = {};
  for (const item of items) {
    if (item.details?.campaignType !== type) continue;
    const multiplier = item.details.multiplier ?? 1;
    if (multiplier <= 1) continue;
    // Game days turn over at 04:00 KST (times without an offset are KST), so a period ending at 03:59 does not cover that calendar day.
    const toGameDate = (ms: number) => new Date(ms + 5 * 3600_000).toISOString().slice(0, 10);
    const end = toGameDate(scheduleMs(item.endTime ?? item.startTime) - 1);
    for (let day = toGameDate(scheduleMs(item.startTime)); day <= end; day = isoAddDays(day, 1)) byDate[day] = Math.max(byDate[day] ?? 1, multiplier);
  }
  return byDate;
}

const addInto = (target: Record<string, number>, source: Record<string, number>, scale: number) => {
  for (const [key, amount] of Object.entries(source)) target[key] = (target[key] ?? 0) + amount * scale;
};

const normalizeKey = (key: string) => {
  const [type, id] = key.split('_');
  return type === 'Equipment' ? `Equipment_${normalizeBluprintToEquipment(Number(id)) || id}` : key;
};

/** Expected drops of one run: blueprints counted as their equipment, gacha groups expanded. */
export function stageDropsPerRun(stage: CampaignStage, icons: IconInfos): Record<string, number> {
  const drops: Record<string, number> = {};
  for (const reward of stage.Reward) {
    if (reward.RewardTagStr !== 'Default' && reward.RewardTagStr !== 'Rare') continue;
    const chance = (reward.StageRewardProb / 10000) * reward.StageRewardAmount;
    if (reward.StageRewardParcelTypeStr === 'GachaGroup') {
      // Split as the event planner splits its stage boxes, credits and nested bundles included.
      for (const { type, id, expectedAmount } of Object.values(calculateExpectedContents(reward.StageRewardId, 1, icons, {}, 'en')))
        addInto(drops, { [normalizeKey(`${type}_${id}`)]: expectedAmount }, chance);
    } else {
      addInto(drops, { [normalizeKey(`${reward.StageRewardParcelTypeStr}_${reward.StageRewardId}`)]: 1 }, chance);
    }
  }
  return drops;
}

/** The Virtual Aptitude Test as a farming destination. */
export interface RelayFarm {
  /** First day it can be run; '' when it is open already. */
  from: string;
  /** The stage run for each material color. */
  stages: Readonly<Record<string, DungeonStage>>;
  mode: DungeonMode;
  /** On days boosted alike: before the campaign boosts, or after them. */
  first: boolean;
  /** What the goals lack; the runs take their drops off it, so later days move on to what is still short. */
  shortage: Record<string, number>;
}

export interface FarmContext {
  campaigns: CampaignData;
  icons: IconInfos;
  /** Campaign multipliers by game day, per campaign type. */
  multipliers: { Normal: Record<string, number>; Hard: Record<string, number>; Commission: Record<string, number>; TacticalRelay?: Record<string, number> };
  relay?: RelayFarm;
  /** Hard AP a day the AP settings already spend (their daily Hard runs); those clears are taken before the leftover gets any. */
  routineHardAp?: number;
  /** Clears of a Hard stage on a day the stage farming plans take (counted as their own income). */
  plannedHardRuns?: (stageId: string, day: string) => number;
}

export interface FarmResult {
  apUsed: number;
  /** Drops of the campaign stages. */
  drops: Record<string, number>;
  /** Drops of the Virtual Aptitude Test runs, an income source of their own. */
  relayDrops?: Record<string, number>;
  /** AP each destination took (filled by 'auto', which may split a week across several). */
  apByDest?: Partial<Record<FixedLeftoverDest, number>>;
  /** Hard clears farmed, by day and stage id, so the optional Hard range leaves them out. */
  hardRuns?: HardRunsByDay;
}

/** Hard clears by day (YYYY-MM-DD) and stage id. */
export type HardRunsByDay = Record<string, Record<string, number>>;

/** Clears of a Hard stage the stage farming plans take on a day (plans keyed `${server}:${stageId}`, KR also by bare id). */
export function plannedStageRuns(plans: Readonly<Record<string, StageFarmingPlan>>, server: 'kr' | 'jp', stageId: string, day: string): number {
  const plan = plans[`${server}:${stageId}`] ?? (server === 'kr' ? plans[stageId] : undefined);
  return Math.min(HARD_DAILY_RUNS, Math.max(0, plan?.dailyRuns[day] ?? 0));
}

const addRuns = (target: HardRunsByDay, source: HardRunsByDay | undefined) => {
  for (const [day, stages] of Object.entries(source ?? {})) {
    const into = (target[day] ??= {});
    for (const [stageId, runs] of Object.entries(stages)) into[stageId] = (into[stageId] ?? 0) + runs;
  }
};

// Boosted campaigns and where their AP goes; on a tie the earlier one wins. Hard leads because it caps at three
// clears a stage and its overflow falls through to Normal anyway. Commission boosts go to reports.
const BOOST_DESTS = [
  ['Hard', 'hard'],
  ['Normal', 'normal'],
  ['Commission', 'report'],
] as const;
const RELAY_BOOST = ['TacticalRelay', 'relay'] as const;

function farmAuto(apByDay: Record<string, number>, ctx: FarmContext): FarmResult {
  const drops: Record<string, number> = {};
  const relayDrops: Record<string, number> = {};
  const apByDest: Partial<Record<FixedLeftoverDest, number>> = {};
  const hardRuns: HardRunsByDay = {};
  let apUsed = 0;
  for (const [day, ap] of Object.entries(apByDay)) {
    const candidates = !ctx.relay || ctx.relay.mode === 'off' ? BOOST_DESTS : ctx.relay.first ? [RELAY_BOOST, ...BOOST_DESTS] : [...BOOST_DESTS, RELAY_BOOST];
    const boostOf = (type: (typeof candidates)[number][0]) => ctx.multipliers[type]?.[day] ?? 1;
    const boosted = candidates
      .filter(([type]) => boostOf(type) > 1)
      .sort(([a], [b]) => boostOf(b) - boostOf(a))
      .map(([, dest]) => dest);
    let left = ap;
    // Hard stops at three clears a stage, so what it cannot take moves on to the next destination.
    for (const dest of [...boosted, 'normal' as const]) {
      if (left <= 0) break;
      // Hard without its fall-through, so what it cannot take moves on to the next boosted destination.
      const result = dest === 'hard' ? farmHardRuns({ [day]: left }, ctx) : dest === 'relay' ? farmRelayRuns({ [day]: left }, ctx) : farmLeftoverAp(dest, { [day]: left }, ctx);
      addInto(drops, result.drops, 1);
      addInto(relayDrops, result.relayDrops ?? {}, 1);
      addRuns(hardRuns, result.hardRuns);
      left -= result.apUsed;
      apUsed += result.apUsed;
      apByDest[dest] = (apByDest[dest] ?? 0) + result.apUsed;
    }
  }
  return { apUsed, drops, relayDrops, apByDest, hardRuns };
}

function farmNormal(apByDay: Record<string, number>, ctx: FarmContext): FarmResult {
  const stages = Object.values(ctx.campaigns).filter((stage) => stage.Type === 'Normal' && NORMAL_FARM_CHAPTERS.includes(stage.Chapter));
  if (stages.length === 0) return { apUsed: 0, drops: {} };
  // Runs are spread evenly over the stages, so one "run" yields their average at their average AP.
  const average: Record<string, number> = {};
  for (const stage of stages) addInto(average, stageDropsPerRun(stage, ctx.icons), 1 / stages.length);
  const runAp = stages.reduce((sum, stage) => sum + stage.AP, 0) / stages.length;
  const drops: Record<string, number> = {};
  let apUsed = 0;
  for (const [day, ap] of Object.entries(apByDay)) {
    addInto(drops, average, (ap / runAp) * (ctx.multipliers.Normal[day] ?? 1));
    apUsed += ap;
  }
  return { apUsed, drops };
}

/** Hard clears alone: AP beyond three clears a stage stays in `overflow`, by day. */
function farmHardRuns(apByDay: Record<string, number>, ctx: FarmContext): FarmResult & { overflow: Record<string, number> } {
  const stages = Object.entries(ctx.campaigns)
    .filter(([, stage]) => stage.Type === 'Hard')
    .sort(([, a], [, b]) => b.Chapter - a.Chapter || b.Stage - a.Stage);
  const perRun = stages.map(([stageId, stage]) => ({ stageId, stage, drops: stageDropsPerRun(stage, ctx.icons) }));
  const drops: Record<string, number> = {};
  const hardRuns: HardRunsByDay = {};
  let apUsed = 0;
  const overflow: Record<string, number> = {};
  for (const [day, ap] of Object.entries(apByDay)) {
    let left = ap;
    // The daily Hard runs of the AP settings already took the top stages' clears (and their AP left the supply).
    let routineRuns = (ctx.routineHardAp ?? 0) / HARD_RUN_AP;
    const multiplier = ctx.multipliers.Hard[day] ?? 1;
    // Each Hard stage can be cleared three times a day, so the AP fills the highest chapters first.
    for (const { stageId, stage, drops: stageDrops } of perRun) {
      const routine = Math.min(HARD_DAILY_RUNS, routineRuns);
      routineRuns -= routine;
      // A stage farming plan's clears are its own income. They may be the very clears the AP settings budget as the
      // daily routine, so the larger of the two is taken, not their sum.
      const taken = Math.max(routine, ctx.plannedHardRuns?.(stageId, day) ?? 0);
      if (left <= 0) break;
      const runs = Math.min(HARD_DAILY_RUNS - taken, left / stage.AP);
      if (runs <= 0) continue;
      addInto(drops, stageDrops, runs * multiplier);
      (hardRuns[day] ??= {})[stageId] = runs;
      left -= runs * stage.AP;
      apUsed += runs * stage.AP;
    }
    if (left > 1e-6) overflow[day] = left;
  }
  return { apUsed, drops, overflow, hardRuns };
}

function farmHard(apByDay: Record<string, number>, ctx: FarmContext): FarmResult {
  const { apUsed, drops, overflow, hardRuns } = farmHardRuns(apByDay, ctx);
  if (Object.keys(overflow).length === 0) return { apUsed, drops, apByDest: { hard: apUsed }, hardRuns };
  // What every clear cannot take still goes to the campaign, on Normal, the same day (its multiplier applies).
  const normal = farmNormal(overflow, ctx);
  addInto(drops, normal.drops, 1);
  return { apUsed: apUsed + normal.apUsed, drops, apByDest: { hard: apUsed, normal: normal.apUsed }, hardRuns };
}

/** Virtual Aptitude Test runs alone: AP of the days before it opens stays in `overflow`. */
function farmRelayRuns(apByDay: Record<string, number>, ctx: FarmContext): FarmResult & { overflow: Record<string, number> } {
  const relayDrops: Record<string, number> = {};
  const overflow: Record<string, number> = {};
  let apUsed = 0;
  for (const [day, ap] of Object.entries(apByDay)) {
    if (!ctx.relay || day < ctx.relay.from) {
      overflow[day] = ap;
      continue;
    }
    const { stages, mode, shortage } = ctx.relay;
    // Chosen for the week while off on boosts: spread evenly
    const result = runDungeonDays([{ day, tickets: ap / TACTICAL_RELAY_RUN_AP, stages, multiplier: ctx.multipliers.TacticalRelay?.[day] ?? 1 }], mode === 'off' ? 'even' : mode, shortage);
    for (const { drops: dayDrops } of Object.values(result)) addInto(relayDrops, dayDrops, 1);
    apUsed += ap;
  }
  return { apUsed, drops: {}, relayDrops, overflow };
}

function farmRelay(apByDay: Record<string, number>, ctx: FarmContext): FarmResult {
  const { apUsed, drops, relayDrops, overflow } = farmRelayRuns(apByDay, ctx);
  if (Object.keys(overflow).length === 0) return { apUsed, drops, relayDrops, apByDest: { relay: apUsed } };
  const normal = farmNormal(overflow, ctx);
  return { apUsed: apUsed + normal.apUsed, drops: normal.drops, relayDrops, apByDest: { relay: apUsed, normal: normal.apUsed } };
}

/** Yield of spending each day's AP on a destination. Hard stages cap at three clears a day; what they cannot take goes to Normal. */
export function farmLeftoverAp(dest: LeftoverDest, apByDay: Record<string, number>, ctx: FarmContext): FarmResult {
  if (dest === 'auto') return farmAuto(apByDay, ctx);
  if (dest === 'normal') return farmNormal(apByDay, ctx);
  if (dest === 'hard') return farmHard(apByDay, ctx);
  if (dest === 'relay') return farmRelay(apByDay, ctx);
  if (dest === 'none') return { apUsed: 0, drops: {} };
  const drops: Record<string, number> = {};
  let apUsed = 0;
  for (const [day, ap] of Object.entries(apByDay)) {
    const multiplier = ctx.multipliers.Commission[day] ?? 1;
    if (dest === 'credit') addInto(drops, { [CREDIT_KEY]: creditsPerAp(1, COMMISSION_LEVEL) }, ap * multiplier);
    else addInto(drops, factoryReportsPerRun(COMMISSION_LEVEL), (ap / factoryRunAp(COMMISSION_LEVEL)) * multiplier);
    apUsed += ap;
  }
  return { apUsed, drops };
}

export interface LedgerWeekInput {
  supply: number;
  eventAp: number;
  dest: LeftoverDest;
}

export interface LedgerWeek {
  /** AP on hand for farming: carried balance + this week's supply − event use. */
  available: number;
  /** AP sent to the leftover destination. */
  farmAp: number;
  /** Balance carried into the next week: only a shortfall (negative) carries, while events take more than the weeks have given. */
  balance: number;
  /** AP left unused in a 'none' week; it is lost, not carried. */
  unused: number;
}

/**
 * An event's AP over the days it has left, in proportion to each day's AP supply: the event can be played whenever the
 * AP comes in, so it only runs short when its whole window does. Evenly when the days give no AP.
 */
export function spreadEventAp(apUsed: number, days: readonly string[], supplyByDay: Readonly<Record<string, number>>): Record<string, number> {
  const total = days.reduce((sum, day) => sum + Math.max(0, supplyByDay[day] ?? 0), 0);
  return Object.fromEntries(days.map((day) => [day, total > 0 ? (apUsed * Math.max(0, supplyByDay[day] ?? 0)) / total : apUsed / days.length]));
}

/**
 * Runs the weeks as one AP pool: events draw first, a destination farms whatever is left, and a shortfall carries over
 * so later weeks pay it back before farming again. A 'none' week leaves its surplus unused: the AP cap stops natural
 * regeneration, so it cannot be saved up for later weeks.
 */
export function runApLedger(weeks: readonly LedgerWeekInput[]): LedgerWeek[] {
  let balance = 0;
  return weeks.map(({ supply, eventAp, dest }) => {
    const available = balance + supply - eventAp;
    const surplus = Math.max(available, 0);
    const farmAp = dest !== 'none' ? surplus : 0;
    const unused = dest === 'none' ? surplus : 0;
    balance = Math.min(available, 0);
    return { available, farmAp, balance, unused };
  });
}

/** Tactical Challenge coins buying `refills` AP packs in a day: 45 for the first, then 55 plus a 10-coin refresh each. */
export function pvpRefillCoins(refills: number): number {
  return refills <= 0 ? 0 : 45 + (refills - 1) * 65;
}

/** Tactical Challenge coins earned in a day from rank rewards and defense wins (capped at 30), plus the weekly extra on Mondays. */
export function pvpDailyCoins(day: string, rank: number, defenseWins: number, weeklyExtra: number): number {
  const isMonday = new Date(`${day}T00:00:00Z`).getUTCDay() === 1;
  return rankToDailyCoins(rank) + Math.min(defenseWins * 3, 30) + (isMonday ? weeklyExtra : 0);
}

/**
 * Hard stage clears not counted yet, as optional offers: every Hard stage's 3 daily clears from `from` through `until`
 * less the runs the stage farming plans and the outlook's leftover farming (`farmed`) already take, times each wanted
 * drop's expected amount (boosts left out).
 */
export function hardStageOffers(
  campaign: CampaignData,
  plans: Record<string, StageFarmingPlan>,
  server: 'kr' | 'jp',
  from: string,
  until: string,
  isWanted: (key: string) => boolean,
  farmed: Readonly<HardRunsByDay> = {},
): OptionalOffer[] {
  if (until < from) return [];
  const days = Math.round((Date.parse(`${until}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
  const farmedDays = Object.keys(farmed).filter((day) => day >= from && day <= until);
  const offers: OptionalOffer[] = [];
  for (const [stageId, stage] of Object.entries(campaign)) {
    if (stage.Type !== 'Hard') continue;
    const plan = plans[`${server}:${stageId}`] ?? (server === 'kr' ? plans[stageId] : undefined);
    // Only days with a plan or farming lose clears; the farming already left room for the plan's clears.
    const takenDays = new Set([...Object.keys(plan?.dailyRuns ?? {}).filter((day) => day >= from && day <= until), ...farmedDays]);
    let taken = 0;
    for (const day of takenDays) taken += Math.min(HARD_DAILY_RUNS, plannedStageRuns(plans, server, stageId, day) + (farmed[day]?.[stageId] ?? 0));
    const runs = HARD_DAILY_RUNS * days - taken;
    if (runs <= 0) continue;
    for (const reward of stage.Reward) {
      const id = reward.StageRewardParcelTypeStr === 'Equipment' ? normalizeBluprintToEquipment(reward.StageRewardId) : reward.StageRewardId;
      const key = `${reward.StageRewardParcelTypeStr}_${id}`;
      const perRun = (reward.StageRewardProb / 10000) * reward.StageRewardAmount;
      if (perRun > 0 && isWanted(key)) offers.push({ key, amount: Math.floor(runs * perRun), coinKey: null, cost: 0 });
    }
  }
  return offers;
}
