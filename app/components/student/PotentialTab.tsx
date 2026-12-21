// app/components/planner/StudentGrowth/PotentialTab.tsx

import { useCurrentLockHint } from './CurrentLockToggle';
import { EditableLevelDisplay } from './EditableLevelDisplay';
import { useTranslation } from 'react-i18next';
import { FiAlertCircle } from 'react-icons/fi';
import { useGlobalStore, type GrowthPlan } from '~/store/planner/useGlobalStore';
import type { EventData, IconData, Student } from '~/types/plannerData';
import { calcPotentialStatNeeds } from '~/utils/calculatedGrowthNeeds';
import { InlineCostHint } from './InlineCostHint';
import { GrowthRangeSlider, moveGrowthRange, type GrowthRangeValue } from './GrowthRangeSlider';

// --- Constants ---
export const WB_HP_ID = 2000;
export const WB_ATK_ID = 2001;
export const WB_HEAL_ID = 2002;

const MAX_POTENTIAL = 25;
const UNLOCK_LEVEL = 90;

// --- Sub-components ---

// --- Component ---
interface PotentialTabProps {
  plan: GrowthPlan;
  iconData?: IconData;
  eventData?: EventData;
  studentInfo?: Student;
  /** Unrecruited plan: `current` is fixed to the recruit baseline. */
  currentLocked?: boolean;
  /** The current state is locked against edits: its values stay visible but read-only. */
  currentReadOnly?: boolean;
}

export const PotentialTab = ({ plan, iconData, eventData, studentInfo, currentLocked = false, currentReadOnly = false }: PotentialTabProps) => {
  // Shown on a slider handle that only the current-state lock holds in place
  const lockHint = useCurrentLockHint(currentReadOnly);
  const { t } = useTranslation(['planner', 'game']);
  const { t: tUi } = useTranslation('ui');
  const updateGrowthRange = useGlobalStore((state) => state.updateGrowthRange);

  const stats = ['hp', 'atk', 'heal'] as const;
  const wbIds = { hp: WB_HP_ID, atk: WB_ATK_ID, heal: WB_HEAL_ID };

  const currentLevel = plan.current.level ?? 1;
  const currentUw = plan.current.uw ?? 0;
  const targetLevel = plan.target.level ?? 1;
  const targetUw = plan.target.uw ?? 0;

  // Unlock condition: Lv.90+ AND UW 1+
  const checkUnlocked = (level: number, uw: number) => level >= UNLOCK_LEVEL && uw > 0;

  const isCurrentUnlocked = checkUnlocked(currentLevel, currentUw);
  const isTargetUnlocked = checkUnlocked(targetLevel, targetUw);

  const statLabels = {
    hp: t('game:hp', 'HP'),
    atk: t('game:atk', 'ATK'),
    heal: t('game:heal', 'HEAL'),
  };

  const handleSliderChange = (stat: (typeof stats)[number], value: GrowthRangeValue) => {
    updateGrowthRange(plan.uuid, { kind: 'potential', stat }, value.current, value.target);
  };

  return (
    // 3-column layout on desktop (lg:grid-cols-3), with spacing (gap-x-8 gap-y-5)
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-5 font-sans text-neutral-700 dark:text-neutral-200 py-1 w-full">
      {stats.map((stat) => {
        const currentVal = plan.current.potential[stat];
        const targetVal = plan.target.potential[stat];
        const iconId = wbIds[stat];

        const isCurrentInvalid = currentVal > 0 && !isCurrentUnlocked;
        const isTargetInvalid = targetVal > 0 && !isTargetUnlocked;
        const hasWarning = isCurrentInvalid || isTargetInvalid;

        return (
          <div key={stat} className="flex flex-col gap-2">
            {/* Header: Label & Value Display */}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                {iconData?.Item?.[iconId] && <img src={`data:image/webp;base64,${iconData.Item[iconId]}`} alt={stat} className="w-8 h-8 object-cover" />}
                <span className="font-semibold text-sm text-neutral-600 dark:text-neutral-300 tracking-wide uppercase">{statLabels[stat]}</span>
              </div>

              <div className="flex items-center gap-1">
                <EditableLevelDisplay
                  value={currentVal}
                  max={MAX_POTENTIAL}
                  min={0}
                  disabled={currentLocked}
                  readOnly={currentReadOnly}
                  onChange={(val) => handleSliderChange(stat, moveGrowthRange({ current: currentVal, target: targetVal }, 'current', val))}
                  textClassName={`font-mono text-sm ${isCurrentInvalid ? 'text-rose-500' : 'text-neutral-500 dark:text-neutral-400'}`}
                />

                <span className={`text-[10px] px-1 ${hasWarning ? 'text-rose-300' : 'text-neutral-400 dark:text-neutral-500'}`}>➜</span>

                <EditableLevelDisplay
                  value={targetVal}
                  max={MAX_POTENTIAL}
                  min={0}
                  onChange={(val) => handleSliderChange(stat, moveGrowthRange({ current: currentVal, target: targetVal }, 'target', val, currentReadOnly))}
                  textClassName={`font-mono text-sm ${isTargetInvalid ? 'text-rose-500' : 'text-blue-600 dark:text-blue-400'}`}
                />
              </div>
            </div>

            {/* Slider */}
            <GrowthRangeSlider
              label={statLabels[stat]}
              currentLabel={tUi('current')}
              targetLabel={tUi('target')}
              min={0}
              max={MAX_POTENTIAL}
              value={{ current: currentVal, target: targetVal }}
              invalid={{ current: isCurrentInvalid, target: isTargetInvalid }}
              disabled={{ current: currentLocked || currentReadOnly }}
              disabledHint={{ current: currentLocked ? undefined : lockHint }}
              hideCurrent={currentLocked}
              onChange={(value) => handleSliderChange(stat, value)}
            />

            {/* Warning Message */}
            {hasWarning && (
              <div className="flex items-center gap-1 mt-1 text-rose-500 text-[11px] font-medium">
                <FiAlertCircle className="w-3 h-3 shrink-0" />
                <span className="leading-tight">{t(isCurrentInvalid ? 'potentialTab.reqCurrent' : 'potentialTab.reqTarget')}</span>
              </div>
            )}
            {studentInfo && <InlineCostHint needs={calcPotentialStatNeeds(stat, currentVal, targetVal, studentInfo.PotentialMaterial)} iconData={iconData} eventData={eventData} />}
          </div>
        );
      })}
    </div>
  );
};
