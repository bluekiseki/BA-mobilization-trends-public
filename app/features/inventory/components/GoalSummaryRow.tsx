import type { SummaryPoolStat } from '~/features/inventory/types';
import { useTranslation } from 'react-i18next';
import { InfoTip } from '~/components/ui/InfoTip';
import { IconImage } from '~/components/item/IconImage';
import type { IconData } from '~/types/plannerData';

interface GoalSummaryRowProps {
  pools: SummaryPoolStat[];
  iconData: IconData;
  /** The pools' owned XP also counts the expected income. */
  withIncome: boolean;
}

/** XP coverage for fungible material pools, shown while comparing inventory against goals. */
export const GoalSummaryRow = ({ pools, iconData, withIncome }: GoalSummaryRowProps) => {
  const { t } = useTranslation(['planner', 'game']);
  const tStr = t as (k: string) => string;
  const ownedLabel = withIncome ? t('planner:inventory.ownedWithIncome') : t('planner:itemScannerV2.current');
  const visible = pools.filter((p) => p.requiredXp > 0);
  if (visible.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pb-3 text-xs">
      {visible.map((p) => {
        const covered = p.ownedXp >= p.requiredXp;
        const [iconType, iconItemId] = p.iconKey.split('_');
        const rawIcon = iconData[iconType]?.[iconItemId];
        return (
          <div key={p.labelKey} className="flex items-center gap-1.5">
            {rawIcon && (
              <span className="flex h-4 w-4 justify-center overflow-hidden">
                <IconImage value={rawIcon} className="h-full w-auto max-w-none" />
              </span>
            )}
            <span className="text-neutral-500 dark:text-neutral-400">{tStr(p.labelKey)}</span>
            {p.tooltipKey && <InfoTip text={tStr(p.tooltipKey)} />}
            <span className={`tabular-nums font-medium ${covered ? 'text-green-500' : 'text-red-400'}`}>
              {ownedLabel} {Math.floor(p.ownedXp).toLocaleString()} / {t('planner:dice_race.goalTitle')} {Math.ceil(p.requiredXp).toLocaleString()} XP
            </span>
          </div>
        );
      })}
    </div>
  );
};
