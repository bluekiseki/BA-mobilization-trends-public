import { create } from 'zustand';
import type { AutoIncomeApSettings, AutoIncomeProgress, AutoIncomeSettings, AutoIncomeStrategy } from '~/features/event-planner/logic/eventAutoIncome';
import type { ShopGoodsKind } from '~/features/event-planner/logic/shopPurchaseAll';
import type { ScheduleItemV2 } from '~/utils/calender.data.v2';
import type { LeftoverDest } from '~/features/inventory/logic/supplyOutlook';
import { gmt9Date, scheduleMs } from '~/features/inventory/logic/plannerDate';
import { DEFAULT_DUNGEON_SETTINGS, scrimmageApSpend } from '~/utils/dungeonTickets';

// Trial settings for estimating event income with the resource efficiency model. This store keeps only the heavy
// per-event and per-week overrides, in memory (reset on reload); the lighter settings live in the synced resource
// plan (see autoEventIncomeSettings.ts).

/** The AP calculator tab's defaults (getDefaultApConfig), without the AP package; scrimmage runs follow the dungeon settings. */
export const DEFAULT_AUTO_INCOME_AP: AutoIncomeApSettings = {
  cafeRank: 10,
  gemRefills: 3,
  pvpRefills: 0,
  hardStages: 3,
  ...scrimmageApSpend(DEFAULT_DUNGEON_SETTINGS),
  miscDailySpend: 0,
  apPackage: false,
};

/** What the player has collected of an event already running; first clears default to claimed, shops to not bought. */
export type EventProgressOverrides = { firstClaimed?: boolean; boughtShopTypes?: ShopGoodsKind[] };

// Refills are not per event: an event follows the outlook weeks it runs in.
export type AutoIncomeEventOverrides = Partial<Omit<AutoIncomeSettings, 'highAreaFirst'>> & EventProgressOverrides;

/** Settings of one outlook week (keyed by its first day); missing fields fall back to the defaults. */
export type WeekOverrides = Partial<Pick<AutoIncomeApSettings, 'gemRefills' | 'pvpRefills'>> & { dest?: LeftoverDest };

/** off: event income follows the synced event mode. unplanned: saved plans stay, other events are estimated. all: every event is estimated. */
export type AutoIncomeMode = 'off' | 'unplanned' | 'all';

interface AutoEventIncomeState {
  /** Per-event overrides keyed by event id; missing fields fall back to the defaults. */
  byEvent: Record<string, AutoIncomeEventOverrides>;
  weeks: Record<string, WeekOverrides>;
  updateEvent: (eventId: number, patch: AutoIncomeEventOverrides) => void;
  updateWeek: (start: string, patch: WeekOverrides) => void;
}

export const useAutoEventIncomeStore = create<AutoEventIncomeState>()((set) => ({
  byEvent: {},
  weeks: {},
  updateEvent: (eventId, patch) => set((s) => ({ byEvent: { ...s.byEvent, [eventId]: { ...s.byEvent[eventId], ...patch } } })),
  updateWeek: (start, patch) => set((s) => ({ weeks: { ...s.weeks, [start]: { ...s.weeks[start], ...patch } } })),
}));

/** Events that hand out a student are farmed over and over for it, so they default to the repeat strategy. */
export function defaultAutoIncomeStrategy(item: Pick<ScheduleItemV2, 'details'>): AutoIncomeStrategy {
  return item.details?.studentId ? 'repeat' : 'fixedOnly';
}

/** The settings an event is computed with: its overrides over the defaults. */
export function resolveAutoIncomeSettings(overrides: AutoIncomeEventOverrides | undefined, item: Pick<ScheduleItemV2, 'details'>, highAreaFirst: boolean): AutoIncomeSettings {
  return { strategy: overrides?.strategy ?? defaultAutoIncomeStrategy(item), shopTypes: overrides?.shopTypes ?? null, targetKey: overrides?.targetKey ?? null, highAreaFirst };
}

/** An event that began before `today` (KST date): most players have its first clears, so that is the default. */
export function resolveAutoIncomeProgress(overrides: EventProgressOverrides | undefined, item: Pick<ScheduleItemV2, 'startTime'>, today: string): AutoIncomeProgress | undefined {
  const start = gmt9Date(scheduleMs(item.startTime));
  if (start >= today) return undefined;
  const daysIn = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000);
  return { firstClaimed: overrides?.firstClaimed ?? true, bought: overrides?.boughtShopTypes ?? [], daysIn };
}
