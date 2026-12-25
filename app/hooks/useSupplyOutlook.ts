import { useEffect, useMemo, useState } from 'react';
import { buildOutlookApDays, dateOf, endDateOf, outlookRefills, remainingEventDays, WEEK_START_DAY } from '~/features/inventory/logic/outlookAp';
import {
  buildWeeks,
  campaignMultiplierByDate,
  farmLeftoverAp,
  plannedStageRuns,
  pvpDailyCoins,
  pvpRefillCoins,
  runApLedger,
  spreadEventAp,
  type FarmResult,
  type HardRunsByDay,
  type LedgerWeek,
  type LeftoverDest,
  type RelayFarm,
  type OutlookWeek,
} from '~/features/inventory/logic/supplyOutlook';
import { TACTICAL_RELAY_PATCH, TACTICAL_RELAY_STAGES } from '~/data/tacticalRelayDrops';
import { autoIncomeResultOf } from '~/hooks/useAutoEventIncome';
import { useExpectedIncomeWithAuto } from '~/hooks/useExpectedIncome';
import { useAutoIncomeSettings } from '~/store/planner/autoEventIncomeSettings';
import { useAutoEventIncomeStore, type WeekOverrides } from '~/store/planner/useAutoEventIncomeStore';
import { useResourcePlanStore } from '~/store/planner/useResourcePlanStore';
import type { CampaignData, IconInfos } from '~/types/plannerData';
import type { ScheduleItemV2 } from '~/utils/calender.data.v2';
import { isUpcoming, type IncomeByKey, type IncomeKind, type RewardServer } from '~/utils/itemOutlook';
import { loadCampaignGachaGroups } from '~/utils/itemSourceData';
import { dungeonTimeline, goalShortage, runDungeonDays, stagesOn, type DungeonData, type DungeonDayResult } from '~/utils/dungeonFarming';
import { dailyTickets, type DungeonKind } from '~/utils/dungeonTickets';
import { krPatchDay } from '~/utils/serverLag';

const BOOSTED_CAMPAIGNS = ['Normal', 'Hard', 'Commission', 'Bounty', 'Scrimmage', 'TacticalRelay'] as const;
const DUNGEON_KINDS: readonly DungeonKind[] = ['bounty', 'scrimmage'];
const DUNGEON_BOOST = { bounty: 'Bounty', scrimmage: 'Scrimmage' } as const;

/** A week's bounty or scrimmage runs: the tickets spent and what they drop (boosts included). */
export interface DungeonWeek {
  tickets: number;
  drops: Record<string, number>;
}

/** Income sources of the outlook: the inventory's expected income plus farming with the AP events leave. */
export type OutlookSourceKind = IncomeKind;

export interface WeekSettings {
  gemRefills: number;
  pvpRefills: number;
  dest: LeftoverDest;
}

export interface OutlookWeekRow {
  week: OutlookWeek;
  /** Days of the week from today on (the first week starts in the past). */
  activeDays: string[];
  events: ScheduleItemV2[];
  /** Raids, joint firing drills and other scheduled content of the week. */
  contents: ScheduleItemV2[];
  /** Campaign boosts running in the week, e.g. Normal ×2. */
  boosts: { type: string; multiplier: number }[];
  settings: WeekSettings;
  supply: number;
  eventAp: number;
  ledger: LedgerWeek;
  farm: FarmResult;
  dungeons: Partial<Record<DungeonKind, DungeonWeek>>;
  coins: { income: number; spend: number };
  /** One entry per content paying out in the week (an event, a raid, a coin shop month, the leftover AP farming), by date. */
  sources: OutlookSource[];
}

export interface OutlookSource {
  id: string;
  kind: OutlookSourceKind;
  /** Schedule title, or the coin key for a coin shop; empty for farming. */
  name: string;
  date: string;
  items: Record<string, number>;
  /** Content running over several weeks: each of them lists it, and its whole total sits in one of them (`paidIn`).
   *  Schedule times as stored (KST); the panel shows them as the viewer's local dates. */
  span?: { start: string; end: string };
  /** Start of the week holding the total; set on the other weeks, which list the content without items. */
  paidIn?: string;
}

interface UseSupplyOutlookOptions {
  server: RewardServer;
  events: ScheduleItemV2[];
  raidItems: ScheduleItemV2[];
  multifloorItems: ScheduleItemV2[];
  campaignItems: ScheduleItemV2[];
  today: string;
  /** KST day of the current daily refill (04:00 KST): the first day whose bounty and scrimmage tickets are still on hand. */
  ticketDay: string;
  now: number;
  getTitle: (item: ScheduleItemV2) => string;
  campaigns: CampaignData | null;
  icons: IconInfos | null;
  /** Bounty and scrimmage drops per ticket of both servers (KR takes each newer JP version on its estimated day). */
  dungeons: { jp: DungeonData; kr: DungeonData } | null;
  /** Goal needs and what is owned, for the dungeon tickets spent on what the goals lack. */
  goalNeeds: Readonly<Record<string, number>>;
  owned: Readonly<Record<string, number>>;
  /** False skips the weekly rows (no view shows them and nothing counts their farming). */
  active?: boolean;
}

const overlaps = (item: ScheduleItemV2, week: OutlookWeek) => dateOf(item.startTime) <= week.end && endDateOf(item) >= week.start;

// Less than a stage's run is not farmed.
const MIN_FARM_AP = 10;

/** Week by week: AP supply, what events take, what the rest farms, Tactical Challenge coins and every expected income. */
export function useSupplyOutlook({
  server,
  events,
  raidItems,
  multifloorItems,
  campaignItems,
  today,
  ticketDay,
  now,
  getTitle,
  campaigns,
  icons,
  dungeons,
  goalNeeds,
  owned,
  active = true,
}: UseSupplyOutlookOptions) {
  const { mode, ap, defaultLeftover, dungeons: dungeonSettings, relay } = useAutoIncomeSettings();
  const weekOverrides = useAutoEventIncomeStore((s) => s.weeks);
  const pvpAverageRank = useResourcePlanStore((s) => s.pvpAverageRank);
  const pvpDailyDefenseWins = useResourcePlanStore((s) => s.pvpDailyDefenseWins);
  const pvpExtraWeeklyIncome = useResourcePlanStore((s) => s.pvpExtraWeeklyIncome);
  const stageFarmingPlans = useResourcePlanStore((s) => s.stageFarmingPlans);
  // One estimate hook serves both: the expected income already runs it for the same events.
  const { income: expectedIncome, autoIncome } = useExpectedIncomeWithAuto({ server, events, raidItems, multifloorItems, today, now, getTitle });
  const [gachaGroups, setGachaGroups] = useState<IconInfos['GachaGroup'] | null>(null);
  useEffect(() => {
    let active = true;
    void loadCampaignGachaGroups().then((groups) => {
      if (active) setGachaGroups(groups);
    });
    return () => {
      active = false;
    };
  }, []);

  const weeks = useMemo(() => {
    const upcoming = [...events, ...raidItems, ...multifloorItems].filter((item) => isUpcoming(item, today, now));
    const last = upcoming.reduce((max, item) => (endDateOf(item) > max ? endDateOf(item) : max), today);
    return buildWeeks(today, last, WEEK_START_DAY[server]);
  }, [events, raidItems, multifloorItems, today, now, server]);

  // AP each event takes in total: the estimate's AP, or the saved plan's.
  const eventApUse = useMemo(
    () =>
      autoIncome.rows.flatMap((row) => {
        const auto = autoIncomeResultOf(row)?.apUsed ?? null;
        const apUsed = auto ?? row.plannedAp;
        return apUsed > 0 ? [{ item: row.item, apUsed, allocation: auto === null ? null : row.apByDay }] : [];
      }),
    [autoIncome.rows],
  );

  const multipliers = useMemo(
    () => Object.fromEntries(BOOSTED_CAMPAIGNS.map((type) => [type, campaignMultiplierByDate(campaignItems, type)])) as Record<(typeof BOOSTED_CAMPAIGNS)[number], Record<string, number>>,
    [campaignItems],
  );

  // What the goals lack after what is owned and the other expected income: the shortage mode's target.
  const usesShortage = dungeonSettings.bounty === 'shortage' || dungeonSettings.scrimmage === 'shortage' || relay.mode === 'shortage';
  const baseShortage = useMemo(() => {
    if (!usesShortage) return {};
    const have: Record<string, number> = { ...owned };
    for (const [key, list] of Object.entries(expectedIncome)) for (const income of list) have[key] = (have[key] ?? 0) + income.amount;
    return goalShortage(goalNeeds, have);
  }, [usesShortage, owned, expectedIncome, goalNeeds]);

  const farmIcons = useMemo(() => (icons && gachaGroups ? { ...icons, GachaGroup: { ...icons.GachaGroup, ...gachaGroups } } : null), [icons, gachaGroups]);

  const rows = useMemo((): OutlookWeekRow[] => {
    if (!active) return [];
    const relayFrom = server === 'jp' ? '' : krPatchDay(TACTICAL_RELAY_PATCH);
    const relayFarm: RelayFarm | undefined =
      relayFrom === null
        ? undefined
        : { from: relayFrom, mode: relay.mode, first: relay.first, stages: stagesOn([{ from: '', stages: TACTICAL_RELAY_STAGES }], today, relay.difficulty), shortage: { ...baseShortage } };
    const resolve = (overrides: WeekOverrides | undefined): WeekSettings => ({
      ...outlookRefills(ap, overrides),
      dest: overrides?.dest ?? defaultLeftover,
    });
    const plannedHardRuns = (stageId: string, day: string) => plannedStageRuns(stageFarmingPlans, server, stageId, day);
    const daily = buildOutlookApDays(today, weeks.at(-1)?.end ?? today, server, ap, weekOverrides, now);
    const supplyByDay = Object.fromEntries(Object.entries(daily).map(([day, { supply }]) => [day, supply]));
    const supplyRows = weeks.map((week) => {
      const settings = resolve(weekOverrides[week.start]);
      const activeDays = week.days.filter((day) => day >= today);
      const supply = activeDays.reduce((sum, day) => sum + supplyByDay[day], 0);
      return { week, activeDays, settings, supply };
    });
    // Auto estimates draw on their own allocation. Saved plans draw on the full supply and can run short.
    const eventApByDay: Record<string, number> = {};
    for (const { item, apUsed, allocation } of eventApUse) {
      const days = remainingEventDays(item, today);
      if (days.length === 0) continue;
      for (const [day, amount] of Object.entries(spreadEventAp(apUsed, days, allocation ?? supplyByDay))) eventApByDay[day] = (eventApByDay[day] ?? 0) + amount;
    }
    const weekRows = supplyRows.map((row) => ({ ...row, eventAp: row.activeDays.reduce((sum, day) => sum + (eventApByDay[day] ?? 0), 0) }));

    // Bounty and scrimmage tickets, day by day over the whole horizon so the shortage mode moves on as goals fill.
    // Tickets refill all at once at 04:00 KST, so each day from the current refill on brings a whole day's tickets
    // (the outlook's days turn at 11:00, so between 04:00 and 11:00 its first day's tickets are already gone).
    const dungeonByDay: Partial<Record<DungeonKind, Record<string, DungeonDayResult>>> = {};
    if (dungeons) {
      const shortage = { ...baseShortage };
      const tickets = dailyTickets(dungeonSettings);
      const activeDays = weekRows.flatMap((row) => row.activeDays);
      const kinds = DUNGEON_KINDS.flatMap((kind) => {
        const kindMode = dungeonSettings[kind];
        return kindMode === 'off' ? [] : [{ kind, mode: kindMode, timeline: dungeonTimeline(kind, server, dungeons, krPatchDay) }];
      });
      // Day by day, both dungeons in turn, so the shortage mode of each sees only what the days before have filled.
      for (const day of activeDays) {
        for (const { kind, mode: kindMode, timeline } of kinds) {
          // Scrimmages are taken to run at the content reset (11:00 KST), so today's are done and its AP is not spent
          // (see buildOutlookApDays); bounties count from the current 04:00 refill.
          if (kind === 'scrimmage' ? day <= today : day < ticketDay) continue;
          const stages = stagesOn(timeline, day, kind === 'bounty' ? dungeonSettings.bountyDifficulty : dungeonSettings.scrimmageDifficulty);
          const result = runDungeonDays([{ day, tickets, stages, multiplier: multipliers[DUNGEON_BOOST[kind]][day] ?? 1 }], kindMode, shortage);
          dungeonByDay[kind] = Object.assign(dungeonByDay[kind] ?? {}, result);
        }
      }
    }
    const ledger = runApLedger(weekRows.map(({ supply, eventAp, settings }) => ({ supply, eventAp, dest: settings.dest })));

    // Expected income grouped by the content paying it, per week. An event's income is spread over its days left
    // (shops and stages run the whole event); other content pays on its date.
    const sourcesByWeek = new Map<string, Map<string, OutlookSource>>();
    const eventsById = new Map(events.map((item) => [item.id, item]));
    const weekOf = (date: string) => weeks.find((candidate) => candidate.start <= date && date <= candidate.end) ?? (weeks.length > 0 && date < weeks[0].start ? weeks[0] : undefined);
    // The weeks a source shows in: scheduled content in each week it runs from today on, the rest in the week of its date.
    const weeksOf = (item: ScheduleItemV2 | undefined, date: string): [OutlookWeek, string][] => {
      if (!item) {
        const week = weekOf(date);
        return week ? [[week, date]] : [];
      }
      const start = dateOf(item.startTime) > today ? dateOf(item.startTime) : today;
      const end = endDateOf(item);
      return weeks.filter((week) => week.start <= end && start <= week.end).map((week): [OutlookWeek, string] => [week, start > week.start ? start : week.start]);
    };
    // Content lists its whole total in the week it ends (raid rewards come then, and an event's total is only all
    // collected by its end), except multifloor seasons, whose floors are cleared in the first week. The other weeks it
    // runs list it empty, pointing to that week.
    const addSource = (base: Omit<OutlookSource, 'items' | 'date'>, item: ScheduleItemV2 | undefined, date: string, items: Record<string, number>) => {
      const spanWeeks = weeksOf(item, date);
      const span = item && spanWeeks.length > 1 ? { start: item.startTime, end: item.endTime ?? item.startTime } : undefined;
      const paidIn = spanWeeks.at(base.kind === 'multifloor' ? 0 : -1)?.[0].start;
      for (const [week, weekDate] of spanWeeks) {
        let bucket = sourcesByWeek.get(week.start);
        if (!bucket) sourcesByWeek.set(week.start, (bucket = new Map<string, OutlookSource>()));
        const sourceKey = `${base.kind}:${base.id}`;
        let source = bucket.get(sourceKey);
        if (!source) bucket.set(sourceKey, (source = { ...base, date: weekDate, items: {}, span, ...(week.start !== paidIn ? { paidIn } : {}) }));
        if (week.start !== paidIn) continue;
        for (const [key, amount] of Object.entries(items)) if (amount > 0) source.items[key] = (source.items[key] ?? 0) + amount;
      }
    };
    const contentsById = new Map([...raidItems, ...multifloorItems].map((item) => [item.id, item]));
    const isEventKind = (kind: IncomeKind) => kind === 'event' || kind === 'eventAuto';
    const grouped = new Map<string, { base: Omit<OutlookSource, 'items' | 'date'>; item: ScheduleItemV2 | undefined; date: string; items: Record<string, number> }>();
    for (const [key, list] of Object.entries(expectedIncome)) {
      for (const income of list) {
        const groupKey = `${income.kind}:${income.id}:${income.date}`;
        let group = grouped.get(groupKey);
        if (!group) {
          const item = isEventKind(income.kind) ? eventsById.get(income.id) : contentsById.get(income.id);
          grouped.set(groupKey, (group = { base: { id: income.id, kind: income.kind, name: income.name }, item, date: income.date, items: {} }));
        }
        group.items[key] = (group.items[key] ?? 0) + income.amount;
      }
    }
    for (const { base, item, date, items } of grouped.values()) addSource(base, item, date, items);

    return weekRows.map(({ week, activeDays, settings, supply, eventAp }, index) => {
      const weekLedger = ledger[index];
      const leftoverByDay = Object.fromEntries(activeDays.map((day) => [day, supplyByDay[day] - (eventApByDay[day] ?? 0)]));
      const farmDays = spreadEventAp(weekLedger.farmAp, activeDays, leftoverByDay);
      const farm =
        campaigns && farmIcons && weekLedger.farmAp >= MIN_FARM_AP
          ? farmLeftoverAp(settings.dest, farmDays, { campaigns, icons: farmIcons, multipliers, routineHardAp: ap.hardStages * 20, plannedHardRuns, relay: relayFarm })
          : { apUsed: 0, drops: {} };
      const sources = [...(sourcesByWeek.get(week.start)?.values() ?? [])].sort((a, b) => a.date.localeCompare(b.date));
      if (Object.keys(farm.drops).length > 0) sources.push({ id: `farming-${week.start}`, kind: 'farming', name: '', date: week.end, items: farm.drops });
      if (Object.keys(farm.relayDrops ?? {}).length > 0) sources.push({ id: `relay-${week.start}`, kind: 'relay', name: '', date: week.end, items: farm.relayDrops ?? {} });
      const dungeonWeeks: Partial<Record<DungeonKind, DungeonWeek>> = {};
      for (const kind of DUNGEON_KINDS) {
        const byDay = dungeonByDay[kind];
        if (!byDay) continue;
        const sum: DungeonWeek = { tickets: 0, drops: {} };
        for (const day of activeDays) {
          const result = byDay[day];
          if (!result) continue;
          sum.tickets += Object.values(result.tickets).reduce((total, count) => total + count, 0);
          for (const [key, amount] of Object.entries(result.drops)) sum.drops[key] = (sum.drops[key] ?? 0) + amount;
        }
        if (sum.tickets <= 0) continue;
        dungeonWeeks[kind] = sum;
        sources.push({ id: `${kind}-${week.start}`, kind, name: '', date: week.end, items: sum.drops });
      }
      const boosts = BOOSTED_CAMPAIGNS.flatMap((type) => {
        const multiplier = Math.max(1, ...week.days.map((day) => multipliers[type][day] ?? 1));
        return multiplier > 1 ? [{ type, multiplier }] : [];
      });
      return {
        week,
        activeDays,
        events: events.filter((item) => overlaps(item, week)),
        contents: [...raidItems, ...multifloorItems].filter((item) => overlaps(item, week)),
        boosts,
        settings,
        supply,
        eventAp,
        ledger: weekLedger,
        farm,
        dungeons: dungeonWeeks,
        coins: {
          income: activeDays.reduce((sum, day) => sum + pvpDailyCoins(day, pvpAverageRank, pvpDailyDefenseWins, pvpExtraWeeklyIncome), 0),
          spend: activeDays.length * pvpRefillCoins(settings.pvpRefills),
        },
        sources,
      };
    });
  }, [
    active,
    weeks,
    weekOverrides,
    defaultLeftover,
    ap,
    today,
    now,
    server,
    eventApUse,
    expectedIncome,
    campaigns,
    farmIcons,
    multipliers,
    events,
    getTitle,
    raidItems,
    multifloorItems,
    pvpAverageRank,
    pvpDailyDefenseWins,
    pvpExtraWeeklyIncome,
    stageFarmingPlans,
    dungeons,
    dungeonSettings,
    relay,
    baseShortage,
    ticketDay,
  ]);

  const pending = autoIncome.rows.filter((row) => row.status?.state === 'pending').length;
  return useMemo(() => ({ mode, rows, pending, autoRows: autoIncome.rows }), [mode, rows, pending, autoIncome.rows]);
}

export type SupplyOutlook = ReturnType<typeof useSupplyOutlook>;

/**
 * What each week's bounties, scrimmages and farming with leftover AP yield, as expected income paid at the week's end
 * (as the outlook lists it).
 */
export function farmingIncome(rows: readonly OutlookWeekRow[], nameOf: (source: OutlookSource, row: OutlookWeekRow) => string): IncomeByKey {
  const counted = new Set<IncomeKind>(['farming', 'relay', ...DUNGEON_KINDS]);
  const income: IncomeByKey = {};
  for (const row of rows) {
    for (const source of row.sources) {
      if (!counted.has(source.kind)) continue;
      const entries = Object.entries(source.items).filter(([, amount]) => amount > 0);
      if (entries.length === 0) continue;
      const name = nameOf(source, row);
      for (const [key, amount] of entries) (income[key] ??= []).push({ id: source.id, kind: source.kind, name, date: source.date, amount, prediction: true });
    }
  }
  return income;
}

/** Hard clears the weeks' farming takes, by day and stage id. */
export function farmedHardRuns(rows: readonly OutlookWeekRow[]): HardRunsByDay {
  const runs: HardRunsByDay = {};
  for (const row of rows) Object.assign(runs, row.farm.hardRuns);
  return runs;
}
