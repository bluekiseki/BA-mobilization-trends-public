import { useStudentLink } from '~/hooks/useStudentLink';
import { useMemo, useState } from 'react';
import { FiChevronDown } from 'react-icons/fi';
import { useTranslation } from 'react-i18next';
import ContentGroupedStudentView from '~/components/student/ContentGroupedStudentView';
import ContentGoalMatrix from '~/components/student/ContentGoalMatrix';
import { useGlobalStore } from '~/store/planner/useGlobalStore';
import { useResourcePlanStore } from '~/store/planner/useResourcePlanStore';
import type { Student } from '~/types/data';
import type { Locale } from '~/utils/i18n/config';
import { SpreadsheetCsvTools } from '~/features/students/spreadsheet/SpreadsheetCsvTools';
import { StudentSpreadsheetView } from '~/features/students/spreadsheet/StudentSpreadsheetView';
import { buildContentItems } from '~/utils/students/contentItems';
import { usePlannerAssets } from '~/features/students/hooks/usePlannerAssets';
import { NO_SCHEDULE, StudentPlanNeeds, type GrowthSchedule } from '~/features/students/components/StudentPlanNeeds';
import type { GrowthPlan } from '~/types/growthPlan';
import { useRaidPlanLayout } from '~/components/raidPlan/RaidPlanSection';
import type { RaidOption } from '~/components/raidPlan/RaidHistoryTable';
import { RaidPlanNeeds } from '~/features/students/components/RaidPlanNeeds';
import { PlanOverview } from './PlanOverview';
import { CurrentLockToggle } from '~/components/student/CurrentLockToggle';

export type PlanView = 'table' | 'content';

// The spreadsheet and the by-content list of the growth plans, narrowed to the students the directory filters let through
export function StudentPlanViews({
  view,
  shownIds,
  order,
  schedules,
  raidOptions,
  today,
  locale,
  listSearch,
}: {
  view: PlanView;
  shownIds: ReadonlySet<number>;
  // The same students in the directory's sort order
  order?: readonly number[];
  schedules: { kr: GrowthSchedule; jp: GrowthSchedule } | null;
  raidOptions: RaidOption[];
  today: string;
  locale: Locale;
  listSearch: string;
}) {
  const studentLink = useStudentLink(locale);
  const { t, i18n } = useTranslation('students');
  const growthPlans = useGlobalStore((state) => state.growthPlans);
  const setGrowthPlans = useGlobalStore((state) => state.setGrowthPlans);
  const server = useResourcePlanStore((state) => state.server);
  const { assets, failed } = usePlannerAssets(locale);
  const schedule = schedules?.[server] ?? NO_SCHEDULE;
  const contentItems = useMemo(() => buildContentItems([...schedule.raid, ...schedule.multifloor], today, locale, i18n), [schedule, today, locale, i18n]);
  // The array is rebuilt on every render, so the map is keyed by its content to keep the spreadsheet from re-sorting needlessly
  const orderKey = order?.join(',');
  const baseOrder = useMemo(() => (orderKey === undefined ? undefined : new Map(orderKey.split(',').map((id, index) => [Number(id), index]))), [orderKey]);
  const [matrixOpen, setMatrixOpen] = useState(true);
  const contentIds = useMemo(() => new Set(contentItems.map((item) => item.id)), [contentItems]);
  const renderPartyNeeds = (plans: GrowthPlan[], title: string) => assets && <StudentPlanNeeds plans={plans} assets={assets} schedule={schedule} today={today} title={title} />;
  const planLayout = useRaidPlanLayout({ raidOptions, locale, contentIds, renderPartyNeeds });
  const matchesStudent = (student: Student | undefined) => student !== undefined && shownIds.has(student.Id);
  if (failed) return <p className="text-sm text-red-600 dark:text-red-400">{t('growthLoadFailed')}</p>;
  if (!assets) return <p className="text-sm text-neutral-500 dark:text-neutral-400">{t('growthLoading')}</p>;
  if (view === 'content')
    return (
      <div className="space-y-6">
        {planLayout.addBar}
        <PlanOverview
          raidOptions={raidOptions}
          shownIds={shownIds}
          descending={planLayout.overviewDescending}
          server={planLayout.server}
          matchesOption={planLayout.matchesOption}
          matchesPlan={planLayout.matchesPlan}
        />
        <ContentGroupedStudentView
          contentItems={contentItems}
          growthPlans={growthPlans}
          allStudents={assets.allStudents}
          matchesStudent={matchesStudent}
          detailLinks={{ studentLink, listSearch }}
          planContentIds={planLayout.planContentIds}
          renderPlans={planLayout.renderPlans}
          raidPlanOrder={{ descending: planLayout.overviewDescending, standalonePlans: planLayout.standalonePlans }}
        />
        <section className="space-y-2">
          <button type="button" onClick={() => setMatrixOpen((open) => !open)} aria-expanded={matrixOpen} className="flex items-center gap-1 text-sm font-bold">
            <FiChevronDown aria-hidden size={18} className={matrixOpen ? '' : '-rotate-90'} />
            {t('planViews.contentMatrix')}
          </button>
          {matrixOpen && (
            <ContentGoalMatrix
              contentItems={contentItems}
              growthPlans={growthPlans}
              allStudents={assets.allStudents}
              matchesStudent={matchesStudent}
              detailLinks={{ studentLink, listSearch }}
              iconData={assets.iconData}
              iconInfo={assets.iconInfo}
            />
          )}
        </section>
        <RaidPlanNeeds contentItems={contentItems} assets={assets} schedule={schedule} today={today} />
      </div>
    );
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <SpreadsheetCsvTools growthPlans={growthPlans} allStudents={assets.allStudents as Record<string, { Name: string }>} setGrowthPlans={setGrowthPlans} />
        <CurrentLockToggle withLabel />
      </div>
      <StudentSpreadsheetView allStudents={assets.allStudents} searchTerm="" showOnlySelected={false} matchesStudent={matchesStudent} baseOrder={baseOrder} />
    </div>
  );
}
