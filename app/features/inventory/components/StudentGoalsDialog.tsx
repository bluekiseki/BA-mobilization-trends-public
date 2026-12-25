import type { ComponentProps } from 'react';
import { useTranslation } from 'react-i18next';
import { useGachaResultStore } from '~/store/planner/useGachaResultStore';
import { useGlobalStore } from '~/store/planner/useGlobalStore';
import { useResourcePlanStore } from '~/store/planner/useResourcePlanStore';
import { Dialog } from '~/components/ui/Dialog';
import { GoalStatusSummary } from './GoalStatusSummary';
import { StudentGoalsTab } from './StudentGoalsTab';
import type { ResourceProjection } from './useResourceProjection';

type GoalsTabProps = ComponentProps<typeof StudentGoalsTab>;

interface StudentGoalsDialogProps extends Pick<GoalsTabProps, 'selectedItemKey' | 'studentsRecord' | 'planGoals' | 'contentItems' | 'onClearStudent'> {
  projection: ResourceProjection;
  onSelectItem: (key: string) => void;
  onClose: () => void;
}

/** Every student's Eleph and Eligma goals, with whether the expected income covers them. */
export default function StudentGoalsDialog({ projection, onSelectItem, onClose, ...tabProps }: StudentGoalsDialogProps) {
  const { t } = useTranslation('resources');
  const growthPlans = useGlobalStore((s) => s.growthPlans);
  const gachaResult = useGachaResultStore((s) => s.result);
  const { targetGoals, addTargetGoal, updateTargetGoal, removeTargetGoal } = useResourcePlanStore();
  return (
    <Dialog title={t('tabs.students')} className="h-[95dvh] sm:h-[85dvh] sm:max-w-5xl" onClose={onClose}>
      <div className="flex-1 overflow-y-auto px-3 py-4 sm:px-4">
        <div className="mb-4 border-b border-neutral-200 pb-4 dark:border-neutral-700">
          <GoalStatusSummary statuses={projection.studentGoalStatuses} tacticalCoinStatus={projection.tacticalCoinStatus} studentsRecord={tabProps.studentsRecord} onSelectResource={onSelectItem} />
        </div>
        <StudentGoalsTab
          {...tabProps}
          activePlans={projection.activePlans}
          allGrowthPlans={growthPlans}
          targetGoals={targetGoals}
          gachaStudentStats={gachaResult?.studentStats}
          onSelectItem={onSelectItem}
          onAddGoal={addTargetGoal}
          onUpdateGoal={updateTargetGoal}
          onRemoveGoal={removeTargetGoal}
        />
      </div>
    </Dialog>
  );
}
