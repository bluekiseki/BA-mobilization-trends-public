import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getDifficultyFromScoreAndBoss } from '~/components/raid/Difficulty';
import { CheckboxSelect } from '~/components/ui/CheckboxSelect';
import { DIFFICULTY_COLORS } from '~/data/raidInfo';
import { RaidOverviewGrid, RaidOverviewSortButton, type RaidOverviewCell } from '~/components/raidPlan/RaidOverviewGrid';
import type { RaidHistoryEntry, RaidHistoryTeam, RaidType } from '~/types/raidHistory';
import type { RaidTrophy } from '~/types/resourcePlan';
import type { Locale } from '~/utils/i18n/config';
import { getProfileServerLabel } from '~/utils/profileServer';
import { gmt9Today } from '~/utils/raidPlanGoals';
import type { RaidOption } from '~/components/raidPlan/RaidHistoryTable';
import { getRaidArmors } from '~/utils/raid/raidOptions';
import { getJfdCoinReward } from '~/utils/raid/jfdScore';

const RAID_TYPES: readonly RaidType[] = ['raid', 'eraid', 'jfd', 'multifloor'];

export const TROPHY_COLOR: Record<RaidTrophy, string> = {
  platinum: '#8C008C',
  gold: '#d97706',
  silver: '#a3a3a3',
  bronze: '#92400e',
};

export function getEntryTeams(entry: RaidHistoryEntry): RaidHistoryTeam[] {
  if (Array.isArray(entry.teams) && entry.teams.length > 0) {
    return entry.teams;
  }
  return [
    {
      m: Array.isArray(entry.m) ? entry.m : [],
      s: Array.isArray(entry.s) ? entry.s : [],
    },
  ];
}

// The record of a raid that shows in its overview cell: the best rank, else the highest score
function pickBestEntry(candidates: RaidHistoryEntry[]): RaidHistoryEntry {
  return candidates.reduce((best, entry) => {
    if (entry.raidType === 'multifloor' && (entry.floor ?? 0) !== (best.floor ?? 0)) {
      return (entry.floor ?? 0) > (best.floor ?? 0) ? entry : best;
    }
    if (typeof entry.rank === 'number' && typeof best.rank === 'number') return entry.rank < best.rank ? entry : best;
    if (typeof entry.rank === 'number') return entry;
    if (typeof best.rank === 'number') return best;
    return (entry.score ?? 0) > (best.score ?? 0) ? entry : best;
  });
}

// Cleared difficulties of a record: one per armor type for a grand assault, a single one for a total assault, none for the modes without them
function getClearedDifficulties(entry: RaidHistoryEntry, armors: string[]): (string | undefined)[] {
  const known = (difficulty: string | undefined) => (difficulty && difficulty in DIFFICULTY_COLORS ? difficulty : undefined);
  const fromScore = (score: number | undefined) => (typeof score === 'number' && score > 0 ? getDifficultyFromScoreAndBoss(score, entry.server === 'jp' ? 'jp' : 'kr', entry.raidId) : undefined);
  if (entry.raidType === 'raid') return [known(entry.difficulty) ?? fromScore(entry.score)];
  if (entry.raidType !== 'eraid') return [];
  return armors.map((armor) => {
    const teams = getEntryTeams(entry).filter((team) => team.armorType === armor);
    return teams.map((team) => known(team.difficulty) ?? fromScore(team.score)).find(Boolean);
  });
}

interface RaidClearOverviewProps {
  entries: RaidHistoryEntry[];
  typeFilter?: ReadonlySet<RaidType | 'all'>;
  raidOptions: RaidOption[];
  locale: Locale;
}

export function RaidClearOverview({ entries, typeFilter, raidOptions, locale }: RaidClearOverviewProps) {
  const { t } = useTranslation('mypage');
  const { t: t_g } = useTranslation('game');
  const [selectedTypes, setSelectedTypes] = useState<Set<RaidType | 'all'>>(new Set(['all']));
  const [selectedYears, setSelectedYears] = useState<Set<string>>(new Set(['all']));
  const [descending, setDescending] = useState(false);

  // Per server: every raid since the first record, as a cell. Raids before the first record are not counted as missed.
  const overviewBlocks = useMemo(() => {
    const today = gmt9Today();
    const servers = Array.from(new Set(entries.map((entry) => entry.server)));
    return servers.map((server) => {
      const byRaid = new Map<string, RaidHistoryEntry[]>();
      for (const entry of entries) {
        if (entry.server === server) byRaid.set(entry.raidId, [...(byRaid.get(entry.raidId) ?? []), entry]);
      }
      const scheduleServer = raidOptions.some((raid) => raid.server === server) ? server : 'kr';
      const serverRaids = raidOptions.filter((raid) => raid.server === scheduleServer && (!typeFilter || typeFilter.has('all') || typeFilter.has(raid.type)));
      const firstDate = serverRaids.reduce((min, raid) => (byRaid.has(raid.id) && raid.startDate < min ? raid.startDate : min), today);
      const cells: RaidOverviewCell[] = [];
      for (const raid of serverRaids) {
        const records = byRaid.get(raid.id);
        if (!records && (raid.prediction || raid.startDate < firstDate)) continue;
        const best = records ? pickBestEntry(records) : undefined;
        const armors = getRaidArmors(raid);
        let value: string | undefined;
        if (best) {
          if (best.raidType === 'jfd') {
            const coins = getJfdCoinReward(best.score);
            if (coins !== null) value = t('raids.stats.overview.coins', { coins });
          } else if (best.raidType === 'multifloor' && typeof best.floor === 'number') value = t('raids.stats.floorLabel', { floor: best.floor });
          else if (typeof best.rank === 'number') value = t('raids.stats.rankValue', { rank: best.rank.toLocaleString(locale) });
          value ??= t('raids.stats.overview.played');
        }
        cells.push({
          key: `${server}:${raid.id}`,
          id: raid.id,
          type: raid.type,
          boss: raid.boss,
          date: raid.startDate,
          // A raid still running can be cleared yet, so it is not counted as missed
          tone: best ? 'filled' : raid.endDate >= today ? 'upcoming' : 'empty',
          value,
          status: best ? undefined : raid.endDate >= today ? t('raids.plan.phaseUpcoming') : t('raids.stats.overview.unrecorded'),
          difficulties: best && getClearedDifficulties(best, armors),
          badge: best?.trophy ? TROPHY_COLOR[best.trophy] : undefined,
          note: best?.trophy,
        });
      }
      return { server, cells };
    });
  }, [entries, typeFilter, raidOptions, locale, t]);

  const availableCells = overviewBlocks.flatMap(({ cells }) => cells.filter((cell) => cell.tone !== 'upcoming'));
  const availableTypes = new Set(availableCells.map((cell) => cell.type));
  const types = RAID_TYPES.filter((type) => availableTypes.has(type));
  const years = [...new Set(availableCells.map((cell) => cell.date.slice(0, 4)))].sort().reverse();
  const typeSelection = types.some((type) => selectedTypes.has(type)) ? selectedTypes : new Set<RaidType | 'all'>(['all']);
  const yearSelection = years.some((year) => selectedYears.has(year)) ? selectedYears : new Set(['all']);
  const matchesType = (cell: RaidOverviewCell) => typeSelection.has('all') || typeSelection.has(cell.type);
  const matchesYear = (cell: RaidOverviewCell) => yearSelection.has('all') || yearSelection.has(cell.date.slice(0, 4));
  const cellsByYear = availableCells.filter(matchesYear);
  const cellsByType = availableCells.filter(matchesType);
  const filteredBlocks = overviewBlocks
    .map(({ server, cells }) => ({
      server,
      cells: cells.filter((cell) => cell.tone !== 'upcoming' && matchesType(cell) && matchesYear(cell)),
    }))
    .filter(({ cells }) => cells.length > 0);

  return (
    <section className="space-y-4 py-5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h2 className="text-base font-semibold text-neutral-950 dark:text-neutral-50">{t('raids.stats.overview.title')}</h2>
        <div className="flex flex-wrap items-center gap-2">
          <CheckboxSelect<RaidType | 'all'>
            ariaLabel={t('raids.stats.overview.typeFilter', { defaultValue: 'Type' })}
            className="w-32"
            options={types.map((type) => ({
              value: type,
              label: t_g(`${type}Short`),
              count: cellsByYear.filter((cell) => cell.type === type).length,
            }))}
            allOption={{ value: 'all', label: t('raids.stats.overview.allTypes', { defaultValue: 'All types' }), count: cellsByYear.length }}
            selectedValues={typeSelection}
            onChange={(next) => setSelectedTypes(next.size > 0 ? next : new Set(['all']))}
            showSelectedCount
          />
          <CheckboxSelect
            ariaLabel={t('raids.stats.overview.yearFilter', { defaultValue: 'Year' })}
            className="w-32"
            options={years.map((year) => ({
              value: year,
              label: year,
              count: cellsByType.filter((cell) => cell.date.startsWith(year)).length,
            }))}
            allOption={{ value: 'all', label: t('raids.stats.overview.allYears', { defaultValue: 'All years' }), count: cellsByType.length }}
            selectedValues={yearSelection}
            onChange={(next) => setSelectedYears(next.size > 0 ? next : new Set(['all']))}
            showSelectedCount
          />
          <RaidOverviewSortButton descending={descending} onToggle={() => setDescending((value) => !value)} />
        </div>
      </div>
      {filteredBlocks.length === 0 ? (
        <div className="text-sm text-neutral-500 dark:text-neutral-400">{t('raids.stats.noData')}</div>
      ) : (
        filteredBlocks.map(({ server, cells: counted }) => {
          const cleared = counted.filter((cell) => cell.tone === 'filled').length;
          // Each cleared raid once, by its hardest difficulty, or by mode when the mode has none
          const groupOf = (cell: RaidOverviewCell) => Object.keys(DIFFICULTY_COLORS).find((name) => cell.difficulties?.includes(name)) ?? t_g(cell.type);
          const groups = counted.filter((cell) => cell.tone === 'filled').map(groupOf);
          const modeColors: Record<string, string> = { [t_g('jfd')]: '#5bc4e0', [t_g('multifloor')]: '#737373' };
          const shares = [...Object.keys(DIFFICULTY_COLORS), t_g('raid'), t_g('eraid'), t_g('jfd'), t_g('multifloor')]
            .map((name) => ({ name, count: groups.filter((group) => group === name).length, color: DIFFICULTY_COLORS[name] ?? modeColors[name] ?? '#a3a3a3' }))
            .filter(({ count }) => count > 0);
          const percent = counted.length > 0 ? Math.round((cleared / counted.length) * 100) : 0;
          return (
            <div key={server} className="space-y-3">
              {overviewBlocks.length > 1 && <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">{getProfileServerLabel(server)}</h3>}
              <div role="group" aria-label={t('raids.stats.overview.breakdown')} className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-neutral-600 dark:text-neutral-400">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-semibold text-neutral-900 dark:text-neutral-100">{t('raids.stats.overview.cleared', { done: cleared, total: counted.length })}</span>
                  <span className="tabular-nums">{percent}%</span>
                  <progress
                    aria-label={t('raids.stats.overview.title')}
                    className="block h-1.5 w-24 appearance-none overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800 [&::-moz-progress-bar]:bg-ba-btn-blue-dark [&::-webkit-progress-bar]:bg-transparent [&::-webkit-progress-value]:bg-ba-btn-blue-dark"
                    value={cleared}
                    max={counted.length}
                  />
                </div>
                {shares.length > 0 && (
                  <ul className="flex flex-wrap gap-x-3 gap-y-1">
                    {shares.map(({ name, count, color }) => (
                      <li key={name} className="inline-flex items-center gap-1.5">
                        <span aria-hidden className="size-1.5 rounded-full" style={{ backgroundColor: color }} />
                        {name}
                        <span className="font-semibold tabular-nums text-neutral-900 dark:text-neutral-100">{count}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <RaidOverviewGrid
                cells={counted}
                emptyLabel={t('raids.stats.overview.unrecorded')}
                descending={descending}
                mobilePreview={{
                  limit: 9,
                  showMore: (count) => t('raids.stats.overview.showMore', { count, defaultValue: 'Show {{count}} more' }),
                  showLess: t('raids.stats.overview.showLess', { defaultValue: 'Show fewer' }),
                }}
              />
            </div>
          );
        })
      )}
    </section>
  );
}
