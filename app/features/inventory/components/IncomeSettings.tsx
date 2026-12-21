// The inventory's income settings, which every view (grid, table, outlook, item detail) counts with: one dialog to edit
// them and the button that opens it, which shows what they are set to.
import { useEffect, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { FaTimes } from 'react-icons/fa';
import { FaGear } from 'react-icons/fa6';
import { setAutoIncomeDefaultLeftover, updateAutoIncomeDungeons, useAutoIncomeSettings } from '~/store/planner/autoEventIncomeSettings';
import { useResourcePlanStore } from '~/store/planner/useResourcePlanStore';
import { isIncomeAssumed } from '~/utils/itemOutlook';
import { LEFTOVER_DESTS, type LeftoverDest } from '~/features/inventory/logic/supplyOutlook';
import { INCOME_KIND_LABEL_KEYS } from '~/components/item/MaterialItemTable';
import { jfdCoinLevel, RAID_DIFFICULTIES, TROPHY_TIER, type DifficultyName } from '~/data/raidCoinData';
import { NUMBER_CLASS, SELECT_CLASS } from '~/features/inventory/components/AutoIncomeApFields';
import { IncomeAssumptions } from '~/features/inventory/components/IncomeAssumptions';
import { JfdCoinSelect } from '~/features/inventory/components/JfdCoinSelect';
import { RANKED_KINDS, TierDot, TierPicker, useRankedTiers } from '~/features/inventory/components/RaidTierPicker';
import { DEFAULT_DUNGEON_SETTINGS, DUNGEON_MAX_DIFFICULTY, DUNGEON_MODES, dailyTickets, difficultyLetter, scrimmageRunAp, type DungeonKind, type DungeonMode } from '~/utils/dungeonTickets';

const FLOOR_CLASS = `${NUMBER_CLASS} w-12`;
const DUNGEON_KINDS: readonly DungeonKind[] = ['bounty', 'scrimmage'];
const DIFFICULTY_KEY = { bounty: 'bountyDifficulty', scrimmage: 'scrimmageDifficulty' } as const;

interface SummaryPart {
  key: string;
  /** The setting spelled out, for the tooltip. */
  full: string;
  /** Just its value, as the button shows it; null leaves it to the tooltip. */
  short: ReactNode;
}

/** The settings in the order the dialog lists them; sources not counted are left out. */
function useIncomeSettingsSummary(): SummaryPart[] {
  const { t } = useTranslation(['planner', 'resources', 'game', 'calendar']);
  const { mode: autoMode, defaultLeftover, dungeons } = useAutoIncomeSettings();
  const assumptions = useResourcePlanStore((s) => s.assumeAllIncome);
  const jfdDefaultCoins = useResourcePlanStore((s) => s.jfdDefaultDailyCoins);
  const defaultFloor = useResourcePlanStore((s) => s.multifloorDefaultMaxFloor);
  const { globalConfig, unplanned, tierLabel } = useRankedTiers();
  const kindLabel = (kind: keyof typeof INCOME_KIND_LABEL_KEYS) => t(INCOME_KIND_LABEL_KEYS[kind]);
  const eventMode = autoMode === 'unplanned' ? 'auto' : autoMode === 'all' ? 'autoAll' : 'planner';
  const eventValue = t(`planner:inventory.incomeSummary.${eventMode}`);
  const destValue = t(`planner:outlook.dest.${defaultLeftover}`);
  const jfdCoins = jfdCoinLevel(jfdDefaultCoins);
  return [
    { key: 'event', full: `${t('resources:assumeAll.eventTitle')}: ${eventValue}`, short: eventValue },
    {
      key: 'dest',
      full: `${t('planner:outlook.defaultDest')}: ${destValue}`,
      short: defaultLeftover === 'auto' ? t('planner:inventory.incomeSummary.destAuto') : destValue,
    },
    ...RANKED_KINDS.flatMap((kind): SummaryPart[] => {
      if (!isIncomeAssumed(assumptions, kind)) return [];
      if (unplanned(kind)) return [{ key: kind, full: kindLabel(kind), short: kindLabel(kind) }];
      const { trophy, killDifficulty } = globalConfig(kind);
      const tier = TROPHY_TIER[trophy];
      return [
        {
          key: kind,
          full: `${kindLabel(kind)} ${killDifficulty} ${tierLabel(tier)}`,
          short: (
            <span className="inline-flex items-center gap-1">
              <TierDot tier={tier} />
              {killDifficulty}
            </span>
          ),
        },
      ];
    }),
    ...(isIncomeAssumed(assumptions, 'jfd') ? [{ key: 'jfd', full: `${kindLabel('jfd')} ${jfdCoins}`, short: String(jfdCoins) }] : []),
    { key: 'multifloor', full: `${kindLabel('multifloor')} ${defaultFloor}F`, short: `${defaultFloor}F` },
    // Only a run setting changed from its default shows; the full text lists the rest.
    ...DUNGEON_KINDS.flatMap((kind): SummaryPart[] => {
      if (dungeons[kind] === 'off') return [];
      const value = `${kindLabel(kind)} ${t(`planner:outlook.dungeonMode.${dungeons[kind]}`)}`;
      return [{ key: kind, full: value, short: dungeons[kind] === DEFAULT_DUNGEON_SETTINGS[kind] ? null : value }];
    }),
  ];
}

/** The button that opens the income settings, with the values they are set to inside it. */
export function IncomeSettingsButton({ onOpen }: { onOpen: () => void }) {
  const { t } = useTranslation('ui');
  const parts = useIncomeSettingsSummary();
  return (
    <button
      type="button"
      onClick={onOpen}
      title={parts.map((part) => part.full).join('\n')}
      className="flex min-w-0 max-w-full items-stretch rounded border border-neutral-200 text-xs text-neutral-600 transition-colors hover:border-blue-400 dark:border-neutral-700 dark:text-neutral-300"
    >
      <span className="flex shrink-0 items-center gap-1 px-2.5 py-1.5 font-semibold">
        <FaGear size={10} />
        {t('history.detailFields.incomeConfig')}
      </span>
      <span className="block min-w-0 truncate border-l border-neutral-200 px-2 py-1.5 text-left text-neutral-500 dark:border-neutral-700 dark:text-neutral-400">
        {parts
          .filter((part) => part.short !== null)
          .map((part, index) => (
            <span key={part.key}>
              {index > 0 && ' · '}
              {part.short}
            </span>
          ))}
      </span>
    </button>
  );
}

function SettingRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 py-1.5">
      <span className="text-neutral-700 dark:text-neutral-200">{label}</span>
      <span className="flex items-center gap-1.5">{children}</span>
    </div>
  );
}

interface IncomeSettingsDialogProps {
  /** Highest floor the multifloor rewards know. */
  floorCap: number;
  onOpenEventBatch: () => void;
  onOpenAutoSettings: () => void;
  onClose: () => void;
}

/** Every income setting the page counts with: event income, the assumed rewards and each content's default. */
export function IncomeSettingsDialog({ floorCap, onOpenEventBatch, onOpenAutoSettings, onClose }: IncomeSettingsDialogProps) {
  const { t } = useTranslation(['planner', 'resources', 'game', 'ui', 'calendar']);
  const assumptions = useResourcePlanStore((s) => s.assumeAllIncome);
  const jfdDefaultCoins = useResourcePlanStore((s) => s.jfdDefaultDailyCoins);
  const defaultFloor = useResourcePlanStore((s) => s.multifloorDefaultMaxFloor);
  const updatePlan = useResourcePlanStore((s) => s.update);
  const { defaultLeftover, dungeons } = useAutoIncomeSettings();
  const { globalConfig, unplanned, setGlobalTier, setGlobalDifficulty, tierLabel } = useRankedTiers();
  const kindLabel = (kind: keyof typeof INCOME_KIND_LABEL_KEYS) => t(INCOME_KIND_LABEL_KEYS[kind]);
  const floorValue = (value: string) => Math.min(floorCap, Math.max(0, Math.trunc(Number(value) || 0)));
  const title = t('ui:history.detailFields.incomeConfig');

  // Esc closes the dialog from anywhere, as the other inventory sheets do.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[260] flex items-end justify-center bg-black/30 p-0 sm:items-center sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-label={title}
        className="flex max-h-[90vh] w-full flex-col overflow-hidden rounded-t-xl border-t border-neutral-200 bg-white sm:max-w-md sm:rounded-lg sm:border dark:border-neutral-700 dark:bg-neutral-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-neutral-200 p-4 pb-3 dark:border-neutral-800">
          <h2 className="text-sm font-semibold text-neutral-800 dark:text-neutral-100">{title}</h2>
          <button type="button" onClick={onClose} className="text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200" aria-label={t('ui:close')}>
            <FaTimes size={14} />
          </button>
        </div>
        <div className="flex flex-col gap-4 overflow-y-auto p-4 text-xs">
          <IncomeAssumptions assumptions={assumptions} onChange={(next) => updatePlan({ assumeAllIncome: next })} onOpenAutoSettings={onOpenAutoSettings} />
          <div className="flex flex-col border-t border-neutral-200 pt-3 dark:border-neutral-700">
            <div className="flex items-center justify-between gap-3">
              <span className="font-semibold text-neutral-500 dark:text-neutral-400">{t('planner:outlook.title')}</span>
              <button type="button" onClick={onOpenEventBatch} className="text-blue-600 hover:underline dark:text-blue-400">
                {t('planner:outlook.eventBatch')}
              </button>
            </div>
            <SettingRow label={t('planner:outlook.defaultDest')}>
              <select value={defaultLeftover} onChange={(e) => setAutoIncomeDefaultLeftover(e.target.value as LeftoverDest)} className={SELECT_CLASS}>
                {LEFTOVER_DESTS.map((dest) => (
                  <option key={dest} value={dest}>
                    {t(`planner:outlook.dest.${dest}`)}
                  </option>
                ))}
              </select>
            </SettingRow>
            {RANKED_KINDS.map((kind) => (
              <SettingRow key={kind} label={kindLabel(kind)}>
                {/* Seasons climb to this difficulty from Hard, one clear per step (see seasonClearsByDifficulty). */}
                <select
                  value={globalConfig(kind).killDifficulty}
                  onChange={(e) => setGlobalDifficulty(kind, e.target.value as DifficultyName)}
                  disabled={unplanned(kind)}
                  aria-label={`${kindLabel(kind)} ${t('resources:raid.killDifficulty')}`}
                  title={unplanned(kind) ? t('planner:outlook.raidUnplanned') : t('resources:raid.killDifficulty')}
                  className={`${SELECT_CLASS} disabled:cursor-not-allowed disabled:opacity-50`}
                >
                  {RAID_DIFFICULTIES.map((difficulty) => (
                    <option key={difficulty} value={difficulty}>
                      {difficulty}
                    </option>
                  ))}
                </select>
                <TierPicker
                  value={TROPHY_TIER[globalConfig(kind).trophy]}
                  label={kindLabel(kind)}
                  tierLabel={tierLabel}
                  onChange={(tier) => tier !== null && setGlobalTier(kind, tier)}
                  disabledTitle={unplanned(kind) ? t('planner:outlook.raidUnplanned') : undefined}
                  showLabel
                />
              </SettingRow>
            ))}
            <SettingRow label={kindLabel('jfd')}>
              <JfdCoinSelect
                value={jfdDefaultCoins}
                onChange={(coins) => coins !== null && updatePlan({ jfdDefaultDailyCoins: coins })}
                ariaLabel={`${kindLabel('jfd')} ${t('resources:income.coinsPerRun')}`}
                className={SELECT_CLASS}
              />
              <span className="text-neutral-500 dark:text-neutral-400">{t('resources:income.coinsPerRun')}</span>
            </SettingRow>
            <SettingRow label={kindLabel('multifloor')}>
              <input
                type="number"
                min={0}
                max={floorCap}
                value={defaultFloor || ''}
                placeholder="0"
                aria-label={kindLabel('multifloor')}
                onChange={(e) => updatePlan({ multifloorDefaultMaxFloor: floorValue(e.target.value) })}
                className={FLOOR_CLASS}
              />
              F
            </SettingRow>
            {DUNGEON_KINDS.map((kind) => (
              <SettingRow key={kind} label={kind === 'scrimmage' && dungeons.scrimmage !== 'off' ? `${kindLabel(kind)} (x${scrimmageRunAp(dungeons)} AP)` : kindLabel(kind)}>
                <select
                  value={dungeons[kind]}
                  title={t('planner:outlook.dungeonHint')}
                  aria-label={kindLabel(kind)}
                  onChange={(e) => updateAutoIncomeDungeons({ [kind]: e.target.value as DungeonMode })}
                  className={SELECT_CLASS}
                >
                  {DUNGEON_MODES.map((mode) => (
                    <option key={mode} value={mode}>
                      {t(`planner:outlook.dungeonMode.${mode}`)}
                    </option>
                  ))}
                </select>
                {dungeons[kind] !== 'off' && (
                  <select
                    value={dungeons[DIFFICULTY_KEY[kind]]}
                    aria-label={`${kindLabel(kind)} ${t('game:difficulty')}`}
                    onChange={(e) => updateAutoIncomeDungeons({ [DIFFICULTY_KEY[kind]]: Number(e.target.value) })}
                    className={SELECT_CLASS}
                  >
                    {Array.from({ length: DUNGEON_MAX_DIFFICULTY[kind] }, (_, i) => i + 1).map((difficulty) => (
                      <option key={difficulty} value={difficulty}>
                        {`${t('game:difficulty')} ${difficultyLetter(difficulty)}`}
                      </option>
                    ))}
                  </select>
                )}
              </SettingRow>
            ))}
            <SettingRow label={t('planner:outlook.ticketsPerDay', { count: dailyTickets(dungeons) })}>
              <label className="flex items-center gap-1" title={t('planner:outlook.monthlyPassHint')}>
                <input type="checkbox" checked={dungeons.monthlyPass} onChange={(e) => updateAutoIncomeDungeons({ monthlyPass: e.target.checked })} />
                {t('planner:outlook.monthlyPass')}
              </label>
              <label className="flex items-center gap-1" title={t('planner:outlook.halfPassHint')}>
                <input type="checkbox" checked={dungeons.halfPass} onChange={(e) => updateAutoIncomeDungeons({ halfPass: e.target.checked })} />
                {t('planner:outlook.halfPass')}
              </label>
            </SettingRow>
          </div>
        </div>
      </div>
    </div>
  );
}
