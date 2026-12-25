import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import type { RaidType } from '~/types/raidHistory';

/** Mode name for the badge of a raid list row, in the short form players use (TA, GA, JFD, ...) where one exists. */
export function useRaidModeLabel(): (type: RaidType) => string {
  const { t: t_g } = useTranslation('game');
  return useCallback((type) => t_g(`${type}Short`), [t_g]);
}

/** A raid option label starts with its number (`R89 Name`, `J55 Name (armor)`): the number goes after the name, as in the videos list. */
export function splitRaidLabel(label: string): { number: string; title: string } {
  const space = label.indexOf(' ');
  return space < 0 ? { number: '', title: label } : { number: label.slice(0, space), title: label.slice(space + 1) };
}

/** One row of a raid list: mode badge, name with defense-type dots, then the number and date. */
export function RaidOptionContent({ mode, title, colors, meta }: { mode: string; title: string; colors: readonly string[]; meta: string }) {
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
      <span className="rounded bg-neutral-100 px-1.5 py-0.5 text-xs font-semibold dark:bg-neutral-800">{mode}</span>
      <span className="flex min-w-0 items-center gap-2">
        <span>{title}</span>
        {colors.length > 0 && (
          <span className="flex shrink-0 gap-1" aria-hidden>
            {colors.map((color, i) => (
              <span key={i} className="size-2.5 rounded-full" style={{ backgroundColor: color }} />
            ))}
          </span>
        )}
      </span>
      <span className="text-xs text-neutral-500 dark:text-neutral-400">{meta}</span>
    </span>
  );
}
