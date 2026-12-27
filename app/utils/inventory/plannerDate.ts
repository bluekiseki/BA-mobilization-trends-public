/** Local calendar day in the viewer's timezone. */
export function todayISODate(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

const GMT9_OFFSET_MS = 9 * 3600_000;

/** Milliseconds of a schedule time; times written without an offset are KST, the game's clock. */
export function scheduleMs(time: string): number {
  if (/(?:[zZ]|[+-]\d\d:?\d\d)$/.test(time)) return Date.parse(time);
  const local = time.length === 10 ? `${time}T00:00:00` : time.replace(' ', 'T');
  return Date.parse(`${local}+09:00`);
}

/** The viewer's local calendar day of a schedule time, or the UTC+9 one when `forceGmt9`. For display only: comparisons use the KST days. */
export function localDateOf(time: string, forceGmt9 = false): string {
  const ms = scheduleMs(time);
  if (forceGmt9) return gmt9Date(ms);
  const at = new Date(ms);
  return `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`;
}

/** KST calendar day of a moment. */
export const gmt9Date = (ms: number) => new Date(ms + GMT9_OFFSET_MS).toISOString().slice(0, 10);

/** Today in KST whatever the viewer's timezone: the game's days and weeks run on Korean time. */
export const todayGmt9Date = () => gmt9Date(Date.now());

/** Events, raids and weeks turn over at 11:00 KST. */
export const CONTENT_RESET_MS = 11 * 3600_000;

/**
 * The KST day whose content is running now: before 11:00 KST it is still yesterday's, so on a Tuesday morning the week
 * that ends that day still shows.
 */
export const contentTodayGmt9Date = (now = Date.now()) => gmt9Date(now - CONTENT_RESET_MS);

/** Daily tickets and limits refill at 04:00 KST. */
export const DAILY_RESET_MS = 4 * 3600_000;

/** The KST day whose daily refill is current: before 04:00 KST it is still yesterday's. */
export const dailyResetGmt9Date = (now = Date.now()) => gmt9Date(now - DAILY_RESET_MS);
