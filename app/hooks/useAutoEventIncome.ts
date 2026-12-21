import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import type { AutoIncomeApSettings, AutoIncomeJob, AutoIncomeProgress, AutoIncomeResult, AutoIncomeSettings, ItemSourceSummary } from '~/features/event-planner/logic/eventAutoIncome';
import { useAutoIncomeSettings } from '~/store/planner/autoEventIncomeSettings';
import { type AutoIncomeMode, resolveAutoIncomeProgress, resolveAutoIncomeSettings, useAutoEventIncomeStore } from '~/store/planner/useAutoEventIncomeStore';
import { useEventPlanStore } from '~/store/planner/useEventPlanStore';
import { useGlobalStore } from '~/store/planner/useGlobalStore';
import { useResourcePlanStore } from '~/store/planner/useResourcePlanStore';
import { useLocalStorage } from '~/hooks/useLocalStorage';
import { virtualIdStart, type CustomBanners } from '~/schemas/customBanners';
import { gmt9Date, scheduleMs } from '~/features/inventory/logic/plannerDate';
import { allocateAutoEventAp, buildOutlookApDays, endDateOf, eventRefillRange, plannedEventApRemaining, remainingEventDays, savedPlanAp, type RefillRange } from '~/features/inventory/logic/outlookAp';
import type { BannerStrategy } from '~/types/gacha';
import type { ScheduleItemV2 } from '~/utils/calender.data.v2';
import { isUpcoming, scheduleEventId, sortIncomes, type IncomeByKey } from '~/utils/itemOutlook';
import type { EventIncomeWorkerJob, EventIncomeWorkerRequest, EventIncomeWorkerResponse, EventItemSourcesJob } from '~/workers/eventIncome.worker';
import EventIncomeWorker from '~/workers/eventIncome.worker?worker';

export type AutoIncomeStatus = { state: 'pending' } | { state: 'done'; result: AutoIncomeResult } | { state: 'error'; error: string };

export interface AutoIncomeRow {
  item: ScheduleItemV2;
  eventId: number;
  /** The event has a saved event plan. */
  hasPlan: boolean;
  /** The saved plan's result is used: the event has one and is not picked for the estimate (or the "all" mode is off). */
  planned: boolean;
  included: boolean;
  settings: AutoIncomeSettings;
  ap: AutoIncomeApSettings;
  /** Refills of the outlook weeks the event's days left fall in; the event follows them. */
  refills: RefillRange;
  apByDay: Readonly<Record<string, number>>;
  plannedAp: number;
  /** Set when the event is already running: what is taken as collected. */
  progress: AutoIncomeProgress | undefined;
  /** null while the event is not estimated (planned, not picked, or the trial is off). */
  status: AutoIncomeStatus | null;
  /** The event's last finished result under any settings, so its shop and target lists stay while new settings run. */
  latest: AutoIncomeResult | null;
}

// Results by job key, shared by every hook instance (the inventory page and its settings dialog read the same jobs).
// Capped: the oldest keys (settings or budgets no view asks for any more) go first.
const results = new Map<string, Exclude<AutoIncomeStatus, { state: 'pending' }>>();
const MAX_RESULTS = 200;
// Item source lookups by job key (prefixed, so an error response finds its map). A failure is kept: the event has no data.
const SOURCES_KEY_PREFIX = 'sources:';
const sourceResults = new Map<string, ItemSourceSummary | null>();
const latestByEvent = new Map<number, AutoIncomeResult>();
const listeners = new Set<() => void>();
const HOUR_MS = 3600_000;
let version = 0;
let worker: Worker | null = null;

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getWorker(): Worker | null {
  if (worker) return worker;
  try {
    worker = new EventIncomeWorker();
  } catch {
    return null;
  }
  worker.onmessage = ({ data }: MessageEvent<EventIncomeWorkerResponse>) => {
    if (data.key.startsWith(SOURCES_KEY_PREFIX)) {
      sourceResults.set(data.key, data.status === 'sources' ? data.result : null);
      notify();
      return;
    }
    if (data.status === 'sources') return;
    results.set(data.key, data.status === 'done' ? { state: 'done', result: data.result } : { state: 'error', error: data.error });
    for (const key of results.keys()) {
      if (results.size <= MAX_RESULTS) break;
      results.delete(key);
    }
    if (data.status === 'done') {
      latestByEvent.set(data.result.eventId, data.result);
      retries.delete(data.key);
    } else scheduleRetry(data.key);
    notify();
  };
  return worker;
}

// Jobs each mounted hook still waits for. The worker keeps only the newest list it gets, so every post carries the
// jobs of all instances (the outlook, the expected income and the dialog share the worker).
const wantedByInstance = new Map<symbol, EventIncomeWorkerJob[]>();
const wantedSourcesByInstance = new Map<symbol, EventItemSourcesJob[]>();

/** `evenEmpty` posts an empty list too, which clears the queue of jobs no view waits for any more. */
function postWanted(evenEmpty = false) {
  const jobs = new Map<string, EventIncomeWorkerJob>();
  for (const list of wantedByInstance.values()) for (const job of list) if (!results.has(job.key)) jobs.set(job.key, job);
  if (jobs.size === 0 && (!evenEmpty || !worker)) return;
  getWorker()?.postMessage({ type: 'run', jobs: [...jobs.values()] } satisfies EventIncomeWorkerRequest);
}

function postWantedSources(evenEmpty = false) {
  const jobs = new Map<string, EventItemSourcesJob>();
  for (const list of wantedSourcesByInstance.values()) for (const job of list) if (!sourceResults.has(job.key)) jobs.set(job.key, job);
  if (jobs.size === 0 && (!evenEmpty || !worker)) return;
  getWorker()?.postMessage({ type: 'sources', jobs: [...jobs.values()] } satisfies EventIncomeWorkerRequest);
}

function notify() {
  version++;
  for (const listener of listeners) listener();
}

// A failed job (e.g. a network error, which the worker does not cache) is cleared after a growing delay, so the hooks
// send it again. The attempts are capped, since an error that repeats (bad event data) would otherwise loop forever.
const RETRY_DELAYS_MS = [5_000, 15_000, 45_000];
const retries = new Map<string, number>();

function scheduleRetry(key: string) {
  const attempt = retries.get(key) ?? 0;
  if (attempt >= RETRY_DELAYS_MS.length) return;
  retries.set(key, attempt + 1);
  setTimeout(() => {
    if (results.get(key)?.state !== 'error') return;
    results.delete(key);
    notify();
  }, RETRY_DELAYS_MS[attempt]);
}

/** Gacha-planned banners as [KST start day, student ids]: active banners and their students not set to skip. Saved
 *  strategies are keyed `${server}_${bannerType}_${roster}_${startMs}` (see the gacha planner); custom banners are keyed
 *  `custom:${GL|JP}:${id}` and take their start day from the saved custom banner definition. */
function plannedPulls(strategies: Readonly<Record<string, BannerStrategy>>, customBanners: CustomBanners, server: 'kr' | 'jp'): [string, string[]][] {
  const prefix = `${server.toUpperCase()}_`;
  const customPrefix = `custom:${server === 'jp' ? 'JP' : 'GL'}:`;
  const customStart = new Map((customBanners[server === 'jp' ? 'JP' : 'GL'] ?? []).map((banner) => [banner.id, banner.startDate]));
  return Object.entries(strategies).flatMap(([key, strategy]) => {
    const isCustom = key.startsWith(customPrefix);
    if ((!isCustom && !key.startsWith(prefix)) || !strategy.isActive) return [];
    // Virtual (custom) pickups have no growth plan, so they never count toward the bonus.
    const ids = Object.values(strategy.studentConfigs).flatMap((config) => (config.mode === 'skip' || config.studentId >= virtualIdStart ? [] : [String(config.studentId)]));
    if (ids.length === 0) return [];
    if (isCustom) {
      const day = customStart.get(key.slice(customPrefix.length));
      return day ? [[day, ids] as [string, string[]]] : [];
    }
    const startMs = Number(key.slice(key.lastIndexOf('_') + 1));
    if (!Number.isFinite(startMs)) return [];
    // The gacha planner makes the start ms by reading the pickup's KST wall time ("2026-12-01 11:00") in the viewer's
    // timezone, so the local calendar day of that ms gives back the KST day.
    const at = new Date(startMs);
    const day = `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`;
    return [[day, ids] as [string, string[]]];
  });
}

/** Students the event bonus counts: everyone with a growth plan, plus students planned in the gacha on a banner opening by the event's start. */
function bonusStudentIds(planStudentIds: readonly string[], pulls: readonly [string, string[]][], eventStart: string): string[] {
  const ids = new Set(planStudentIds);
  const startDay = gmt9Date(scheduleMs(eventStart));
  for (const [day, students] of pulls) if (day <= startDay) for (const id of students) ids.add(id);
  return [...ids].sort();
}

/** Builds the estimate job of an event from the saved estimate settings; also used for item lookups, so both share one model. */
function useAutoIncomeJobFor(today: string): (item: ScheduleItemV2, eventId: number) => AutoIncomeJob {
  const { ap, highAreaFirst } = useAutoIncomeSettings();
  const byEvent = useAutoEventIncomeStore((s) => s.byEvent);
  const growthPlans = useGlobalStore((s) => s.growthPlans);
  const server = useResourcePlanStore((s) => s.server);
  const [strategies] = useLocalStorage<Record<string, BannerStrategy>>('gacha_strategies_v3', {});
  const [gachaPrefs] = useLocalStorage<{ customBanners?: CustomBanners }>('gacha_prefs_v1', {});
  const customBanners = gachaPrefs.customBanners;
  const pulls = useMemo(() => plannedPulls(strategies, customBanners ?? {}, server), [strategies, customBanners, server]);
  const planStudentIds = useMemo(() => [...new Set(growthPlans.flatMap((plan) => (plan.studentId == null ? [] : [String(plan.studentId)])))], [growthPlans]);
  return useCallback(
    (item, eventId) => {
      const progress = resolveAutoIncomeProgress(byEvent[eventId], item, today);
      return {
        eventId,
        // The schedule's run of the event; the event data only has the dates of its first release.
        window: { open: item.startTime, close: item.endTime ?? item.startTime },
        settings: resolveAutoIncomeSettings(byEvent[eventId], item, highAreaFirst),
        bonusStudentIds: bonusStudentIds(planStudentIds, pulls, item.startTime),
        // The AP budget comes from the outlook weeks (apBudget); these defaults only serve a job without one.
        ap,
        ...(progress ? { progress } : {}),
      };
    },
    [byEvent, today, highAreaFirst, planStudentIds, pulls, ap],
  );
}

interface UseAutoEventIncomeOptions {
  events: ScheduleItemV2[];
  today: string;
  now?: number;
  getTitle: (item: ScheduleItemV2) => string;
}

/**
 * Upcoming events estimated with the resource efficiency model in a worker while the trial is on: the picked events
 * without a saved plan, or every picked event in the "all" mode. `income` lists each finished event's yield on its start date.
 */
export function useAutoEventIncome({ events, today, now, getTitle }: UseAutoEventIncomeOptions): { mode: AutoIncomeMode; rows: AutoIncomeRow[]; income: IncomeByKey } {
  const { mode, included, ap } = useAutoIncomeSettings();
  const weeks = useAutoEventIncomeStore((s) => s.weeks);
  // Today's AP is prorated by the time left, which would give every job a new budget (and a rerun) at each refresh of
  // `now`; on the hour, it changes once an hour.
  const apNow = now === undefined ? undefined : Math.floor(now / HOUR_MS) * HOUR_MS;
  const server = useResourcePlanStore((s) => s.server);
  const eventPlans = useEventPlanStore((s) => s.plans);
  const jobFor = useAutoIncomeJobFor(today);
  const resultsVersion = useSyncExternalStore(
    subscribe,
    () => version,
    () => 0,
  );

  const candidates = useMemo(
    () =>
      events.flatMap((item) => {
        const eventId = scheduleEventId(item);
        if (eventId === null || !isUpcoming(item, today)) return [];
        if (now !== undefined && item.endTime && scheduleMs(item.endTime) <= now) return [];
        // Events with a saved plan keep using the plan's own result unless picked for the estimate. The "all" mode picks
        // them by default; with the estimate off every plan counts, whatever is still picked.
        const hasPlan = !!eventPlans[String(eventId)]?.cachedTotalItems?.gained;
        const isIncluded = included[eventId] ?? (mode === 'all' && hasPlan);
        const planned = hasPlan && (mode === 'off' || !isIncluded);
        const cached = eventPlans[String(eventId)]?.cachedTotalItems;
        const plannedAp = planned ? plannedEventApRemaining(item, today, savedPlanAp(cached), now) : 0;
        const eventJob = jobFor(item, eventId);
        const job: AutoIncomeJob | null = mode !== 'off' && isIncluded ? eventJob : null;
        return [{ item, eventId, hasPlan, planned, plannedAp, included: isIncluded, settings: eventJob.settings, ap: eventJob.ap, progress: eventJob.progress, job }];
      }),
    [mode, events, today, now, eventPlans, included, jobFor],
  );

  const entries = useMemo(() => {
    const estimated = candidates.filter(({ job }) => job !== null);
    const last = candidates.reduce((max, { item }) => {
      const end = endDateOf(item);
      return end > max ? end : max;
    }, today);
    const days = estimated.length ? buildOutlookApDays(today, last, server, ap, weeks, apNow) : {};
    const allocations = allocateAutoEventAp(
      estimated.map(({ item }) => ({
        days: remainingEventDays(item, today),
        opens: scheduleMs(item.startTime),
        closes: item.endTime ? scheduleMs(item.endTime) : undefined,
      })),
      days,
      candidates.flatMap(({ item, plannedAp }) => (plannedAp > 0 ? [{ days: remainingEventDays(item, today), ap: plannedAp }] : [])),
    );
    let index = 0;
    return candidates.map(({ job, ...entry }) => {
      const refills = eventRefillRange(entry.item, today, server, ap, weeks);
      if (!job) return { ...entry, refills, apByDay: {}, job: null, key: null };
      const apByDay = allocations[index++];
      const apBudget = Object.values(apByDay).reduce((sum, amount) => sum + amount, 0);
      const budgetedJob = { ...job, apBudget };
      return { ...entry, refills, apByDay, job: budgetedJob, key: JSON.stringify(budgetedJob) };
    });
  }, [candidates, today, apNow, server, ap, weeks]);

  const missing = useMemo(() => entries.flatMap(({ key, job }) => (key !== null && job !== null && !results.has(key) ? [{ key, job }] : [])), [entries, resultsVersion]);
  const [instance] = useState(() => Symbol('autoEventIncome'));
  useEffect(() => {
    wantedByInstance.set(
      instance,
      missing.map(({ key, job }): EventIncomeWorkerJob => ({ key, job })),
    );
    if (missing.length > 0) postWanted();
  }, [instance, missing]);
  // A view that goes away (the dialog closing) takes its jobs out of the worker's queue.
  useEffect(
    () => () => {
      wantedByInstance.delete(instance);
      postWanted(true);
    },
    [instance],
  );

  return useMemo(() => {
    const rows: AutoIncomeRow[] = entries.map(({ item, eventId, hasPlan, planned, plannedAp, included: isIncluded, settings, ap: eventAp, refills, apByDay, progress, key }) => ({
      item,
      eventId,
      hasPlan,
      planned,
      plannedAp,
      included: isIncluded,
      settings,
      ap: eventAp,
      refills,
      apByDay,
      progress,
      status: key === null ? null : (results.get(key) ?? { state: 'pending' }),
      latest: latestByEvent.get(eventId) ?? null,
    }));
    const income: IncomeByKey = {};
    for (const row of rows) {
      const result = autoIncomeResultOf(row);
      if (!result) continue;
      for (const [key, amount] of Object.entries(result.totals)) {
        (income[key] ??= []).push({
          id: row.item.id,
          kind: 'eventAuto',
          name: getTitle(row.item),
          date: row.item.startTime.slice(0, 10),
          amount,
          prediction: !!row.item.details?.prediction,
        });
      }
    }
    return { mode, rows, income: sortIncomes(income) };
  }, [mode, entries, resultsVersion, getTitle]);
}

/** The row's estimate, or while a rerun is pending (a new budget or setting) its previous one, so totals do not drop out meanwhile. */
export function autoIncomeResultOf(row: Pick<AutoIncomeRow, 'status' | 'latest'>): AutoIncomeResult | null {
  if (row.status?.state === 'done') return row.status.result;
  return row.status?.state === 'pending' ? row.latest : null;
}

export interface EventItemSources {
  item: ScheduleItemV2;
  eventId: number;
  summary: ItemSourceSummary;
}

/**
 * Upcoming events that yield the item, nearest first, with every source the resource efficiency model finds (stages,
 * shops, card draws, boxes, minigames) under the estimate's settings. Works whether the estimate is on or not.
 * `pending` is true while any event is still being looked up.
 */
export function useEventItemSources(itemKey: string | null, events: ScheduleItemV2[], today: string): { rows: EventItemSources[]; pending: boolean } {
  const jobFor = useAutoIncomeJobFor(today);
  const resultsVersion = useSyncExternalStore(
    subscribe,
    () => version,
    () => 0,
  );
  const entries = useMemo(
    () =>
      itemKey === null
        ? []
        : events.flatMap((item) => {
            const eventId = scheduleEventId(item);
            if (eventId === null || !isUpcoming(item, today)) return [];
            const job = jobFor(item, eventId);
            return [{ item, eventId, key: `${SOURCES_KEY_PREFIX}${JSON.stringify([job, itemKey])}`, job }];
          }),
    [itemKey, events, today, jobFor],
  );
  const missing = useMemo(() => entries.filter(({ key }) => !sourceResults.has(key)), [entries, resultsVersion]);
  const [instance] = useState(() => Symbol('eventItemSources'));
  useEffect(() => {
    wantedSourcesByInstance.set(
      instance,
      missing.map(({ key, job }): EventItemSourcesJob => ({ key, job, itemKey: itemKey ?? '' })),
    );
    // An empty list also clears lookups of the item shown before.
    postWantedSources(true);
  }, [instance, missing, itemKey]);
  useEffect(
    () => () => {
      wantedSourcesByInstance.delete(instance);
      postWantedSources(true);
    },
    [instance],
  );
  return useMemo(() => {
    const rows = entries.flatMap(({ item, eventId, key }) => {
      const summary = sourceResults.get(key);
      return summary && summary.kinds.length > 0 ? [{ item, eventId, summary }] : [];
    });
    rows.sort((a, b) => a.item.startTime.localeCompare(b.item.startTime));
    return { rows, pending: missing.length > 0 };
  }, [entries, missing, resultsVersion]);
}
