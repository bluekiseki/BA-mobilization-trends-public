import { Link } from 'react-router';
import { useScheduleDay } from '~/hooks/useDisplayTime';
import { useState, type ReactNode } from 'react';
import { FiChevronDown } from 'react-icons/fi';
import { useTranslation } from 'react-i18next';
import type { ContentItem } from '~/types/plannerData';
import type { GrowthPlan } from '~/types/growthPlan';
import type { Student } from '~/types/data';
import { StudentIcon } from '~/components/student/studentIcon';
import type { Character } from '~/types/raidReport';
import { useAppPreferencesStore } from '~/store/useAppPreferencesStore';
import { getCombatStylePlanGroupId } from '~/utils/combatStyle';
import { useContentGoalGroups, type ContentGoalGroup } from './useContentGoalGroups';

interface StandaloneRaidPlan {
  id: string;
  date: string | undefined;
  content: ReactNode;
}

interface Props {
  contentItems: ContentItem[];
  growthPlans: GrowthPlan[];
  allStudents: Record<string | number, Student>;
  detailLinks?: { studentLink: (id: number) => string; listSearch: string };
  matchesStudent?: (student: Student | undefined) => boolean;
  // Party plans shown inside the group of their raid: the content ids that have plans and their rendering
  planContentIds?: readonly string[];
  renderPlans?: (contentId: string, collapse: PlanCollapse) => ReactNode;
  raidPlanOrder?: { descending: boolean; standalonePlans: readonly StandaloneRaidPlan[] };
}

export interface PlanCollapse {
  collapsed: boolean;
  toggle: () => void;
}

/** DOM id of a content's block (its plans or its student list), so other views can scroll to it. */
export const contentAnchorId = (contentId: string): string => `content-${contentId}`;

export default function ContentGroupedStudentView({ contentItems, growthPlans, allStudents, detailLinks, matchesStudent = () => true, planContentIds = [], renderPlans, raidPlanOrder }: Props) {
  const day = useScheduleDay();
  const { t } = useTranslation('resources');
  const { groups, contentMap } = useContentGoalGroups({ contentItems, growthPlans, allStudents, matchesStudent, planContentIds });
  const rows: ({ group: ContentGoalGroup; date: string } | { plan: StandaloneRaidPlan; date: string | undefined })[] = groups.map((group) => ({
    group,
    date: group.contentId && planContentIds.includes(group.contentId) ? (contentMap[group.contentId]?.date ?? group.date) : group.date,
  }));
  if (raidPlanOrder) {
    rows.push(...raidPlanOrder.standalonePlans.map((plan) => ({ plan, date: plan.date })));
    const { descending } = raidPlanOrder;
    // Keep plans with an unknown start date last in either direction.
    const unknownDate = descending ? '0000' : '9999';
    rows.sort((a, b) => (a.date ?? unknownDate).localeCompare(b.date ?? unknownDate) * (descending ? -1 : 1));
  }
  // Raids the user folded; kept per raid so its plans and its student list fold together
  const [folded, setFolded] = useState<ReadonlySet<string>>(new Set());
  const toggleFold = (id: string) =>
    setFolded((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const dimUnrecruited = useAppPreferencesStore((s) => s.dimUnrecruitedStudents);
  const setDimUnrecruited = useAppPreferencesStore((s) => s.setDimUnrecruitedStudents);

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3 border-b border-neutral-100 pb-3 dark:border-neutral-800">
        <div className="text-xs text-neutral-500 dark:text-neutral-400">{t('trackedItems.displayByGrowthPlan')}</div>
        <label className="flex items-center gap-2 text-xs font-medium text-neutral-600 dark:text-neutral-300">
          <input
            type="checkbox"
            checked={dimUnrecruited}
            onChange={(event) => setDimUnrecruited(event.currentTarget.checked)}
            className="h-4 w-4 rounded border-neutral-300 text-blue-600 focus:ring-blue-500 dark:border-neutral-600 dark:bg-neutral-800"
          />
          {t('trackedItems.greyOutUnplannedStudents')}
        </label>
      </div>

      {rows.length === 0 ? (
        <div className="py-16 text-center text-sm text-neutral-400 dark:text-neutral-500">{t('trackedItems.noGoalsSet')}</div>
      ) : (
        <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
          {rows.map((row) => {
            if ('plan' in row) {
              return (
                <div key={row.plan.id} className="py-3">
                  {row.plan.content}
                </div>
              );
            }
            const { group } = row;
            const foldId = group.contentId ?? group.key;
            const collapsed = folded.has(foldId);
            const collapse: PlanCollapse = { collapsed, toggle: () => toggleFold(foldId) };
            // A raid with plans shows only its plans: the parties already list the students, so a second list would repeat them
            if (group.contentId !== undefined && planContentIds.includes(group.contentId)) {
              const host = groups.find((g) => g.contentId === group.contentId) === group;
              const plans = host ? renderPlans?.(group.contentId, collapse) : null;
              // Keyed by the raid: the group's own key changes with its first goal, which would remount an open party editor
              return plans ? (
                <div key={foldId} id={contentAnchorId(foldId)} className="scroll-mt-20 py-3">
                  {plans}
                </div>
              ) : null;
            }
            return (
              <div key={group.key} id={contentAnchorId(foldId)} className="scroll-mt-20 py-3">
                <div className="mb-2 flex items-center gap-2">
                  <button type="button" onClick={collapse.toggle} aria-expanded={!collapsed} className="flex items-center gap-1 text-sm font-semibold text-neutral-800 dark:text-neutral-100">
                    <FiChevronDown aria-hidden size={14} className={collapsed ? '-rotate-90' : ''} />
                    {group.label}
                  </button>
                  {group.timing != null && (
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${group.timing === 'end' ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-400' : 'bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-400'}`}
                    >
                      {group.timing === 'end' ? t('elephCard.timingEnd') : t('elephCard.timingStart')}
                    </span>
                  )}
                  {group.label !== group.date && <span className="text-xs text-neutral-400 dark:text-neutral-500">{day(`${group.date} 11:00:00`)}</span>}
                  <span className="ml-auto text-xs text-neutral-400 dark:text-neutral-500">
                    {group.entries.length} {t('trackedItems.studentCount', { count: group.entries.length })}
                  </span>
                </div>
                <div className={collapsed ? 'hidden' : 'flex flex-wrap gap-3'}>
                  {group.entries.map((entry) => {
                    const student = allStudents[entry.studentId];
                    const character: Character = {
                      id: entry.studentId,
                      level: entry.goalTargetLevel ?? 0,
                      star: entry.goalTargetStar,
                      hasWeapon: entry.goalTargetUw > 0,
                      weaponStar: entry.goalTargetUw,
                      isAssist: false,
                    };
                    const studentId = getCombatStylePlanGroupId(entry.studentId);
                    const key = `${group.key}_${entry.studentId}`;
                    const className = 'flex flex-col items-center gap-1 w-14';
                    const icon = (
                      <>
                        <StudentIcon character={character} student={student} />
                        {student && (
                          <span className="text-[10px] text-neutral-500 dark:text-neutral-400 text-center leading-tight truncate w-full" title={student.Name}>
                            {student.Name}
                          </span>
                        )}
                      </>
                    );
                    return detailLinks ? (
                      <Link
                        key={key}
                        to={detailLinks.studentLink(studentId)}
                        prefetch="intent"
                        state={{ listSearch: detailLinks.listSearch }}
                        className={`${className} focus-visible:outline-2 focus-visible:outline-ba-btn-blue`}
                      >
                        {icon}
                      </Link>
                    ) : (
                      <div key={key} className={className}>
                        {icon}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
