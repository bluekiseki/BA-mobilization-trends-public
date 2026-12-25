// The inventory's income settings, which every view (grid, table, outlook, item detail) counts with: one dialog to edit
// them and the button that opens it, which shows what they are set to.
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { FaGear } from 'react-icons/fa6';
import { DEFAULT_RELAY_SETTINGS, setAutoIncomeDefaultLeftover, updateAutoIncomeDungeons, updateAutoIncomeRelay, useAutoIncomeSettings } from '~/store/planner/autoEventIncomeSettings';
import { useResourcePlanStore } from '~/store/planner/useResourcePlanStore';
import type { GiftRule } from '~/utils/student/affectionCalc';
import { isIncomeAssumed } from '~/utils/itemOutlook';
import { DEFAULT_LEFTOVER_DESTS, type DefaultLeftoverDest } from '~/features/inventory/logic/supplyOutlook';
import { INCOME_KIND_LABEL_KEYS } from '~/components/item/MaterialItemTable';
import { TACTICAL_RELAY_MAX_DIFFICULTY, TACTICAL_RELAY_RUN_AP } from '~/data/tacticalRelayDrops';
import { jfdCoinLevel, RAID_DIFFICULTIES, TROPHY_TIER, type DifficultyName } from '~/data/raidCoinData';
import { NUMBER_CLASS } from '~/features/inventory/components/AutoIncomeApFields';
import { IncomeAssumptions } from '~/features/inventory/components/IncomeAssumptions';
import { Dialog } from '~/components/ui/Dialog';
import { JfdCoinSelect } from '~/features/inventory/components/JfdCoinSelect';
import { RANKED_KINDS, TierDot, TierPicker, useRankedTiers } from '~/features/inventory/components/RaidTierPicker';
import { DEFAULT_DUNGEON_SETTINGS, DUNGEON_MAX_DIFFICULTY, DUNGEON_MODES, dailyTickets, difficultyLetter, scrimmageRunAp, type DungeonKind, type DungeonMode } from '~/utils/dungeonTickets';
import { Select } from '~/components/ui/Select';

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
  const { mode: autoMode, defaultLeftover, dungeons, relay } = useAutoIncomeSettings();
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
    ...(relay.mode === 'off'
      ? []
      : [
          {
            key: 'relay',
            full: `${t('game:tacticalRelay')} ${t(`planner:outlook.dungeonMode.${relay.mode}`)} · ${t(`planner:outlook.relayOrder.${relay.first ? 'first' : 'last'}`)}`,
            short: relay.first === DEFAULT_RELAY_SETTINGS.first ? null : t('planner:outlook.relayOrder.last'),
          },
        ]),
  ];
}

/** The button that opens the income settings, with the values they are set to inside it. */
export function IncomeSettingsButton({ onOpen }: { onOpen: () => void }) {
  const { t } = useTranslation(['ui', 'planner']);
  const parts = useIncomeSettingsSummary();
  return (
    <button
      type="button"
      onClick={onOpen}
      title={parts.map((part) => part.full).join('\n')}
      className="flex h-7 min-w-0 max-w-full items-stretch rounded-control border border-neutral-300 text-xs text-neutral-700 transition-colors hover:border-ba-btn-blue-dark dark:border-neutral-600 dark:text-neutral-200 dark:hover:border-ba-btn-blue"
    >
      <span className="flex shrink-0 items-center gap-1 border-r border-neutral-300 px-2.5 font-semibold dark:border-neutral-600">
        <FaGear size={10} />
        {t('planner:inventory.settings')}
      </span>
      <span className="block min-w-0 truncate self-center px-2 text-left text-neutral-500 dark:text-neutral-400">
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

const GIFT_RULES: readonly GiftRule[] = ['all', 'preferred', 'maxOnly'];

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
  const giftRule = useResourcePlanStore((s) => s.giftRule) ?? 'all';
  const updatePlan = useResourcePlanStore((s) => s.update);
  const { defaultLeftover, dungeons, relay } = useAutoIncomeSettings();
  const { globalConfig, unplanned, setGlobalTier, setGlobalDifficulty, tierLabel } = useRankedTiers();
  const kindLabel = (kind: keyof typeof INCOME_KIND_LABEL_KEYS) => t(INCOME_KIND_LABEL_KEYS[kind]);
  const floorValue = (value: string) => Math.min(floorCap, Math.max(0, Math.trunc(Number(value) || 0)));

  return (
    <Dialog title={t('planner:inventory.settings')} className="max-h-[90vh] sm:max-w-md" onClose={onClose}>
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
            <Select value={defaultLeftover} onChange={(e) => setAutoIncomeDefaultLeftover(e.target.value as DefaultLeftoverDest)}>
              {DEFAULT_LEFTOVER_DESTS.map((dest) => (
                <option key={dest} value={dest}>
                  {t(`planner:outlook.dest.${dest}`)}
                </option>
              ))}
            </Select>
          </SettingRow>
          {RANKED_KINDS.map((kind) => (
            <SettingRow key={kind} label={kindLabel(kind)}>
              {/* Seasons climb to this difficulty from Hard, one clear per step (see seasonClearsByDifficulty). */}
              <Select
                value={globalConfig(kind).killDifficulty}
                onChange={(e) => setGlobalDifficulty(kind, e.target.value as DifficultyName)}
                disabled={unplanned(kind)}
                aria-label={`${kindLabel(kind)} ${t('resources:raid.killDifficulty')}`}
                title={unplanned(kind) ? t('planner:outlook.raidUnplanned') : t('resources:raid.killDifficulty')}
              >
                {RAID_DIFFICULTIES.map((difficulty) => (
                  <option key={difficulty} value={difficulty}>
                    {difficulty}
                  </option>
                ))}
              </Select>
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
              <Select
                value={dungeons[kind]}
                title={t('planner:outlook.dungeonHint')}
                aria-label={kindLabel(kind)}
                onChange={(e) => updateAutoIncomeDungeons({ [kind]: e.target.value as DungeonMode })}
              >
                {DUNGEON_MODES.map((mode) => (
                  <option key={mode} value={mode}>
                    {t(`planner:outlook.dungeonMode.${mode}`)}
                  </option>
                ))}
              </Select>
              {dungeons[kind] !== 'off' && (
                <Select
                  value={dungeons[DIFFICULTY_KEY[kind]]}
                  aria-label={`${kindLabel(kind)} ${t('game:difficulty')}`}
                  onChange={(e) => updateAutoIncomeDungeons({ [DIFFICULTY_KEY[kind]]: Number(e.target.value) })}
                >
                  {Array.from({ length: DUNGEON_MAX_DIFFICULTY[kind] }, (_, i) => i + 1).map((difficulty) => (
                    <option key={difficulty} value={difficulty}>
                      {`${t('game:difficulty')} ${difficultyLetter(difficulty)}`}
                    </option>
                  ))}
                </Select>
              )}
            </SettingRow>
          ))}
          <SettingRow label={`${t('game:tacticalRelay')} (x${TACTICAL_RELAY_RUN_AP} AP)`}>
            <Select value={relay.mode} title={t('planner:outlook.relayHint')} aria-label={t('game:tacticalRelay')} onChange={(e) => updateAutoIncomeRelay({ mode: e.target.value as DungeonMode })}>
              {DUNGEON_MODES.map((mode) => (
                <option key={mode} value={mode}>
                  {t(`planner:outlook.dungeonMode.${mode}`)}
                </option>
              ))}
            </Select>
            {relay.mode !== 'off' && (
              <Select value={relay.difficulty} aria-label={`${t('game:tacticalRelay')} ${t('game:difficulty')}`} onChange={(e) => updateAutoIncomeRelay({ difficulty: Number(e.target.value) })}>
                {Array.from({ length: TACTICAL_RELAY_MAX_DIFFICULTY }, (_, i) => i + 1).map((difficulty) => (
                  <option key={difficulty} value={difficulty}>
                    {`${t('game:difficulty')} ${difficultyLetter(difficulty)}`}
                  </option>
                ))}
              </Select>
            )}
          </SettingRow>
          {relay.mode !== 'off' && (
            <SettingRow label={t('planner:outlook.relayOrder.label')}>
              <Select value={relay.first ? 'first' : 'last'} aria-label={t('planner:outlook.relayOrder.label')} onChange={(e) => updateAutoIncomeRelay({ first: e.target.value === 'first' })}>
                <option value="first">{t('planner:outlook.relayOrder.first')}</option>
                <option value="last">{t('planner:outlook.relayOrder.last')}</option>
              </Select>
            </SettingRow>
          )}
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
          {/* Gifts the affection goals may use, as the affection tab's rule. */}
          <SettingRow label={t('planner:affectionTab.rules.giftRule')}>
            <Select
              value={giftRule}
              aria-label={t('planner:affectionTab.rules.giftRule')}
              title={giftRule === 'maxOnly' ? t('planner:affectionTab.rules.maxOnlyHelp') : undefined}
              onChange={(e) => updatePlan({ giftRule: e.target.value as GiftRule })}
            >
              {GIFT_RULES.map((rule) => (
                <option key={rule} value={rule}>
                  {t(`planner:affectionTab.rules.${rule}`)}
                </option>
              ))}
            </Select>
          </SettingRow>
        </div>
      </div>
    </Dialog>
  );
}
