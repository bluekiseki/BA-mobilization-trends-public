import type { FC } from 'react';
import { useTranslation } from 'react-i18next';
import type { RaidInfo } from '~/types/data';
import { type_translation_tab, typecolor } from '../../../components/raid/raidToString';
import { getLocaleShortName, type Locale } from '~/utils/i18n/config';

/** Localized defense-type name of boss `index` (0-based) in a Grand Assault. */
export function useBossTabName(raidInfos: RaidInfo[]) {
  const { i18n } = useTranslation('liveDashboard');
  const locale = i18n.language as Locale;
  return (index: number) => type_translation_tab[raidInfos?.[index]?.Type as keyof typeof type_translation_tab]?.[getLocaleShortName(locale)] ?? `Boss ${index + 1}`;
}

/** Card title with the selected tab appended ("Title - Light"); Total Assault has a single chart, so no suffix. */
export const TabbedTitle: FC<{ title: string; isRaid: boolean; selectedName: string }> = ({ title, isRaid, selectedName }) => (isRaid ? title : `${title} - ${selectedName}`);

/** Connected segmented bar holding the tabs of a selector. */
export const tabTrackClass = 'flex w-fit max-w-full divide-x divide-neutral-300 overflow-x-auto rounded-control border border-neutral-300 dark:divide-neutral-600 dark:border-neutral-600';

/**
 * One segment of a tab selector. A selected boss tab is filled with its defense-type color (the total tab with inverted
 * neutral); the others are flat gray. Boss tabs always show a dot: in their color when idle, white on the filled selected tab.
 */
export const BossTabButton: FC<{ active: boolean; raidInfos: RaidInfo[]; id: string; name: string; onClick: () => void }> = ({ active, raidInfos, id, name, onClick }) => {
  const type = id.startsWith('boss') ? raidInfos?.[Number(id.slice(-1)) - 1]?.Type : undefined;
  const color = type ? typecolor[type] : undefined;
  const tone = active
    ? `text-white ${color ? '' : 'bg-neutral-900 dark:bg-white dark:text-neutral-900'}`
    : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200 hover:text-neutral-900 dark:bg-neutral-800 dark:text-neutral-400 dark:hover:bg-neutral-700 dark:hover:text-white';
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap px-3 py-1.5 text-xs font-semibold transition-colors ${tone}`}
      style={active && color ? { backgroundColor: color } : undefined}
    >
      {color && <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ backgroundColor: active ? '#fff' : color }} />}
      {name}
    </button>
  );
};
