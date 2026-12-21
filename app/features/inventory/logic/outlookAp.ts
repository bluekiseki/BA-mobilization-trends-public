import { computeDailyAp } from '~/features/event-planner/logic/apDaily';
import type { AutoIncomeApSettings } from '~/features/event-planner/logic/eventAutoIncome';
import type { WeekOverrides } from '~/store/planner/useAutoEventIncomeStore';
import type { ScheduleItemV2 } from '~/utils/calender.data.v2';
import type { RewardServer } from '~/utils/itemOutlook';
import { getDefaultApConfig } from '~/utils/ApCalculatorConfig';
import { isoAddDays } from '~/utils/dateUtils';
import { CONTENT_RESET_MS, gmt9Date, scheduleMs } from './plannerDate';
import { buildWeeks, spreadEventAp } from './supplyOutlook';

export const WEEK_START_DAY: Record<RewardServer, number> = { kr: 2, jp: 3 };
const AP_PACKAGE_DAYS = 14;
const DAY_MS = 24 * 3600_000;

export const dateOf = (time: string) => gmt9Date(scheduleMs(time));
export const endDateOf = (item: ScheduleItemV2) => (item.endTime ? gmt9Date(scheduleMs(item.endTime) - CONTENT_RESET_MS) : dateOf(item.startTime));

function daysBetween(start: string, end: string): string[] {
  const days: string[] = [];
  for (let day = start; day <= end; day = isoAddDays(day, 1)) days.push(day);
  return days;
}

export function remainingEventDays(item: ScheduleItemV2, today: string) {
  const start = gmt9Date(scheduleMs(item.startTime) - CONTENT_RESET_MS);
  const end = item.endTime ? gmt9Date(scheduleMs(item.endTime) - CONTENT_RESET_MS - 1) : start;
  return daysBetween(start > today ? start : today, end);
}

/** AP a saved plan uses in total: the stored `apUsed`, or the AP cost kept in `spent` by totals saved before it existed. */
export function savedPlanAp(cached: { apUsed?: number; spent: Record<string, { amount: number }> } | undefined) {
  return cached?.apUsed ?? cached?.spent.Currency_5?.amount ?? 0;
}

export function plannedEventApRemaining(item: ScheduleItemV2, today: string, totalAp: number, now?: number) {
  if (now !== undefined && item.endTime) {
    const start = scheduleMs(item.startTime);
    const end = scheduleMs(item.endTime);
    if (end > start) return (totalAp * Math.max(0, end - Math.max(now, start))) / (end - start);
  }
  const all = daysBetween(dateOf(item.startTime), endDateOf(item)).length;
  return all > 0 ? (totalAp * remainingEventDays(item, today).length) / all : 0;
}

export const outlookRefills = (ap: AutoIncomeApSettings, overrides?: WeekOverrides) => ({
  gemRefills: overrides?.gemRefills ?? ap.gemRefills,
  pvpRefills: overrides?.pvpRefills ?? ap.pvpRefills,
});

/** Daily AP shared by the estimator and ledger, with the current content day prorated from the forecast time. */
export function buildOutlookApDays(today: string, until: string, server: RewardServer, ap: AutoIncomeApSettings, overrides: Readonly<Record<string, WeekOverrides>>, now?: number) {
  const weeks = buildWeeks(today, until, WEEK_START_DAY[server]);
  const apPackageDates: string[] = [];
  if (ap.apPackage) for (let day = today; day <= until; day = isoAddDays(day, AP_PACKAGE_DAYS)) apPackageDates.push(`${day}T00:00`);

  const entries = weeks.flatMap((week) => {
    const refills = outlookRefills(ap, overrides[week.start]);
    const { daily } = computeDailyAp({
      ...getDefaultApConfig(`${isoAddDays(week.start, -1)}T23:00`, `${isoAddDays(week.end, 1)}T01:00`),
      ...refills,
      cafeRank: ap.cafeRank,
      hardStages: ap.hardStages,
      exchangeRuns: ap.exchangeRuns,
      exchangeCost: ap.exchangeCost,
      miscDailySpend: ap.miscDailySpend,
      attendanceStartDate: `${today}T00:00`,
      attendanceStartDay: 1,
      apPackageDates,
    });
    return week.days
      .filter((day) => day >= today && day <= until)
      .map((day) => {
        const reset = scheduleMs(day) + CONTENT_RESET_MS;
        const end = reset + DAY_MS;
        const start = Math.min(end, Math.max(reset, now ?? reset));
        const fraction = (end - start) / DAY_MS;
        // Scrimmages are taken to run at the content reset (11:00 KST), so once today's content day has begun its runs
        // are done: the part of today left keeps their AP.
        const scrimmageDone = start > reset ? (daily[day]?.spendExchange ?? 0) : 0;
        return [day, { ...refills, supply: ((daily[day]?.total ?? 0) + scrimmageDone) * fraction, start, end }] as const;
      });
  });
  return Object.fromEntries(entries);
}

/** Lowest and highest refills of each kind over some days. */
export type RefillRange = { gemRefills: [number, number]; pvpRefills: [number, number] };

/** Refills of the outlook weeks an event's days left fall in (its first day if none are left): the event follows them. */
export function eventRefillRange(item: ScheduleItemV2, today: string, server: RewardServer, ap: AutoIncomeApSettings, overrides: Readonly<Record<string, WeekOverrides>>): RefillRange {
  const left = remainingEventDays(item, today);
  const days = left.length > 0 ? left : [dateOf(item.startTime)];
  const range: RefillRange = { gemRefills: [Infinity, -Infinity], pvpRefills: [Infinity, -Infinity] };
  for (const week of buildWeeks(days[0], days[days.length - 1], WEEK_START_DAY[server])) {
    const refills = outlookRefills(ap, overrides[week.start]);
    for (const kind of ['gemRefills', 'pvpRefills'] as const) {
      range[kind] = [Math.min(range[kind][0], refills[kind]), Math.max(range[kind][1], refills[kind])];
    }
  }
  return range;
}

/** Each estimated event's AP by day: the day's supply less the saved plans' AP, shared by the events open at once. */
export function allocateAutoEventAp(
  events: readonly { days: readonly string[]; opens?: number; closes?: number }[],
  supplyByDay: ReturnType<typeof buildOutlookApDays>,
  planned: readonly { days: readonly string[]; ap: number }[] = [],
): Record<string, number>[] {
  const allocations = events.map((): Record<string, number> => ({}));
  const supplyAmounts = Object.fromEntries(Object.entries(supplyByDay).map(([day, { supply }]) => [day, supply]));
  const plannedByDay: Record<string, number> = {};
  for (const { days, ap } of planned) {
    for (const [day, amount] of Object.entries(spreadEventAp(ap, days, supplyAmounts))) {
      plannedByDay[day] = (plannedByDay[day] ?? 0) + amount;
    }
  }

  for (const [day, supply] of Object.entries(supplyByDay)) {
    const active = events.flatMap(({ days, opens, closes }, index) => {
      if (!days.includes(day)) return [];
      const start = Math.max(supply.start, opens ?? supply.start);
      const end = Math.min(supply.end, closes ?? supply.end);
      return start < end ? [{ index, start, end }] : [];
    });
    const available = Math.max(0, supply.supply - (plannedByDay[day] ?? 0));
    const boundaries = [...new Set(active.flatMap(({ start, end }) => [start, end]))].sort((a, b) => a - b);
    for (let index = 1; index < boundaries.length; index++) {
      const start = boundaries[index - 1];
      const end = boundaries[index];
      const concurrent = active.filter((event) => event.start <= start && end <= event.end);
      for (const event of concurrent) {
        const portion = (end - start) / (supply.end - supply.start);
        const result = allocations[event.index];
        result[day] = (result[day] ?? 0) + (available * portion) / concurrent.length;
      }
    }
  }
  return allocations;
}
