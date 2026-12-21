import { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useAppPreferencesStore } from '~/store/useAppPreferencesStore';
import { useIsHydrated } from '~/hooks/useIsHydrated';
import { localDateOf } from '~/features/inventory/logic/plannerDate';

const GMT9_ZONE = { timeZone: 'Asia/Tokyo' } as const;

/** A date (and optionally the time) in the viewer's timezone, or in UTC+9 when `forceGmt9`. */
export function formatDisplayDate(date: Date, forceGmt9: boolean, withTime = false, locale?: string): string {
  const options = forceGmt9 ? GMT9_ZONE : undefined;
  return withTime ? date.toLocaleString(locale, options) : date.toLocaleDateString(locale, options);
}

/** `M/D` of a moment in the viewer's timezone, or in UTC+9 when `forceGmt9`. */
export function formatDisplayShortDate(ms: number, forceGmt9: boolean): string {
  if (forceGmt9) {
    const d = new Date(ms + 9 * 3600_000);
    return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
  }
  const d = new Date(ms);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

/** `M/D HH:00` of a moment in the viewer's timezone, or in UTC+9 when `forceGmt9`. */
export function formatDisplayShortHour(ms: number, forceGmt9: boolean): string {
  const d = new Date(forceGmt9 ? ms + 9 * 3600_000 : ms);
  const [month, date, hours] = forceGmt9 ? [d.getUTCMonth(), d.getUTCDate(), d.getUTCHours()] : [d.getMonth(), d.getDate(), d.getHours()];
  return `${month + 1}/${date} ${String(hours).padStart(2, '0')}:00`;
}

/** Where a game day's content starts when a date has no time: events, raids and weeks turn over at 11:00 KST. */
export const CONTENT_START = '11:00:00';

/**
 * `YYYY-MM-DD` of a schedule time (KST wall clock) in the viewer's timezone, or in UTC+9 when `forceGmt9`.
 * A date without a time is taken to start at 11:00 KST.
 */
export function formatScheduleDay(time: string, forceGmt9: boolean): string {
  return localDateOf(time.length <= 10 ? `${time} ${CONTENT_START}` : time, forceGmt9);
}

/**
 * Formatter for schedule dates on screen. The server renders UTC+9, and the viewer's timezone replaces it once hydrated,
 * so the first client render matches the server HTML.
 */
export function useScheduleDay(): (time: string) => string {
  const forceGmt9 = useAppPreferencesStore((s) => s.forceGmt9);
  const hydrated = useIsHydrated();
  return useCallback((time: string) => formatScheduleDay(time, forceGmt9 || !hydrated), [forceGmt9, hydrated]);
}

/** `MM/DD` counterpart of `useScheduleDay`. */
export function useScheduleMonthDay(): (time: string) => string {
  const day = useScheduleDay();
  return useCallback((time: string) => day(time).slice(5).replace('-', '/'), [day]);
}

/** `YYYY-MM-DD` of a game day (it starts at 04:00 UTC+9) as the viewer's calendar day of that start, or unchanged when `forceGmt9`. */
export function formatGameDay(day: string, forceGmt9: boolean): string {
  return forceGmt9 ? day : localDateOf(`${day} 04:00:00`, false);
}

/** Formatter for game-day keys on screen, hydration-safe like `useScheduleDay`. */
export function useGameDay(): (day: string) => string {
  const forceGmt9 = useAppPreferencesStore((s) => s.forceGmt9);
  const hydrated = useIsHydrated();
  return useCallback((day: string) => formatGameDay(day, forceGmt9 || !hydrated), [forceGmt9, hydrated]);
}

/** `Intl` options that pin UTC+9 when it is forced or before hydration, and leave the viewer's timezone otherwise. */
export function useTimeZoneOption(): { timeZone?: string } {
  const forceGmt9 = useAppPreferencesStore((s) => s.forceGmt9);
  const hydrated = useIsHydrated();
  // Before hydration the server's UTC+9 output is what the first client render must match
  return forceGmt9 || !hydrated ? { timeZone: 'Asia/Tokyo' } : {};
}

/**
 * Date formatters for pages whose HTML is cached at the edge. The server and the first client render use UTC+9, which is the same
 * for every viewer, and the viewer's timezone replaces it once hydrated, unless UTC+9 is forced.
 */
export function useDisplayFormat() {
  const forceGmt9 = useAppPreferencesStore((s) => s.forceGmt9);
  const hydrated = useIsHydrated();
  const { i18n } = useTranslation();
  const gmt9 = forceGmt9 || !hydrated;
  const locale = i18n.language.replace('_', '-');
  return useMemo(
    () => ({
      date: (date: Date, withTime = false) => formatDisplayDate(date, gmt9, withTime, locale),
      shortDate: (ms: number) => formatDisplayShortDate(ms, gmt9),
    }),
    [gmt9, locale],
  );
}

const pad2 = (n: number) => String(n).padStart(2, '0');

/** `YYYY-MM-DDTHH:mm` of a GMT+9 wall clock (the stored form) as the viewer's wall clock for a `datetime-local` input, or unchanged when `forceGmt9`. */
export function gmt9ToInputValue(value: string, forceGmt9: boolean): string {
  if (forceGmt9 || !value) return value;
  const ms = Date.parse(`${value.slice(0, 16)}:00+09:00`);
  if (Number.isNaN(ms)) return value;
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

/** Inverse of `gmt9ToInputValue`: the viewer's wall clock from a `datetime-local` input back to the stored GMT+9 wall clock. */
export function inputValueToGmt9(value: string, forceGmt9: boolean): string {
  if (forceGmt9 || !value) return value;
  const ms = new Date(value).getTime();
  return Number.isNaN(ms) ? value : new Date(ms + 9 * 3600_000).toISOString().slice(0, 16);
}

/** Converters between the stored GMT+9 wall clock and a `datetime-local` input, hydration-safe like `useScheduleDay`. */
export function useDateTimeInput() {
  const forceGmt9 = useAppPreferencesStore((s) => s.forceGmt9);
  const hydrated = useIsHydrated();
  const gmt9 = forceGmt9 || !hydrated;
  return useMemo(() => ({ toInput: (value: string) => gmt9ToInputValue(value, gmt9), fromInput: (value: string) => inputValueToGmt9(value, gmt9) }), [gmt9]);
}
