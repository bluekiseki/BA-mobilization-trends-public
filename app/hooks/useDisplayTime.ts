import { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useAppPreferencesStore } from '~/store/useAppPreferencesStore';
import { useIsHydrated } from '~/hooks/useIsHydrated';
import { formatDisplayDate, formatDisplayShortDate, formatScheduleDay, formatGameDay, gmt9ToInputValue, inputValueToGmt9 } from '~/utils/displayTime';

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

/** Converters between the stored GMT+9 wall clock and a `datetime-local` input, hydration-safe like `useScheduleDay`. */
export function useDateTimeInput() {
  const forceGmt9 = useAppPreferencesStore((s) => s.forceGmt9);
  const hydrated = useIsHydrated();
  const gmt9 = forceGmt9 || !hydrated;
  return useMemo(() => ({ toInput: (value: string) => gmt9ToInputValue(value, gmt9), fromInput: (value: string) => inputValueToGmt9(value, gmt9) }), [gmt9]);
}
