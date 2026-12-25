// components/planner/resources/StudentGoalsTab.tsx
import { SheetIcon } from '~/components/common/SheetIcon';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RAID_GOAL_PREFIX } from '~/utils/raidPlanGoals';
import { StarRating } from '~/components/student/StarRating';
import StudentElephCard from '~/features/inventory/components/StudentElephCard';
import ContentGroupedStudentView from '~/components/student/ContentGroupedStudentView';
import { SegmentedToggle } from '~/components/ui/SegmentedToggle';
import type { GrowthPlan } from '~/store/planner/useGlobalStore';
import type { StudentTargetGoal } from '~/types/resourcePlan';
import type { PlanTargetGoal } from '~/utils/raidPlanGoals';
import type { Student } from '~/types/data';
import type { ContentItem } from '~/types/plannerData';
import type { GlobalAggregatedResult } from '~/utils/gachaEngine';
import { ToggleButton } from '~/components/ui/ToggleButton';

type GachaResult = GlobalAggregatedResult | null;
type StudentStats = NonNullable<GachaResult>['studentStats'];

type ViewMode = 'student' | 'schedule';

interface ActivePlan extends GrowthPlan {
  studentId: number;
}

interface StudentGoalsTabProps {
  selectedItemKey: string | null;
  activePlans: ActivePlan[];
  allGrowthPlans: GrowthPlan[];
  studentsRecord: Record<number, Student>;
  targetGoals: Record<number, StudentTargetGoal[]>;
  /** The goals of the party plans, keyed by student */
  planGoals: Record<number, PlanTargetGoal[]>;
  contentItems: ContentItem[];
  gachaStudentStats: StudentStats | undefined;
  onSelectItem: (key: string) => void;
  onAddGoal: (studentId: number, goal: Omit<StudentTargetGoal, 'id'>) => void;
  onUpdateGoal: (studentId: number, id: string, patch: Partial<StudentTargetGoal>) => void;
  onRemoveGoal: (studentId: number, id: string) => void;
  onClearStudent: () => void;
}

function parseStudentId(key: string | null): number | null {
  if (!key?.startsWith('Item_')) return null;
  const n = Number(key.slice(5));
  return n >= 10000 ? n : null;
}

export function StudentGoalsTab({
  selectedItemKey,
  activePlans,
  allGrowthPlans,
  studentsRecord,
  targetGoals,
  planGoals,
  contentItems,
  gachaStudentStats,
  onSelectItem,
  onAddGoal,
  onUpdateGoal,
  onRemoveGoal,
  onClearStudent,
}: StudentGoalsTabProps) {
  const { t } = useTranslation('resources');
  const [viewMode, setViewMode] = useState<ViewMode>('student');

  const selectedStudentId = parseStudentId(selectedItemKey);
  const isElephSelected = selectedStudentId !== null;
  const selectedStudentMeta = selectedStudentId !== null ? studentsRecord[selectedStudentId] : null;
  const selectedPlan = selectedStudentId !== null ? allGrowthPlans.find((p) => p.studentId === selectedStudentId) : undefined;

  return (
    <div className="space-y-4">
      {/* View mode toggle */}
      <SegmentedToggle
        options={[
          { value: 'student', label: t('studentGoals.byStudent') },
          { value: 'schedule', label: t('studentGoals.bySchedule') },
        ]}
        value={viewMode}
        onChange={setViewMode}
      />

      {viewMode === 'schedule' ? (
        <ContentGroupedStudentView contentItems={contentItems} growthPlans={allGrowthPlans} allStudents={studentsRecord} />
      ) : (
        <>
          {/* Student plan quick-select pills */}
          {activePlans.length > 0 && (
            <div className="space-y-2">
              <span className="text-xs font-bold uppercase tracking-widest text-neutral-400 dark:text-neutral-500">{t('studentGoals.activePlans')}</span>
              <div className="flex flex-wrap gap-1.5">
                {activePlans.map((p) => {
                  const id = p.studentId;
                  const meta = studentsRecord[id];
                  const isSelected = selectedItemKey === `Item_${id}`;
                  return (
                    <ToggleButton key={id} onClick={() => onSelectItem(`Item_${id}`)} title={meta?.Name ?? `#${id}`} active={isSelected}>
                      <SheetIcon sheet="student" id={id} alt="" className="w-4 h-4 rounded-full shrink-0" />
                      <span className="max-w-[80px] truncate" title={meta?.Name ?? `#${id}`}>
                        {meta?.Name ?? `#${id}`}
                      </span>
                      <span className="flex items-center gap-1 opacity-60 shrink-0">
                        <StarRating n={p.current.uw > 0 ? p.current.uw + 6 : p.current.star} />
                        <span className="text-[10px] font-mono">→</span>
                        <StarRating n={p.target.uw > 0 ? p.target.uw + 6 : p.target.star} />
                      </span>
                    </ToggleButton>
                  );
                })}
              </div>
            </div>
          )}

          {/* Prompt when no eleph item is selected */}
          {!isElephSelected && (
            <div className="rounded-lg border border-dashed border-neutral-200 dark:border-neutral-700 p-6 text-center space-y-1">
              <p className="text-sm text-neutral-500 dark:text-neutral-400">{t('studentGoals.noStudentSelected')}</p>
              <p className="text-xs text-neutral-400 dark:text-neutral-500">{t('studentGoals.selectStudentHint')}</p>
            </div>
          )}

          {/* Student eleph card */}
          {isElephSelected && selectedStudentId !== null && (
            <StudentElephCard
              key={selectedStudentId}
              studentId={selectedStudentId}
              studentName={selectedStudentMeta?.Name ?? `#${selectedStudentId}`}
              plan={selectedPlan}
              simStat={gachaStudentStats?.[selectedStudentId]}
              minStar={selectedStudentMeta?.StarGrade ?? 1}
              goals={targetGoals[selectedStudentId] ?? []}
              planGoals={(planGoals[selectedStudentId] ?? []).filter((goal) => goal.id.startsWith(RAID_GOAL_PREFIX))}
              onAddGoal={(goal) => onAddGoal(selectedStudentId, goal)}
              onUpdateGoal={(id, patch) => onUpdateGoal(selectedStudentId, id, patch)}
              onRemoveGoal={(id) => onRemoveGoal(selectedStudentId, id)}
              contentItems={contentItems}
              onRemove={onClearStudent}
            />
          )}
        </>
      )}
    </div>
  );
}
