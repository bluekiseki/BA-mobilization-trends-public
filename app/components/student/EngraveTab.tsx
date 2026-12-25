import { useTranslation } from 'react-i18next';
import { ENGRAVE_TOPIC_ENDS } from '~/data/engraveData';
import { useGlobalStore, type GrowthPlan } from '~/store/planner/useGlobalStore';
import type { EventData, IconData, Student } from '~/types/plannerData';
import { calcEngraveEleph, calcEngraveNeeds, engraveMaxOf, engraveStatGain } from '~/utils/student/engrave';
import { useCurrentLockHint } from './CurrentLockToggle';
import { EditableLevelDisplay } from './EditableLevelDisplay';
import { GrowthRangeSlider, moveGrowthRange, type GrowthRangeValue } from './GrowthRangeSlider';
import { InlineCostHint } from './InlineCostHint';

// Raw stat name -> label key. "_Coefficient" and the names listed in PERCENT_STATS are in 1/10000.
const STAT_LABEL_KEYS: Record<string, string> = {
  MaxHP: 'stat:Buff_MAXHP',
  AttackPower: 'stat:Buff_ATK',
  DefensePower: 'stat:Buff_DEF',
  HealPower: 'stat:Buff_HealPower',
  DodgePoint: 'stat:Buff_Dodge',
  RegenCost: 'stat:Buff_CostRegen',
  EnhanceExDamageRate: 'stat:Buff_EnhanceExDamageRate',
  EnhanceBasicsDamageRate: 'stat:Buff_EnhanceBasicsDamageRate',
  ExtendBuffDuration: 'stat:Buff_ExtendBuffDuration',
  ExtendDebuffDuration: 'stat:Buff_ExtendDebuffDuration',
  ExtendCrowdControlDuration: 'stat:Buff_ExtendCrowdControlDuration',
  HealRate: 'engraveTab.stats.healRate',
  AddDamageRatioSynergyBulletType: 'engraveTab.stats.synergyDamage',
  AddStreetTerrainFactor: 'engraveTab.stats.streetDamage',
  AddOutdoorTerrainFactor: 'engraveTab.stats.outdoorDamage',
  AddIndoorTerrainFactor: 'engraveTab.stats.indoorDamage',
  ReduceResistDamagedRate: 'engraveTab.stats.resistReduction',
  AddSummonedObstacleDamagedRatio: 'engraveTab.stats.coverReduction',
};
const PERCENT_STATS = new Set([
  'EnhanceExDamageRate',
  'EnhanceBasicsDamageRate',
  'HealRate',
  'AddDamageRatioSynergyBulletType',
  'AddStreetTerrainFactor',
  'AddOutdoorTerrainFactor',
  'AddIndoorTerrainFactor',
  'ReduceResistDamagedRate',
  'AddSummonedObstacleDamagedRatio',
]);

interface EngraveTabProps {
  plan: GrowthPlan;
  studentInfo: Student;
  iconData?: IconData;
  eventData?: EventData;
  /** Unrecruited plan: `current` is fixed to the recruit baseline. */
  currentLocked?: boolean;
  /** The current state is locked against edits: its values stay visible but read-only. */
  currentReadOnly?: boolean;
}

export const EngraveTab = ({ plan, studentInfo, iconData, eventData, currentLocked = false, currentReadOnly = false }: EngraveTabProps) => {
  const lockHint = useCurrentLockHint(currentReadOnly);
  const { t } = useTranslation(['planner', 'game', 'stat', 'ui']);
  const updateGrowthRange = useGlobalStore((state) => state.updateGrowthRange);
  if (plan.studentId === null) return null;

  const max = engraveMaxOf(plan.studentId);
  const value: GrowthRangeValue = { current: plan.current.engrave ?? 0, target: plan.target.engrave ?? 0 };
  const change = (next: GrowthRangeValue) => updateGrowthRange(plan.uuid, { kind: 'scalar', field: 'engrave' }, next.current, next.target);

  const needs = calcEngraveNeeds(value.current, value.target, studentInfo.BulletType);
  const eleph = calcEngraveEleph(value.current, value.target);
  if (eleph > 0) needs[`Item_${plan.studentId}`] = eleph;

  // A stat raised both by a flat amount and by a percentage takes one row; the two cannot be added up
  const gains = new Map<string, { flat: number; percent: number }>();
  for (const [stat, amount] of Object.entries(engraveStatGain(plan.studentId, value.current, value.target))) {
    const [name = '', kind] = stat.split('_');
    const gain = gains.get(name) ?? { flat: 0, percent: 0 };
    if (kind === 'Coefficient' || PERCENT_STATS.has(name)) gain.percent += amount / 100;
    else gain.flat += amount;
    gains.set(name, gain);
  }
  const formatGain = ({ flat, percent }: { flat: number; percent: number }) => [flat ? `+${flat.toLocaleString()}` : '', percent ? `+${percent.toLocaleString()}%` : ''].filter(Boolean).join(', ');

  return (
    <div className="flex flex-col gap-2 py-1 text-neutral-700 dark:text-neutral-200">
      <div className="flex items-center justify-between">
        <span className="text-sm font-semibold text-neutral-600 dark:text-neutral-300">{t('engraveTab.level')}</span>
        <div className="flex items-center gap-1">
          <EditableLevelDisplay
            value={value.current}
            max={max}
            min={0}
            disabled={currentLocked}
            readOnly={currentReadOnly}
            onChange={(next) => change(moveGrowthRange(value, 'current', next))}
            textClassName="font-mono text-sm text-neutral-500 dark:text-neutral-400"
          />
          <span className="px-1 text-[10px] text-neutral-400 dark:text-neutral-500">➜</span>
          <EditableLevelDisplay
            value={value.target}
            max={max}
            min={0}
            onChange={(next) => change(moveGrowthRange(value, 'target', next, currentReadOnly))}
            textClassName="font-mono text-sm text-blue-600 dark:text-blue-400"
          />
        </div>
      </div>
      <GrowthRangeSlider
        label={t('engraveTab.level')}
        currentLabel={t('ui:current')}
        targetLabel={t('ui:target')}
        min={0}
        max={max}
        value={value}
        marks={ENGRAVE_TOPIC_ENDS.map((end) => ({ value: end, label: <span className="text-[10px] text-neutral-400 dark:text-neutral-500">{end}</span> }))}
        disabled={{ current: currentLocked || currentReadOnly }}
        disabledHint={{ current: currentLocked ? undefined : lockHint }}
        hideCurrent={currentLocked}
        onChange={change}
      />
      {gains.size > 0 && (
        <dl className="mt-2 grid grid-cols-1 gap-x-8 gap-y-0.5 text-xs sm:grid-cols-2 lg:grid-cols-3">
          {[...gains].map(([stat, gain]) => (
            <div key={stat} className="flex justify-between gap-2">
              <dt className="text-neutral-500 dark:text-neutral-400">{t(STAT_LABEL_KEYS[stat] ?? stat, { defaultValue: stat })}</dt>
              <dd className="font-mono text-blue-600 dark:text-blue-400">{formatGain(gain)}</dd>
            </div>
          ))}
        </dl>
      )}
      <InlineCostHint needs={needs} iconData={iconData} eventData={eventData} />
    </div>
  );
};
