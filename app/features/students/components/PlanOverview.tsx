import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { RaidOption } from '~/features/my/raids/RaidHistoryTable';
import { RaidOverviewGrid, type RaidOverviewCell } from '~/features/raid-stats/common/RaidOverviewGrid';
import { raidPlanAnchorId } from '~/features/raid-stats/live/RaidPlanSection';
import { useRaidPlanStore } from '~/store/planner/useRaidPlanStore';
import type { RaidPlan } from '~/types/raidPlan';
import { getCombatStylePlanGroupId } from '~/utils/combatStyle';
import { gmt9Today } from '~/utils/raidPlanGoals';

interface PlanOverviewProps {
  raidOptions: RaidOption[];
  shownIds: ReadonlySet<number>;
  descending: boolean;
  /** Server picked in the plan bar. */
  server: RaidPlan['server'];
  /** The type and armor filters of the plan bar. */
  matchesOption: (option: RaidOption) => boolean;
  matchesPlan: (plan: RaidPlan) => boolean;
}

/** Shows which raids have a party plan. Only included parties with one of the shown students count, so the student filters narrow it. */
export function PlanOverview({ raidOptions, shownIds, descending, server, matchesOption, matchesPlan }: PlanOverviewProps) {
  const { t } = useTranslation('students');
  const plans = useRaidPlanStore((state) => state.plans);

  const cells = useMemo(() => {
    const today = gmt9Today();
    const planned = new Map<string, { plan: RaidPlan; parties: number }[]>();
    for (const plan of plans) {
      if (plan.server !== server || plan.included === false || !matchesPlan(plan)) continue;
      const parties = plan.parties.filter(
        (party) => party.included && party.teams.some((team) => [...team.m, ...team.s].some((student) => student && !student.isAssist && shownIds.has(getCombatStylePlanGroupId(student.id)))),
      ).length;
      if (parties > 0) planned.set(plan.raidId, [...(planned.get(plan.raidId) ?? []), { plan, parties }]);
    }
    return raidOptions.flatMap((raid): RaidOverviewCell[] => {
      if (raid.server !== server || !matchesOption(raid)) return [];
      const own = planned.get(raid.id);
      // Ended raids are listed only when they have a plan
      if (!own && raid.endDate < today) return [];
      const base = {
        key: raid.id,
        id: raid.id,
        type: raid.type,
        boss: raid.boss,
        date: raid.startDate,
      };
      if (!own) return [{ ...base, tone: 'empty', status: t('planViews.unplanned') }];
      return [
        {
          ...base,
          tone: 'filled',
          value: t('planViews.partyCount', { count: own.reduce((sum, { parties }) => sum + parties, 0) }),
          onSelect: () => document.getElementById(raidPlanAnchorId(own[0].plan.id))?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
        },
      ];
    });
  }, [plans, server, raidOptions, shownIds, matchesOption, matchesPlan, t]);

  if (cells.length === 0) return null;
  return (
    <details>
      <summary className="min-h-11 w-fit cursor-pointer rounded-sm py-2.5 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-ba-btn-blue-dark">{t('planViews.planOverview')}</summary>
      <RaidOverviewGrid cells={cells} emptyLabel={t('planViews.unplanned')} descending={descending} />
    </details>
  );
}
