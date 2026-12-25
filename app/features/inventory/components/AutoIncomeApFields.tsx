import { useTranslation } from 'react-i18next';
import { setAutoIncomeHighAreaFirst, updateAutoIncomeAp, useAutoIncomeSettings } from '~/store/planner/autoEventIncomeSettings';
import { Select } from '~/components/ui/Select';

export const NUMBER_CLASS = 'h-7 w-14 rounded border border-neutral-300 bg-white px-1 text-right text-xs text-neutral-900 dark:border-neutral-600 dark:bg-neutral-900 dark:text-neutral-100';
export const PVP_REFILLS = [0, 1, 2, 3, 4];
const CAFE_RANKS = [6, 7, 8, 9, 10];

export const clampInt = (value: string, min: number, max: number) => Math.min(max, Math.max(min, Math.trunc(Number(value) || 0)));

/** The AP calculator's settings used by the event estimates and the supply outlook (fields only; the caller lays them out). */
export function AutoIncomeApFields() {
  const { t } = useTranslation(['planner', 'game']);
  const { ap, highAreaFirst } = useAutoIncomeSettings();
  return (
    <>
      <label className="flex items-center gap-1.5" title={t('label.highAreaFirstHint')}>
        {t('ui.resourceEfficiencyAreaLabel')}
        <Select value={highAreaFirst ? 'high' : 'all'} onChange={(e) => setAutoIncomeHighAreaFirst(e.target.value === 'high')}>
          <option value="all">{t('label.allAreasFirst')}</option>
          <option value="high">{t('label.highAreaFirst')}</option>
        </Select>
      </label>
      <label className="flex items-center gap-1.5">
        {t('ui.cafeRank')}
        <Select value={ap.cafeRank} onChange={(e) => updateAutoIncomeAp({ cafeRank: Number(e.target.value) })}>
          {CAFE_RANKS.map((rank) => (
            <option key={rank} value={rank}>
              Lv.{rank}
            </option>
          ))}
        </Select>
      </label>
      <label className="flex items-center gap-1.5">
        {t('label.dailyPyroRefills')}
        <input type="number" min={0} max={20} value={ap.gemRefills} onChange={(e) => updateAutoIncomeAp({ gemRefills: clampInt(e.target.value, 0, 20) })} className={NUMBER_CLASS} />
      </label>
      <label className="flex items-center gap-1.5">
        {t('game:tacticalChallenge')} (x90 AP)
        <Select value={ap.pvpRefills} onChange={(e) => updateAutoIncomeAp({ pvpRefills: Number(e.target.value) })}>
          {PVP_REFILLS.map((count) => (
            <option key={count} value={count}>
              {count}
            </option>
          ))}
        </Select>
      </label>
      <label className="flex items-center gap-1.5">
        {t('ui.hardFarming')} (x-20 AP)
        <input type="number" min={0} max={99} value={ap.hardStages} onChange={(e) => updateAutoIncomeAp({ hardStages: clampInt(e.target.value, 0, 99) })} className={NUMBER_CLASS} />
      </label>
      <label className="flex items-center gap-1.5">
        {t('ui.otherDailyApConsumption')}
        <input
          type="number"
          min={-9999}
          max={9999}
          value={ap.miscDailySpend}
          onChange={(e) => updateAutoIncomeAp({ miscDailySpend: clampInt(e.target.value, -9999, 9999) })}
          className={NUMBER_CLASS}
        />
      </label>
      <label className="flex items-center gap-1.5">
        <input type="checkbox" checked={ap.apPackage} onChange={(e) => updateAutoIncomeAp({ apPackage: e.target.checked })} />
        {t('label.twoWeekApPackage')} (x150 AP)
      </label>
    </>
  );
}
