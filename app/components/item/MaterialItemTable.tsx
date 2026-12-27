import { Fragment, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FaChevronDown, FaChevronRight } from 'react-icons/fa6';
import { useScheduleDay } from '~/hooks/useDisplayTime';
import { ItemIcon } from './Icon';
import type { MaterialDetailLevel } from './MaterialLevelToggle';
import { getItemName } from '~/utils/locale';
import type { IncomeKind } from '~/utils/itemOutlook';
import { formatNumber, type MaterialRow } from '~/utils/materialTable';
import type { Locale } from '~/utils/i18n/config';
import type { EventData, IconData } from '~/types/plannerData';

export interface MaterialRowGroup {
  key: string;
  label: string;
  rows: MaterialRow[];
}

interface MaterialItemTableProps {
  groups: MaterialRowGroup[];
  eventData: EventData;
  iconData: IconData;
  locale: Locale;
  /** Detail level of the obtainable amounts; each row can override it. */
  level: MaterialDetailLevel;
}

// Event shop and coin shop income have no shared label elsewhere; the other sources reuse the game terms.
/** Label of each income source, shared with the inventory's sheet view. */
export const INCOME_KIND_LABEL_KEYS = {
  event: 'game:event',
  eventAuto: 'planner:materialTable.kind.eventAuto',
  raid: 'game:raid',
  eraid: 'game:eraid',
  jfd: 'game:jfd',
  multifloor: 'game:multifloor',
  coinShop: 'planner:materialTable.kind.coinShop',
  farming: 'game:campaign',
  bounty: 'calendar:campaign.bounty',
  scrimmage: 'calendar:campaign.scrimmage',
  relay: 'game:tacticalRelay',
} as const satisfies Record<IncomeKind, string>;

const CELL = 'px-2 py-1 text-right';
// Narrow screens show these two amounts under the item name instead.
const WIDE_CELL = `${CELL} hidden sm:table-cell`;
const HEAD = 'sticky top-0 z-[1] bg-neutral-100 dark:bg-neutral-800 py-1.5 font-semibold';

/** Needed items as one table: a row per item under its category, opening into the income sources. */
export const MaterialItemTable = ({ groups, eventData, iconData, locale, level }: MaterialItemTableProps) => {
  const { t } = useTranslation(['planner', 'ui']);
  return (
    <div className="max-h-144 overflow-y-auto rounded border border-neutral-200 bg-white dark:border-neutral-700 dark:bg-neutral-900">
      <table className="w-full table-fixed whitespace-nowrap text-xs tabular-nums text-neutral-800 dark:text-neutral-100">
        <thead className="text-neutral-500 dark:text-neutral-400">
          <tr>
            <th scope="col" className={`${HEAD} px-2 text-left`}>
              {t('ui:item')}
              <span className="font-normal sm:hidden">{` (${t('ui:current')} / ${t('ui:target')})`}</span>
            </th>
            <th scope="col" className={`${HEAD} hidden px-2 text-right sm:table-cell sm:w-28 lg:w-40`}>
              {t('ui:current')}
            </th>
            <th scope="col" className={`${HEAD} hidden px-2 text-right sm:table-cell sm:w-28 lg:w-40`}>
              {t('ui:target')}
            </th>
            <th scope="col" className={`${HEAD} w-22 px-2 text-right sm:w-28 lg:w-40`}>
              {t('planner:materialTable.obtainable')}
            </th>
            <th scope="col" className={`${HEAD} w-22 px-2 text-right sm:w-28 lg:w-40`}>
              {t('planner:materialTable.deficit')}
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
          {groups.map((group) => (
            <Fragment key={group.key}>
              <tr className="bg-neutral-50 dark:bg-neutral-800/50">
                {/* Spans only the columns present at every width, so the fixed layout gets no extra column. */}
                <th scope="rowgroup" colSpan={3} className="px-2 py-1 text-left font-semibold text-neutral-600 dark:text-neutral-300">
                  {group.label} <span className="font-normal text-neutral-500 dark:text-neutral-400">{group.rows.length}</span>
                </th>
                <td colSpan={2} className="hidden sm:table-cell" />
              </tr>
              {group.rows.map((row) => (
                <ItemRows key={row.key} row={row} eventData={eventData} iconData={iconData} locale={locale} level={level} />
              ))}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
};

const ItemRows = ({ row, eventData, iconData, locale, level }: Omit<MaterialItemTableProps, 'groups'> & { row: MaterialRow }) => {
  const [override, setOverride] = useState<{ base: MaterialDetailLevel; value: MaterialDetailLevel } | null>(null);
  // An override only lives until the page-wide level changes.
  const current = override && override.base === level ? override.value : level;
  const [type, id] = row.key.split('_');
  const name = getItemName(row.key, eventData.icons, locale);
  const hasSources = row.sources.length > 0;
  const open = hasSources && current !== 'total';
  const Chevron = open ? FaChevronDown : FaChevronRight;
  const statusColor = row.deficit === 0 ? 'text-green-600 dark:text-green-400' : row.covered ? 'text-amber-600 dark:text-amber-400' : 'text-red-600 dark:text-red-400';

  const label = (
    <>
      <span className="flex w-2.5 shrink-0">{hasSources && <Chevron className="size-2.5 text-neutral-400 dark:text-neutral-500" aria-hidden />}</span>
      <span className="shrink-0">
        <ItemIcon type={type} itemId={id} amount={0} size={7} eventData={eventData} iconData={iconData} />
      </span>
      <span className="min-w-0">
        <span className="block truncate" title={name}>
          {name}
        </span>
        <span className="block whitespace-normal text-[11px] leading-tight text-neutral-500 sm:hidden dark:text-neutral-400">
          {formatNumber(row.current)} / {formatNumber(row.goal)}
        </span>
      </span>
    </>
  );

  return (
    <>
      <tr
        onClick={hasSources ? () => setOverride({ base: level, value: open ? 'total' : 'detail' }) : undefined}
        className={`hover:bg-neutral-50 dark:hover:bg-neutral-800/60 ${hasSources ? 'cursor-pointer' : ''}`}
      >
        <th scope="row" className="px-2 py-1 text-left font-normal">
          {hasSources ? (
            // The click bubbles to the row, which toggles the sources.
            <button type="button" aria-expanded={open} className="flex w-full min-w-0 items-center gap-2 text-left">
              {label}
            </button>
          ) : (
            <span className="flex min-w-0 items-center gap-2">{label}</span>
          )}
        </th>
        <td className={WIDE_CELL}>{formatNumber(row.current)}</td>
        <td className={WIDE_CELL}>{formatNumber(row.goal)}</td>
        <td className={CELL}>{hasSources ? formatNumber(row.obtainable) : '-'}</td>
        <td className={`${CELL} font-semibold ${statusColor}`}>{row.deficit === 0 ? '✓' : formatNumber(row.deficit)}</td>
      </tr>
      {open && row.sources.map((source) => <SourceRows key={source.kind} source={source} showEntries={current === 'detail'} />)}
    </>
  );
};

const SourceRows = ({ source, showEntries }: { source: MaterialRow['sources'][number]; showEntries: boolean }) => {
  const day = useScheduleDay();
  const { t } = useTranslation(['planner', 'ui', 'game', 'students', 'calendar']);
  const kindLabel = t(INCOME_KIND_LABEL_KEYS[source.kind]);
  return (
    <>
      <tr className="text-neutral-600 dark:text-neutral-300">
        <th scope="row" className="truncate py-1 pl-6 pr-2 sm:pl-15 text-left font-normal" title={kindLabel}>
          {kindLabel}
        </th>
        <td className={WIDE_CELL} />
        <td className={WIDE_CELL} />
        <td className={CELL}>{formatNumber(source.total)}</td>
        <td className={CELL} />
      </tr>
      {showEntries &&
        source.entries.map((entry) => (
          <tr key={entry.id} className="text-neutral-500 dark:text-neutral-400">
            <th scope="row" className="py-0.5 pl-8 pr-2 text-left font-normal sm:pl-18">
              <span className="flex min-w-0 items-center gap-1.5">
                <span title={entry.name} className="truncate">
                  {entry.name}
                </span>
                <span className="shrink-0">{day(`${entry.date.slice(0, 10)} 11:00:00`).slice(5)}</span>
                {entry.prediction && (
                  <span className="shrink-0 rounded bg-amber-100 px-1 text-[10px] text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">{t('students:recruitStatus.predicted')}</span>
                )}
              </span>
            </th>
            <td className={WIDE_CELL} />
            <td className={WIDE_CELL} />
            <td className="px-2 py-0.5 text-right">{formatNumber(entry.amount)}</td>
            <td className={CELL} />
          </tr>
        ))}
    </>
  );
};
