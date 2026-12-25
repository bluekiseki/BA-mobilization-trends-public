// components/planner/resources/RaidConfigFields.tsx
import { useTranslation } from 'react-i18next';
import { calcRaidCoins, RAID_DIFFICULTIES, RAID_TROPHIES } from '~/data/raidCoinData';
import type { DifficultyName, RaidDetailConfig } from '~/data/raidCoinData';
import { Select } from '~/components/ui/Select';

interface RaidConfigFieldsProps {
  config: RaidDetailConfig;
  isRaid: boolean;
  /** Top difficulty the season (or each Grand Assault boss) opens, for one season's own row; the coins count only that far. */
  caps?: DifficultyName[];
  onChange: (c: RaidDetailConfig) => void;
}

export function RaidConfigFields({ config, isRaid, caps, onChange }: RaidConfigFieldsProps) {
  const { t } = useTranslation('resources');
  const { t: t_g } = useTranslation('game');
  const { normalCoin, premiumCoin, eligma } = calcRaidCoins(config, isRaid, caps);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-3 items-end">
        <div>
          <p className="text-[10px] text-neutral-400 dark:text-neutral-500 mb-1">{t('raid.killDifficulty')}</p>
          <Select value={config.killDifficulty} onChange={(e) => onChange({ ...config, killDifficulty: e.target.value as RaidDetailConfig['killDifficulty'] })}>
            {RAID_DIFFICULTIES.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </Select>
        </div>

        <div>
          <p className="text-[10px] text-neutral-400 dark:text-neutral-500 mb-1">{t_g('trophy')}</p>
          <Select value={config.trophy} onChange={(e) => onChange({ ...config, trophy: e.target.value as RaidDetailConfig['trophy'] })}>
            {RAID_TROPHIES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </Select>
        </div>
      </div>

      <div className="flex flex-wrap gap-3 text-xs text-neutral-500 dark:text-neutral-400">
        <span>
          {t('raid.normal')} <b className="text-neutral-700 dark:text-neutral-200">{normalCoin}</b>
        </span>
        <span>
          {t('raid.premium')} <b className="text-neutral-700 dark:text-neutral-200">{premiumCoin}</b>
        </span>
        <span>
          {t_g('eligma')} <b className="text-neutral-700 dark:text-neutral-200">{eligma}</b>
        </span>
      </div>
    </div>
  );
}
