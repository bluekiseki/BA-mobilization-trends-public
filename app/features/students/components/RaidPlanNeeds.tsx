import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useGlobalStore } from '~/store/planner/useGlobalStore';
import { useRaidPlanStore } from '~/store/planner/useRaidPlanStore';
import { useResourcePlanStore } from '~/store/planner/useResourcePlanStore';
import type { ContentItem } from '~/types/plannerData';
import type { GrowthPlan } from '~/types/growthPlan';
import { getCombatStylePlanGroupId } from '~/utils/combatStyle';
import { findRaidPlanPeriod, gmt9Today, raiseGrowthPlansToRaidGoals, resolveRaidPlanGoals } from '~/utils/raidPlanGoals';
import type { PlannerAssets } from '~/features/students/hooks/usePlannerAssets';
import { StudentPlanNeeds, type GrowthSchedule } from './StudentPlanNeeds';

// The materials the party plans still need in total: each student is raised only as far as the plans ask
export function RaidPlanNeeds({ contentItems, assets, schedule, today }: { contentItems: ContentItem[]; assets: PlannerAssets; schedule: GrowthSchedule; today: string }) {
  const { t } = useTranslation('mypage');
  const growthPlans = useGlobalStore((state) => state.growthPlans);
  const plans = useRaidPlanStore((state) => state.plans);
  const server = useResourcePlanStore((state) => state.server);

  const needPlans = useMemo((): GrowthPlan[] => {
    const items = contentItems.map((item) => ({ id: item.id, startTime: item.date, endTime: item.endDate ?? item.date }));
    const goals = resolveRaidPlanGoals(plans, server, gmt9Today(), (plan) => findRaidPlanPeriod(plan, items));
    // Raised from the current state, so only the party goals count; a party student with no plan gets one, as the inventory counts them
    const atCurrent = growthPlans.map((growthPlan) => ({
      ...growthPlan,
      studentId: growthPlan.studentId == null ? null : getCombatStylePlanGroupId(growthPlan.studentId),
      target: { ...growthPlan.current },
    }));
    const raised = raiseGrowthPlansToRaidGoals(atCurrent, goals, assets.allStudents);
    const goalPlanIds = new Set(Object.keys(goals).map((id) => getCombatStylePlanGroupId(Number(id))));
    return raised.filter((growthPlan) => growthPlan.studentId != null && goalPlanIds.has(growthPlan.studentId));
  }, [contentItems, plans, server, growthPlans, assets.allStudents]);

  if (needPlans.length === 0) return null;
  return <StudentPlanNeeds plans={needPlans} assets={assets} schedule={schedule} today={today} title={`${t('raids.plan.totalNeeds')} (${needPlans.length})`} />;
}
