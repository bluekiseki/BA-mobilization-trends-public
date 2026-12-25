import { useTranslation } from 'react-i18next';
import { chooseAutoIncomeMode, useAutoIncomeSettings } from '~/store/planner/autoEventIncomeSettings';
import type { AutoIncomeMode } from '~/store/planner/useAutoEventIncomeStore';
import { ASSUMABLE_INCOME_SOURCES, isIncomeAssumed, type IncomeAssumptions as Assumptions } from '~/utils/itemOutlook';

const AUTO_MODES: readonly { mode: Exclude<AutoIncomeMode, 'off'>; labelKey: 'assumeAll.eventMode.auto' | 'assumeAll.eventMode.autoAll' }[] = [
  { mode: 'unplanned', labelKey: 'assumeAll.eventMode.auto' },
  { mode: 'all', labelKey: 'assumeAll.eventMode.autoAll' },
];

interface IncomeAssumptionsProps {
  assumptions: Assumptions | undefined;
  onChange: (next: Assumptions) => void;
  /** Opens the per-event settings of the auto estimate. */
  onOpenAutoSettings?: () => void;
}

/** Event income source (pick one) and the sources whose full reward can be assumed; applies to every item. */
export function IncomeAssumptions({ assumptions, onChange, onOpenAutoSettings }: IncomeAssumptionsProps) {
  const { t } = useTranslation(['resources', 'planner']);
  // The auto estimate is a trial; off, the saved event plans count.
  const { mode: autoMode } = useAutoIncomeSettings();
  const setAutoMode = chooseAutoIncomeMode;
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">{t('assumeAll.eventTitle')}</span>
      <label className="flex items-center gap-2 text-sm text-neutral-700 dark:text-neutral-200">
        <input type="radio" name="event-income-mode" checked={autoMode === 'off'} onChange={() => setAutoMode('off')} />
        {t('assumeAll.eventMode.planner')}
      </label>
      {AUTO_MODES.map(({ mode: value, labelKey }) => (
        <div key={value} className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <label className="flex items-center gap-2 text-sm text-neutral-700 dark:text-neutral-200">
            <input type="radio" name="event-income-mode" checked={autoMode === value} onChange={() => setAutoMode(value)} />
            {t(labelKey)}
          </label>
          {autoMode === value && onOpenAutoSettings && (
            <button type="button" onClick={onOpenAutoSettings} className="text-xs text-blue-600 dark:text-blue-400 hover:underline">
              {t('planner:inventory.autoIncome.open')}
            </button>
          )}
        </div>
      ))}
      <span className="pt-1 text-xs font-semibold text-neutral-500 dark:text-neutral-400">{t('assumeAll.title')}</span>
      {ASSUMABLE_INCOME_SOURCES.map(({ id }) => (
        <label key={id} className="flex items-center gap-2 text-sm text-neutral-700 dark:text-neutral-200">
          <input type="checkbox" checked={isIncomeAssumed(assumptions, id)} onChange={(e) => onChange({ ...assumptions, [id]: e.target.checked })} />
          {t(`assumeAll.${id}`)}
        </label>
      ))}
    </div>
  );
}
