import type { GameServer } from '~/types/data';

const HOUR_MS = 3600_000;
const DAY_MS = 24 * HOUR_MS;
const WEEK_MS = 7 * DAY_MS;
const GMT9_OFFSET_MS = 9 * HOUR_MS;
// Weeks start at 04:00 KST, matching the Gantt's weekly gridlines
const WEEK_START_HOUR_MS = 4 * HOUR_MS;

/** Weekday the game week starts on, as in the Gantt's weekly gridlines: Tuesday on KR, Wednesday on JP. */
const weekStartDay = (server: GameServer) => (server === 'kr' ? 2 : 3);

/**
 * Start of the game week containing `ms`, in KST so the server render and every viewer agree.
 * The week turns over at 04:00 KST on Tuesday (KR) or Wednesday (JP).
 */
export function weekStartMs(ms: number, server: GameServer): number {
  // Whole KST days since the epoch, counted from 04:00 KST
  const dayIndex = Math.floor((ms + GMT9_OFFSET_MS - WEEK_START_HOUR_MS) / DAY_MS);
  // 1970-01-01 was a Thursday (weekday 4)
  const weekday = (dayIndex + 4) % 7;
  const back = (weekday - weekStartDay(server) + 7) % 7;
  return (dayIndex - back) * DAY_MS + WEEK_START_HOUR_MS - GMT9_OFFSET_MS;
}

export interface WeekGroup<T> {
  /** 0 is the current week, 1 the next one, -1 the previous one, ... */
  offset: number;
  startMs: number;
  items: T[];
}

/** Start of the week `offset` weeks away from the one containing `now`. */
export const weekStartAt = (now: number, server: GameServer, offset: number) => weekStartMs(now, server) + offset * WEEK_MS;

/** How many weeks the week containing `ms` is away from the one containing `now` (negative for earlier weeks). */
export const weekOffsetOf = (ms: number, now: number, server: GameServer) => Math.round((weekStartMs(ms, server) - weekStartMs(now, server)) / WEEK_MS);

/**
 * Groups items by the week they start in, counted from the current week.
 * Items still running now are put in the current week even if they started earlier, so each item shows once.
 */
export function groupByWeek<T>(items: readonly T[], now: number, server: GameServer, getRange: (item: T) => { start: number; end: number }): WeekGroup<T>[] {
  const currentStart = weekStartMs(now, server);
  const groups = new Map<number, T[]>();
  const sorted = items
    .map((item) => {
      const { start, end } = getRange(item);
      return { item, start, end };
    })
    .sort((a, b) => a.start - b.start || a.end - b.end);
  for (const { item, start, end } of sorted) {
    const startOffset = Math.floor((start - currentStart) / WEEK_MS);
    const offset = end > now ? Math.max(0, startOffset) : startOffset;
    const group = groups.get(offset);
    if (group) group.push(item);
    else groups.set(offset, [item]);
  }
  return [...groups.entries()].sort(([a], [b]) => a - b).map(([offset, groupItems]) => ({ offset, startMs: currentStart + offset * WEEK_MS, items: groupItems }));
}
