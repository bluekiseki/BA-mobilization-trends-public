import { useCallback, useEffect, useRef, useState } from 'react';
import type { GameServer } from '~/types/data';
import type { ScheduleItemV2 } from '~/utils/calender.data.v2';
import { MS_PER_HOUR } from '../../../utils/time';

const MS_PER_DAY = 24 * MS_PER_HOUR;

export interface LazyScheduleData {
  tracks: Record<string, ScheduleItemV2[]>;
  timeRange: { min: number; max: number };
}

interface UseLazyScheduleOptions {
  server: GameServer;
  // Matches the `type` query param understood by /api/calendar/v2
  apiType: 'all' | 'widget';
  initialData: LazyScheduleData;
  // Resets internal state when this changes (e.g. server switched without a component remount)
  resetKey: string;
  // How many extra days to pull per edge-triggered fetch
  extendDays?: number;
  // Fetch more once the visible viewport gets this close to a loaded edge
  edgeThresholdDays?: number;
}

export function useLazySchedule({ server, apiType, initialData, resetKey, extendDays = 365, edgeThresholdDays = 14 }: UseLazyScheduleOptions) {
  const [data, setData] = useState<LazyScheduleData>(initialData);
  const rangeRef = useRef(initialData.timeRange);
  const pendingRef = useRef<{ start: boolean; end: boolean }>({ start: false, end: false });
  // A zero-item edge fetch means that direction hit the real data extent — stop extending there.
  const exhaustedRef = useRef<{ start: boolean; end: boolean }>({ start: false, end: false });
  const resetKeyRef = useRef(resetKey);
  // Bumped on every reset; a response fetched before the reset (e.g. for the previous server) is dropped.
  const generationRef = useRef(0);

  useEffect(() => {
    if (resetKeyRef.current === resetKey) return;
    resetKeyRef.current = resetKey;
    generationRef.current += 1;
    rangeRef.current = initialData.timeRange;
    pendingRef.current = { start: false, end: false };
    exhaustedRef.current = { start: false, end: false };
    setData(initialData);
  }, [resetKey]);

  // Fetches the window [start, end] and merges it into the loaded data. Returns the fetched item count, or null on failure.
  const loadWindow = useCallback(
    async (start: number, end: number, skipEmpty = false): Promise<number | null> => {
      const generation = generationRef.current;
      const res = await fetch(`/api/calendar/v2?type=${apiType}&server=${server}&start=${start}&end=${end}`);
      if (!res.ok) return null;
      const json: { data: LazyScheduleData } = await res.json();
      if (generation !== generationRef.current) return null;
      const fetched = json.data;

      const fetchedItemCount = Object.values(fetched.tracks).reduce((sum, items) => sum + items.length, 0);
      // Edge-triggered fetches leave the range untouched when nothing came back, so the edge is treated as exhausted.
      if (skipEmpty && fetchedItemCount === 0) return 0;

      // Update the range ref synchronously (outside the state updater, which React may run twice) so that
      // concurrent fetches and edge checks always read the latest loaded range.
      const prevRange = rangeRef.current;
      const newRange = { min: Math.min(prevRange.min, fetched.timeRange.min), max: Math.max(prevRange.max, fetched.timeRange.max) };
      rangeRef.current = newRange;

      setData((prev) => {
        const mergedTracks: Record<string, ScheduleItemV2[]> = {};
        const keys = new Set([...Object.keys(prev.tracks), ...Object.keys(fetched.tracks)]);
        keys.forEach((key) => {
          const seen = new Set<string>();
          const merged: ScheduleItemV2[] = [];
          for (const item of [...(prev.tracks[key] ?? []), ...(fetched.tracks[key] ?? [])]) {
            if (seen.has(item.id)) continue;
            seen.add(item.id);
            merged.push(item);
          }
          merged.sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());
          mergedTracks[key] = merged;
        });

        return { tracks: mergedTracks, timeRange: { min: Math.min(prev.timeRange.min, newRange.min), max: Math.max(prev.timeRange.max, newRange.max) } };
      });
      return fetchedItemCount;
    },
    [server, apiType],
  );

  const fetchMore = useCallback(
    async (direction: 'start' | 'end') => {
      if (pendingRef.current[direction] || exhaustedRef.current[direction]) return;
      // A reset swaps in a new flag object, so a fetch from before it only clears its own generation's flag.
      const pending = pendingRef.current;
      pending[direction] = true;
      try {
        const current = rangeRef.current;
        const start = direction === 'start' ? current.min - extendDays * MS_PER_DAY : current.max;
        const end = direction === 'start' ? current.min : current.max + extendDays * MS_PER_DAY;

        const count = await loadWindow(start, end, true);
        if (count === 0) exhaustedRef.current[direction] = true;
      } catch (err) {
        console.error('[useLazySchedule] failed to extend schedule range', err);
      } finally {
        pending[direction] = false;
      }
    },
    [extendDays, loadWindow],
  );

  // Extends the loaded range so that `target` (epoch ms) is covered, loading the whole gap in one request.
  // Resolves true only once the target is actually inside the loaded range.
  const ensureRange = useCallback(
    async (target: number, paddingDays = 30): Promise<boolean> => {
      const current = rangeRef.current;
      if (target >= current.min && target <= current.max) return true;
      const direction = target < current.min ? 'start' : 'end';
      // Mark the direction as busy so a scroll-triggered fetchMore does not duplicate this request.
      const pending = pendingRef.current;
      const wasPending = pending[direction];
      pending[direction] = true;
      try {
        const loaded = direction === 'start' ? await loadWindow(target - paddingDays * MS_PER_DAY, current.min) : await loadWindow(current.max, target + paddingDays * MS_PER_DAY);
        if (loaded === null) return false;
        // The edge now has fresh data, so it may be extended again by scrolling.
        exhaustedRef.current[direction] = false;
        const loadedRange = rangeRef.current;
        return target >= loadedRange.min && target <= loadedRange.max;
      } catch (err) {
        console.error('[useLazySchedule] failed to load schedule range', err);
        return false;
      } finally {
        if (!wasPending) pending[direction] = false;
      }
    },
    [loadWindow],
  );

  // Call on scroll: fetches more data once the visible viewport nears a loaded edge.
  const checkEdges = useCallback(
    (scrollLeft: number, viewportWidth: number, pixelsPerHour: number) => {
      if (!viewportWidth || !pixelsPerHour) return;
      const { min, max } = rangeRef.current;
      const visibleStartMs = min + (scrollLeft / pixelsPerHour) * MS_PER_HOUR;
      const visibleEndMs = min + ((scrollLeft + viewportWidth) / pixelsPerHour) * MS_PER_HOUR;

      if (visibleStartMs - min < edgeThresholdDays * MS_PER_DAY) void fetchMore('start');
      if (max - visibleEndMs < edgeThresholdDays * MS_PER_DAY) void fetchMore('end');
    },
    [fetchMore, edgeThresholdDays],
  );

  return { data, checkEdges, ensureRange };
}
