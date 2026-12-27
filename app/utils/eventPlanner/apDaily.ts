// Pure AP supply model shared by the AP calculator tab and the resource efficiency chart.
import type { ApCalculatorConfig } from '~/types/minigame/apCalculator';

// AP generation per hour by cafe rank
const CAFE_AP_PER_HOUR = [0, 0, 0, 0, 0, 0, 19.49, 22.32, 25.15, 27.97, 30.8]; // Ranks 0 to 10
const AP_PER_MINUTE = 1 / 6;

export interface DailyBreakdown {
  natural: number;
  dailyQuests: number;
  cafe: number;
  gem: number;
  pvp: number;
  weekly: number;
  attendance: number;
  spendHard: number;
  spendExchange: number;
  spendMisc: number;
  total: number;
  apPackage: number;
}

/**
 * Game times are GMT+9 wall clocks. They are held as the same wall clock in UTC and read with the UTC getters,
 * so the result never depends on the viewer's timezone or its daylight saving.
 */
export const gmt9WallClock = (value: string): Date => new Date(value.length <= 10 ? value : `${value.replace(' ', 'T')}Z`);

/** The wall clock of a moment in GMT+9, held the way `gmt9WallClock` does. */
export const gmt9WallClockOf = (ms: number): Date => new Date(ms + 9 * 3600_000);

/** `YYYY-MM-DD` of a GMT+9 wall-clock date. */
export const toGmt9DateString = (date: Date): string => date.toISOString().slice(0, 10);

export interface DailyApResult {
  daily: Record<string, DailyBreakdown>;
  total: number;
}

export function computeDailyAp(config: ApCalculatorConfig): DailyApResult {
  const dailyBreakdown: Record<string, DailyBreakdown> = {};
  let totalAp = 0;
  const start = gmt9WallClock(config.startDate);
  const end = gmt9WallClock(config.endDate);
  const attendanceBaseDate = gmt9WallClock(config.attendanceStartDate);

  const apPackageEffectiveDays = new Set<string>();
  const sortedPackageDates = [...config.apPackageDates].sort();
  let lastPackageEndDate: Date | null = null;

  sortedPackageDates.forEach((startDateStr) => {
    const packageStartDate = gmt9WallClock(startDateStr);
    // Adjust start date because a new package cannot be started before the previous package ends
    if (lastPackageEndDate && packageStartDate <= lastPackageEndDate) {
      packageStartDate.setTime(lastPackageEndDate.getTime() + 24 * 60 * 60 * 1000); // Start from the next day
    }

    for (let i = 0; i < 14; i++) {
      const effectiveDate = new Date(packageStartDate);
      effectiveDate.setUTCDate(effectiveDate.getUTCDate() + i);
      apPackageEffectiveDays.add(toGmt9DateString(effectiveDate));
    }
    // Record the end date (14 days later) of the current package
    lastPackageEndDate = new Date(packageStartDate);
    lastPackageEndDate.setUTCDate(lastPackageEndDate.getUTCDate() + 13);
  });

  // const totalDurationMinutes = Math.max(0, (end.getTime() - start.getTime()) / (1000 * 60));
  // totalAp += totalDurationMinutes * AP_PER_MINUTE;

  totalAp = Object.values(dailyBreakdown).reduce((sum, daily) => sum + daily.total, 0);
  totalAp += config.bonusAp;

  const loopStartDate = new Date(start);
  loopStartDate.setUTCHours(0, 0, 0, 0);

  for (let d = new Date(loopStartDate); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
    // const dateString = d.toISOString().slice(0, 10);
    const dateString = toGmt9DateString(d);
    const isFirstDay = dateString === toGmt9DateString(start);
    const isLastDay = dateString === toGmt9DateString(end);

    const daily: DailyBreakdown = {
      natural: 0,
      dailyQuests: 170,
      cafe: 0,
      gem: config.gemRefills * 120,
      pvp: config.pvpRefills * 90,
      weekly: 0,
      attendance: 0,
      spendHard: config.hardStages * 20,
      spendExchange: config.exchangeRuns * config.exchangeCost,
      spendMisc: config.miscDailySpend,
      total: 0,
      apPackage: apPackageEffectiveDays.has(dateString) ? 150 : 0,
    };

    if (isFirstDay && isLastDay) {
      // If the event ends within a day
      const durationMinutes = (end.getTime() - start.getTime()) / (1000 * 60);
      daily.natural = durationMinutes * AP_PER_MINUTE;
      const startHour = start.getUTCHours();
      const endHour = end.getUTCHours();
      daily.cafe = Math.max(0, endHour - (startHour + 1) + 1) * CAFE_AP_PER_HOUR[config.cafeRank];
      daily.spendHard = 0;
      daily.spendExchange = 0;
      daily.spendMisc = 0;
    } else if (isFirstDay) {
      // First day
      const minutesInDay = 24 * 60 - (start.getUTCHours() * 60 + start.getUTCMinutes());
      daily.natural = minutesInDay * AP_PER_MINUTE;
      daily.cafe = (24 - (start.getUTCHours() + 1)) * CAFE_AP_PER_HOUR[config.cafeRank];
      daily.spendHard = 0;
      daily.spendExchange = 0;
      daily.spendMisc = 0;
    } else if (isLastDay) {
      // Last day
      const minutesInDay = end.getUTCHours() * 60 + end.getUTCMinutes();
      daily.natural = minutesInDay * AP_PER_MINUTE;
      daily.cafe = end.getUTCHours() * CAFE_AP_PER_HOUR[config.cafeRank];
      daily.spendHard = 0;
      daily.spendExchange = 0;
      daily.spendMisc = 0;
    } else {
      // Middle day
      daily.natural = 24 * 60 * AP_PER_MINUTE;
      daily.cafe = 24 * CAFE_AP_PER_HOUR[config.cafeRank];
    }

    const dayOfWeek = d.getUTCDay();
    if (dayOfWeek === 2) daily.weekly = 150;
    else if (dayOfWeek === 5) daily.weekly = 200;

    const diffTime = d.getTime() - attendanceBaseDate.getTime();
    const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
    const currentAttendanceDay = config.attendanceStartDay + diffDays;

    if (currentAttendanceDay > 0) {
      const cycleDay = (currentAttendanceDay - 1) % 10;
      if (cycleDay === 3) daily.attendance = 50;
      else if (cycleDay === 8) daily.attendance = 100;
    }

    const gains = daily.natural + daily.dailyQuests + daily.cafe + daily.gem + daily.pvp + daily.weekly + daily.attendance + daily.apPackage;
    const spends = daily.spendHard + daily.spendExchange + daily.spendMisc;
    daily.total = Math.round(gains - spends);

    dailyBreakdown[dateString] = daily;
    totalAp += daily.total;
  }

  return { daily: dailyBreakdown, total: Math.round(totalAp) };
}

export interface ApTimelineEntry {
  date: string;
  dailyAp: number;
  cumulativeAp: number;
}

/** Day-by-day net AP with a running total; `bonusAp` is counted up front, matching the calculator's total. */
export function buildApTimeline(result: DailyApResult, bonusAp: number): ApTimelineEntry[] {
  let cumulativeAp = bonusAp;
  return Object.entries(result.daily).map(([date, d]) => {
    cumulativeAp += d.total;
    return { date, dailyAp: d.total, cumulativeAp };
  });
}

/** First date by whose end `ap` has been accumulated, or null if the supply never reaches it. */
export function dateReachingAp(timeline: ApTimelineEntry[], ap: number): string | null {
  return timeline.find((e) => e.cumulativeAp >= ap)?.date ?? null;
}

type DailyCurvePoint = { ap: number; amount: number | null; dates?: string[] };

/** Give every end-of-day AP budget a tooltip sample without changing the plotted line. */
export function addDailyCurvePoints(curve: readonly DailyCurvePoint[], timeline: readonly ApTimelineEntry[]): DailyCurvePoint[] {
  const datesByAp = new Map<number, string[]>();
  for (const { date, cumulativeAp } of timeline) {
    const dates = datesByAp.get(cumulativeAp) ?? [];
    dates.push(date);
    datesByAp.set(cumulativeAp, dates);
  }

  const points = curve.map((point) => ({ ...point, dates: datesByAp.get(point.ap) }));
  const sampledAp = new Set(curve.map((point) => point.ap));
  for (const [ap, dates] of datesByAp) {
    if (sampledAp.has(ap)) continue;
    const nextIndex = curve.findIndex((point) => point.ap > ap);
    if (nextIndex <= 0) continue;
    const previous = curve[nextIndex - 1];
    const next = curve[nextIndex];
    if (previous.amount === null || next.amount === null) continue;
    const fraction = (ap - previous.ap) / (next.ap - previous.ap);
    points.push({ ap, amount: previous.amount + fraction * (next.amount - previous.amount), dates });
  }
  return points.sort((a, b) => a.ap - b.ap);
}
