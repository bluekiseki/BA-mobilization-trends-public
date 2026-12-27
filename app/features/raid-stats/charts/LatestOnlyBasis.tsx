import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { type_translation_sorted, typecolor } from '~/components/raid/raidToString';
import { getTerrainLabel } from '~/components/raid/teran';
import { Button } from '~/components/ui/Button';
import { Dialog } from '~/components/ui/Dialog';
import { useScheduleDay } from '~/hooks/useDisplayTime';
import type { RaidInfo } from '~/types/data';
import { getLocaleShortName, type Locale } from '~/utils/i18n/config';
import { BOSS_TYPES, getRaidArmorTypes, type BossType } from './bossType';
import type { SameBossTerrainGroup } from './raidKind';

/** How many seasons "latest season only" counts and leaves out; opens the table of which ones. */
export function LatestOnlyBasis({ raidInfo, groups }: { raidInfo: readonly RaidInfo[]; groups: readonly SameBossTerrainGroup[] }) {
  const { t, i18n } = useTranslation('charts', { keyPrefix: 'ranking.control' });
  const locale = i18n.language as Locale;
  const day = useScheduleDay();
  const [open, setOpen] = useState(false);
  const dropped = groups.reduce((sum, { indexes }) => sum + indexes.length - 1, 0);
  const summary = t('latest_only_basis', { kept: groups.length, dropped });

  // One row per boss and terrain, one column per armor type; a cell holds the season that counts and the earlier ones it replaced
  const latestRows = useMemo(() => {
    const rows = new Map<string, { boss: string; locations: string[]; cells: Map<BossType, { kept: RaidInfo; dropped: RaidInfo[] }[]> }>();
    for (const { indexes } of groups) {
      const keptRaid = raidInfo[indexes[indexes.length - 1]];
      const locations = Array.isArray(keptRaid.Location) ? keptRaid.Location : [keptRaid.Location];
      const boss = keptRaid.Boss;
      const key = `${boss}|${[...locations].sort().join(',')}`;
      const row = rows.get(key) ?? { boss, locations, cells: new Map<BossType, { kept: RaidInfo; dropped: RaidInfo[] }[]>() };
      rows.set(key, row);
      for (const type of getRaidArmorTypes(keptRaid)) {
        row.cells.set(type, [...(row.cells.get(type) ?? []), { kept: keptRaid, dropped: indexes.slice(0, -1).map((index) => raidInfo[index]) }]);
      }
    }
    // Sorted by boss name, then terrain
    const terrainOf = (locations: string[]) => locations.map((location) => getTerrainLabel(location, locale)).join(' / ');
    return [...rows.values()].sort((a, b) => a.boss.localeCompare(b.boss, locale.replace('_', '-')) || terrainOf(a.locations).localeCompare(terrainOf(b.locations), locale.replace('_', '-')));
  }, [groups, raidInfo, locale]);

  return (
    <>
      <Button variant="plain" onClick={() => setOpen(true)} aria-haspopup="dialog">
        <span className="underline decoration-dotted underline-offset-2">{summary}</span>
      </Button>
      {open && (
        <Dialog title={summary} className="max-h-[92vh] sm:max-w-7xl" onClose={() => setOpen(false)}>
          <div className="overflow-auto p-4 text-xs text-neutral-600 dark:text-neutral-400">
            <div className="w-max min-w-full rounded-md border border-neutral-200 dark:border-neutral-700">
              <table className="w-full min-w-max border-collapse text-left">
                <thead className="bg-neutral-100 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400">
                  <tr>
                    <th className="px-2 py-1 font-medium">{t('latest_only_table.boss')}</th>
                    <th className="px-2 py-1 font-medium">{t('latest_only_table.terrain')}</th>
                    {BOSS_TYPES.map((type) => (
                      <th key={type} className="px-2 py-1 font-medium" style={{ color: typecolor[type] }}>
                        {type_translation_sorted[type][getLocaleShortName(locale)]}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {latestRows.map((row) => (
                    <tr key={`${row.boss}|${row.locations.join(',')}`} className="border-t border-neutral-200 dark:border-neutral-700">
                      <td className="px-2 py-1 text-neutral-800 dark:text-neutral-200">{row.boss}</td>
                      <td className="px-2 py-1 whitespace-nowrap">{row.locations.map((location) => getTerrainLabel(location, locale)).join(' / ')}</td>
                      {BOSS_TYPES.map((type) => (
                        <td key={type} className="px-2 py-1 whitespace-nowrap align-top">
                          {row.cells.get(type)?.map(({ kept, dropped }) => (
                            <div key={kept.Id}>
                              <span className="font-bold text-blue-600 dark:text-blue-400">{kept.Id}</span> {day(kept.Date)}
                              {dropped.length > 0 && (
                                <span className="ml-1 text-neutral-400 line-through dark:text-neutral-500" title={t('latest_only_table.dropped')}>
                                  {dropped.map((raid) => raid.Id).join(', ')}
                                </span>
                              )}
                            </div>
                          )) ?? <span className="text-neutral-300 dark:text-neutral-600">-</span>}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </Dialog>
      )}
    </>
  );
}
