import { useMemo } from 'react';
import { useRaidPlanStore } from '~/store/planner/useRaidPlanStore';
import { useResourcePlanStore } from '~/store/planner/useResourcePlanStore';
import { gmt9Today, mergeRaidPlanGoals, resolveRaidPlanGoals, type PlanTargetGoal, type RaidPeriodOf } from '~/utils/raidPlanGoals';

/**
 * The user's target goals plus the goals of the party plans for the resource plan server, built on read.
 * `periodOf` finds a plan's raid in the loaded schedule; until it is available only the stored goals are returned.
 */
export function useTargetGoalsWithRaidPlans(periodOf: RaidPeriodOf | null): Record<number, PlanTargetGoal[]> {
  const targetGoals = useResourcePlanStore((s) => s.targetGoals);
  const server = useResourcePlanStore((s) => s.server);
  const plans = useRaidPlanStore((s) => s.plans);
  return useMemo(() => {
    const fromPlans = periodOf && plans.length > 0 ? resolveRaidPlanGoals(plans, server, gmt9Today(), periodOf) : {};
    return mergeRaidPlanGoals(targetGoals, fromPlans);
  }, [targetGoals, server, plans, periodOf]);
}
