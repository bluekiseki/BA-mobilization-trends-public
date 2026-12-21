// app/components/planner/StudentGrowth/EquipmentTab.tsx

import { useCurrentLockHint } from './CurrentLockToggle';
import { EditableLevelDisplay } from './EditableLevelDisplay';
import { useTranslation } from 'react-i18next';
import { FiAlertCircle } from 'react-icons/fi';
import { useGlobalStore, type GrowthPlan } from '~/store/planner/useGlobalStore';
import type { Student, IconData, EventData } from '~/types/plannerData';
import { equipmentBlueprintId } from '~/data/growthData';
import { calcEquipmentSlotNeeds } from '~/utils/calculatedGrowthNeeds';
import { MAX_TIER } from '../../utils/student/const';
import { InlineCostHint } from './InlineCostHint';
import { GrowthRangeSlider, moveGrowthRange, type GrowthRangeValue } from './GrowthRangeSlider';

// --- Constants & Helpers ---
const UNLOCK_LEVELS = [1, 10, 20];

const getEquipmentId = (equipType: string, tier: number): string | undefined => {
  if (tier <= 0 || !equipmentBlueprintId[equipType as keyof typeof equipmentBlueprintId]) return undefined;

  const ids = equipmentBlueprintId[equipType as keyof typeof equipmentBlueprintId];
  if (tier === 1) return ids[0].toString();

  const blueprintId = ids[tier - 1];
  return blueprintId ? (blueprintId % 100000).toString() : undefined;
};

// --- Sub-components ---

// --- Component ---
interface EquipmentTabProps {
  plan: GrowthPlan;
  studentInfo: Student | null;
  iconData?: IconData;
  eventData?: EventData;
  /** Unrecruited plan: `current` is fixed to the recruit baseline. */
  currentLocked?: boolean;
  /** The current state is locked against edits: its values stay visible but read-only. */
  currentReadOnly?: boolean;
}

export const EquipmentTab = ({ plan, studentInfo, iconData, eventData, currentLocked = false, currentReadOnly = false }: EquipmentTabProps) => {
  // Shown on a slider handle that only the current-state lock holds in place
  const lockHint = useCurrentLockHint(currentReadOnly);
  const { t } = useTranslation(['planner', 'game']);
  const { t: tUi } = useTranslation('ui');
  const updateGrowthRange = useGlobalStore((state) => state.updateGrowthRange);

  if (!studentInfo) return null;

  const currentLevel = plan.current.level ?? 1;
  const targetLevel = plan.target.level ?? 1;

  const handleSliderChange = (index: 0 | 1 | 2, value: GrowthRangeValue) => {
    updateGrowthRange(plan.uuid, { kind: 'equipment', index }, value.current, value.target);
  };

  const renderTierInfo = (tier: number, equipType: string, isInvalid: boolean, onChange: (val: number) => void, isTarget = false, disabled = false, readOnly = false) => {
    const equipId = getEquipmentId(equipType, tier);
    const iconBase64 = equipId && iconData?.Equipment?.[equipId];
    const colorClass = isInvalid
      ? 'text-red-600 dark:text-red-400'
      : isTarget
        ? 'text-blue-600 dark:text-blue-400'
        : tier > 0
          ? 'text-neutral-800 dark:text-neutral-200'
          : 'text-neutral-400 dark:text-neutral-500';

    return (
      <div className="flex items-center gap-1">
        {iconBase64 ? (
          <img src={`data:image/webp;base64,${iconBase64}`} className="w-8 h-8 object-cover" alt={`T${tier}`} loading="lazy" style={{ opacity: isInvalid || tier === 0 ? 0.6 : 1 }} />
        ) : (
          <div className="w-6 h-6 bg-neutral-200/50 dark:bg-neutral-800/50 rounded-md" />
        )}
        <EditableLevelDisplay value={tier} max={MAX_TIER} min={0} onChange={onChange} disabled={disabled} readOnly={readOnly} prefix="T" textClassName={`font-mono text-sm ${colorClass}`} />
      </div>
    );
  };

  return (
    // 3-column layout on desktop (lg:grid-cols-3), with spacing (gap-x-8 gap-y-5)
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-5 font-sans text-neutral-700 dark:text-neutral-200 py-1 w-full">
      {plan.current.equipment.map((currentTier, index) => {
        const targetTier = plan.target.equipment[index];
        const equipType = studentInfo.Equipment[index];
        const unlockLevel = UNLOCK_LEVELS[index] || 1;

        // Validation
        const isCurrentInvalid = currentTier > 0 && currentLevel < unlockLevel;
        const isTargetInvalid = targetTier > 0 && targetLevel < unlockLevel;
        const hasWarning = isCurrentInvalid || isTargetInvalid;

        return (
          <div key={index} className="flex flex-col gap-2">
            {/* Header: Label & Value Display */}
            <div className="flex items-center justify-between">
              <span className="font-semibold text-sm text-neutral-600 dark:text-neutral-300 tracking-wide">{t(`game:equipments.${equipType.toLowerCase()}`, equipType)}</span>

              <div className="flex items-center gap-1">
                {renderTierInfo(
                  currentTier,
                  equipType,
                  isCurrentInvalid,
                  (val) => handleSliderChange(index as 0 | 1 | 2, moveGrowthRange({ current: currentTier, target: targetTier }, 'current', val)),
                  false,
                  currentLocked,
                  currentReadOnly,
                )}

                <span className={`text-[10px] px-1 ${hasWarning ? 'text-rose-300' : 'text-neutral-400 dark:text-neutral-500'}`}>➜</span>

                {renderTierInfo(
                  targetTier,
                  equipType,
                  isTargetInvalid,
                  (val) => handleSliderChange(index as 0 | 1 | 2, moveGrowthRange({ current: currentTier, target: targetTier }, 'target', val, currentReadOnly)),
                  true,
                )}
              </div>
            </div>

            {/* Slider */}
            <GrowthRangeSlider
              label={t(`game:equipments.${equipType.toLowerCase()}`, equipType)}
              currentLabel={tUi('current')}
              targetLabel={tUi('target')}
              min={0}
              max={MAX_TIER}
              value={{ current: currentTier, target: targetTier }}
              marks={Array.from({ length: MAX_TIER + 1 }, (_, tier) => ({ value: tier }))}
              invalid={{ current: isCurrentInvalid, target: isTargetInvalid }}
              disabled={{ current: currentLocked || currentReadOnly }}
              disabledHint={{ current: currentLocked ? undefined : lockHint }}
              hideCurrent={currentLocked}
              onChange={(value) => handleSliderChange(index as 0 | 1 | 2, value)}
            />

            {/* Warning Message */}
            {hasWarning && (
              <div className="flex items-center gap-1 mt-1 text-rose-500 text-[11px] font-medium">
                <FiAlertCircle className="w-3 h-3 shrink-0" />
                <span className="leading-tight">{t(isCurrentInvalid ? 'equipmentTab.reqCurrent' : 'equipmentTab.reqTarget', { level: unlockLevel })}</span>
              </div>
            )}
            <InlineCostHint needs={calcEquipmentSlotNeeds(currentTier, targetTier, equipType)} iconData={iconData} eventData={eventData} />
          </div>
        );
      })}
    </div>
  );
};
