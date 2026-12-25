import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { HiCheck, HiChevronDown } from 'react-icons/hi2';
import { useOutsideClick } from '~/hooks/useOutsideClick';
import { COLUMN_GROUPS, type ColumnGroup } from './columnGroups';
import { useTableColumnsStore } from './useTableColumnsStore';

/**
 * The column picker of the growth table: a check menu under the view tabs, grouped by side like the table header,
 * so each kind is named once per side instead of repeating "(current)" / "(target)".
 */
export function TableColumnsMenu() {
  const { t } = useTranslation(['students', 'planner', 'game', 'ui']);
  const hidden = useTableColumnsStore((state) => state.hidden);
  const toggle = useTableColumnsStore((state) => state.toggle);
  const showAll = useTableColumnsStore((state) => state.showAll);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useOutsideClick(ref, close);
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(false);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  const sections: { side: 'current' | 'target'; groups: [ColumnGroup, string][] }[] = [
    {
      side: 'current',
      groups: [
        ['basicCurrent', t('planner:spreadsheet.headerGroup.basicStats')],
        ['skillsCurrent', t('game:skills')],
        ['equipmentCurrent', t('game:equipment')],
        ['potentialCurrent', t('game:potential')],
        ['engraveCurrent', t('game:engrave')],
      ],
    },
    {
      side: 'target',
      groups: [
        ['basicTarget', t('planner:spreadsheet.headerGroup.basicStats')],
        ['skillsTarget', t('game:skills')],
        ['equipmentTarget', t('game:equipment')],
        ['potentialTarget', t('game:potential')],
        ['engraveTarget', t('game:engrave')],
      ],
    },
  ];
  const item = (group: ColumnGroup, label: string, note?: string) => {
    const shown = !hidden.includes(group);
    return (
      <button
        key={group}
        type="button"
        role="menuitemcheckbox"
        aria-checked={shown}
        onClick={() => toggle(group)}
        className="flex w-full items-start gap-2 px-3 py-1.5 text-left text-sm text-neutral-700 transition-colors hover:bg-neutral-100 dark:text-neutral-200 dark:hover:bg-neutral-800"
      >
        <HiCheck className={`mt-0.5 h-4 w-4 shrink-0 ${shown ? 'text-neutral-900 dark:text-neutral-100' : 'invisible'}`} aria-hidden />
        <span>
          {label}
          {note && <span className="block text-xs text-neutral-500 dark:text-neutral-400">{note}</span>}
        </span>
      </button>
    );
  };
  const heading = 'px-3 pb-1 pt-2 text-xs text-neutral-500 dark:text-neutral-400';

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen(!open)}
        className={`-mb-px flex min-h-8 items-center gap-1 px-1 text-sm hover:text-neutral-900 dark:hover:text-neutral-100 ${open ? 'text-neutral-900 dark:text-neutral-100' : 'text-neutral-500 dark:text-neutral-400'}`}
      >
        {t('students:tableColumns')}
        {hidden.length > 0 && <span className="text-xs tabular-nums">{`${COLUMN_GROUPS.length - hidden.length}/${COLUMN_GROUPS.length}`}</span>}
        <HiChevronDown size={12} className={open ? 'rotate-180' : ''} aria-hidden />
      </button>
      {open && (
        <div
          role="menu"
          aria-label={t('students:tableColumns')}
          className="absolute right-0 top-full z-30 mt-1 w-56 rounded-lg border border-neutral-200 bg-white py-1 sm:left-0 sm:right-auto dark:border-neutral-700 dark:bg-neutral-900"
        >
          {sections.map(({ side, groups }) => (
            <div key={side} role="group" aria-label={t(`ui:${side}`)}>
              <div className={heading}>{t(`ui:${side}`)}</div>
              {groups.map(([group, label]) => item(group, label))}
            </div>
          ))}
          <div className="my-1 border-t border-neutral-200 dark:border-neutral-700" />
          {item('etc', t('ui:etc'), `${t('planner:spreadsheet.headerField.acquiredDate')} · ${t('planner:spreadsheet.headerField.useEligma')}`)}
          <div className="my-1 border-t border-neutral-200 dark:border-neutral-700" />
          <button
            type="button"
            role="menuitem"
            disabled={hidden.length === 0}
            onClick={showAll}
            className="w-full px-3 py-1.5 text-left text-sm text-neutral-700 transition-colors hover:bg-neutral-100 disabled:cursor-default disabled:text-neutral-300 disabled:hover:bg-transparent dark:text-neutral-200 dark:hover:bg-neutral-800 dark:disabled:text-neutral-600"
          >
            {t('planner:ui.showAll')}
          </button>
        </div>
      )}
    </div>
  );
}
