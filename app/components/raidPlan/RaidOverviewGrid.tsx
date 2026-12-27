import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LuArrowDownNarrowWide, LuArrowDownWideNarrow } from 'react-icons/lu';
import { useRaidModeLabel } from '~/components/raid/RaidOptionContent';
import { Button } from '~/components/ui/Button';
import { IconButton } from '~/components/ui/IconButton';
import type { RaidType } from '~/types/raidHistory';

export interface RaidOverviewCell {
  key: string;
  id: string;
  type: RaidType;
  boss: string;
  date: string;
  tone: 'filled' | 'empty' | 'upcoming';
  value?: string;
  status?: string;
  difficulties?: (string | undefined)[];
  badge?: string;
  note?: string;
  onSelect?: () => void;
}

interface MobileTilePreview {
  limit: number;
  showMore: (count: number) => string;
  showLess: string;
}

function RaidTiles({ cells, emptyLabel, mobilePreview }: { cells: readonly RaidOverviewCell[]; emptyLabel: string; mobilePreview?: MobileTilePreview }) {
  const modeLabel = useRaidModeLabel();
  const gridId = useId();
  const [expanded, setExpanded] = useState(false);
  const hiddenCount = mobilePreview ? Math.max(0, cells.length - mobilePreview.limit) : 0;

  if (cells.length === 0) return <p className="text-sm text-neutral-600 dark:text-neutral-400">{emptyLabel}</p>;

  return (
    <div>
      <ul id={gridId} className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,6.5rem),1fr))] gap-1.5">
        {cells.map((cell, index) => {
          const hiddenOnMobile = !expanded && mobilePreview !== undefined && index >= mobilePreview.limit;
          const recorded = cell.tone === 'filled';
          const value = cell.value ?? cell.status ?? emptyLabel;
          const title = `${cell.date} · ${cell.id} · ${cell.boss} · ${value}`;
          const cls = `flex h-14 w-full min-w-0 flex-col justify-between gap-0.5 rounded-md border px-2 py-1.5 text-left ${
            recorded
              ? 'border-neutral-200 bg-white text-neutral-950 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100'
              : 'border-neutral-200 bg-neutral-100 text-neutral-600 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-400'
          }`;
          const content = (
            <>
              <span className="flex min-w-0 items-start justify-between gap-1">
                <span className="min-w-0 truncate text-xs leading-4 font-medium" title={cell.boss}>
                  {cell.boss}
                </span>
                {cell.badge && (
                  <span className="mt-1 size-2 shrink-0 rounded-full border border-neutral-950/15 dark:border-white/30" title={cell.note} style={{ backgroundColor: cell.badge }}>
                    <span className="sr-only">{cell.note}</span>
                  </span>
                )}
              </span>
              <span className="flex min-w-0 items-baseline justify-between gap-1">
                <span className="shrink-0 text-[10px] leading-4 text-neutral-600 dark:text-neutral-400">{modeLabel(cell.type)}</span>
                <span className={`truncate text-xs leading-4 tabular-nums ${recorded ? 'font-semibold' : 'text-neutral-600 dark:text-neutral-400'}`} title={value}>
                  {value}
                </span>
              </span>
            </>
          );
          return (
            <li key={cell.key} className={hiddenOnMobile ? 'hidden min-w-0 md:block' : 'min-w-0'}>
              {cell.onSelect ? (
                <button
                  type="button"
                  onClick={cell.onSelect}
                  title={title}
                  className={`${cls} cursor-pointer hover:border-ba-btn-blue-dark focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ba-btn-blue-dark dark:hover:border-ba-btn-blue`}
                >
                  {content}
                </button>
              ) : (
                <div className={cls} title={title}>
                  {content}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {mobilePreview && hiddenCount > 0 && (
        <Button variant="plain" size="md" className="mt-1 md:hidden" aria-expanded={expanded} aria-controls={gridId} onClick={() => setExpanded((value) => !value)}>
          {expanded ? mobilePreview.showLess : mobilePreview.showMore(hiddenCount)}
        </Button>
      )}
    </div>
  );
}

interface RaidOverviewGridProps {
  cells: readonly RaidOverviewCell[];
  emptyLabel: string;
  descending: boolean;
  mobilePreview?: MobileTilePreview;
}

export function RaidOverviewSortButton({ descending, onToggle }: { descending: boolean; onToggle: () => void }) {
  const { t } = useTranslation('planner');
  const SortIcon = descending ? LuArrowDownWideNarrow : LuArrowDownNarrowWide;

  return (
    <IconButton label={descending ? t('ui.sortOrderDesc') : t('ui.sortOrderAsc')} variant="outline" size="md" onClick={onToggle}>
      <SortIcon aria-hidden className="size-4" />
    </IconButton>
  );
}

export function RaidOverviewGrid({ cells, emptyLabel, descending, mobilePreview }: RaidOverviewGridProps) {
  const seasonCells = cells.filter((cell) => cell.tone !== 'upcoming').sort((a, b) => (descending ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date)));

  return <RaidTiles cells={seasonCells} emptyLabel={emptyLabel} mobilePreview={mobilePreview} />;
}
