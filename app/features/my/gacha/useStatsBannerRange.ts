import { useMemo } from 'react';
import { useIndexRange } from '~/components/ui/IndexRangeSlider';
import type { GachaHistoryEntry } from '~/types/gachaHistory';
import type { BannerPeriod } from '~/utils/gachaData';

export const hasPulls = (entry: GachaHistoryEntry): boolean => entry.pullCount > 0;
export const hasGoal = (entry: GachaHistoryEntry): boolean => entry.results.some((result) => result.countTowardGoal);
export const hasHalfPity = (entry: GachaHistoryEntry): boolean => entry.results.some((result) => result.source === 'half_pity');

/**
 * Banner range of one statistic: the recorded banners that have the statistic, in date order, and the entries
 * inside the selected part. Entries of other banners in between stay in, because the recruit charge they built
 * decides where the next record starts. `hasStatistic` must be a stable function.
 */
export function useStatsBannerRange<Banner extends BannerPeriod>(entries: GachaHistoryEntry[], bannersById: Map<string, Banner>, hasStatistic: (entry: GachaHistoryEntry) => boolean) {
  const listed = useMemo(
    () =>
      [...new Set(entries.filter(hasStatistic).map((entry) => entry.bannerId))]
        .flatMap((id) => {
          const banner = bannersById.get(id);
          return banner ? [{ id, banner }] : [];
        })
        .sort((left, right) => left.banner.startTime.localeCompare(right.banner.startTime)),
    [bannersById, entries, hasStatistic],
  );
  const [range, setRange] = useIndexRange(listed.length);
  const selectedEntries = useMemo(() => {
    const selected = listed.slice(range[0], range[1] + 1);
    const first = selected[0]?.banner.startTime;
    const last = selected.at(-1)?.banner.startTime;
    if (first === undefined || last === undefined) return [];
    const listedIds = new Set(listed.map(({ id }) => id));
    const selectedIds = new Set(selected.map(({ id }) => id));
    return entries.filter((entry) => {
      if (listedIds.has(entry.bannerId)) return selectedIds.has(entry.bannerId);
      const startTime = bannersById.get(entry.bannerId)?.startTime;
      return startTime !== undefined && startTime >= first && startTime <= last;
    });
  }, [bannersById, entries, listed, range]);
  const banners = useMemo(() => listed.map(({ banner }) => banner), [listed]);
  return { banners, range, setRange, entries: selectedEntries };
}
