import { useTranslation } from 'react-i18next';
import { ENGRAVE_TOPIC_ENDS } from '~/data/engraveData';
import { useGlobalStore, type GrowthPlan } from '~/store/planner/useGlobalStore';
import type { EventData, IconData, Student } from '~/types/plannerData';
import { calcEngraveEleph, calcEngraveNeeds, engraveGains, engraveMaxOf } from '~/utils/student/engrave';
import { useCurrentLockHint } from './CurrentLockToggle';
import { EngraveStatLabel } from './EngraveStatLabel';
import { EditableLevelDisplay } from './EditableLevelDisplay';
import { GrowthRangeSlider, moveGrowthRange, type GrowthRangeValue } from './GrowthRangeSlider';
import { InlineCostHint } from './InlineCostHint';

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
  const { t } = useTranslation(['planner', 'ui']);
  const updateGrowthRange = useGlobalStore((state) => state.updateGrowthRange);
  if (plan.studentId === null) return null;

  const max = engraveMaxOf(plan.studentId);
  const value: GrowthRangeValue = { current: plan.current.engrave ?? 0, target: plan.target.engrave ?? 0 };
  const change = (next: GrowthRangeValue) => updateGrowthRange(plan.uuid, { kind: 'scalar', field: 'engrave' }, next.current, next.target);

  const needs = calcEngraveNeeds(value.current, value.target, studentInfo.BulletType);
  const eleph = calcEngraveEleph(value.current, value.target);
  if (eleph > 0) needs[`Item_${plan.studentId}`] = eleph;

  const gains = engraveGains(plan.studentId, value.current, value.target);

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
          {[...gains].map(([stat, parts]) => (
            <div key={stat} className="flex items-center justify-between gap-2">
              <dt className="text-neutral-500 dark:text-neutral-400">
                <EngraveStatLabel stat={stat} />
              </dt>
              <dd className="font-mono text-blue-600 dark:text-blue-400">{parts.join(', ')}</dd>
            </div>
          ))}
        </dl>
      )}
      <InlineCostHint needs={needs} iconData={iconData} eventData={eventData} />
    </div>
  );
};
