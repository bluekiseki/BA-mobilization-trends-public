import { useMemo } from 'react';
import { useTargetGoalsWithRaidPlans } from '~/hooks/useRaidPlanTargetGoals';
import { findRaidPlanPeriod, type PlanTargetGoal, type RaidPeriodOf } from '~/utils/raidPlanGoals';
import type { ContentRef } from '~/types/resourcePlan';
import type { ContentItem } from '~/types/plannerData';
import type { GrowthPlan } from '~/types/growthPlan';
import type { Student } from '~/types/data';
import { getCombatStylePlanGroupId } from '~/utils/combatStyle';

export interface GroupEntry {
  studentId: number;
  goalTargetStar: number;
  goalTargetUw: number;
  goalTargetLevel: number | undefined;
  goalTargetEquipment: [number, number, number] | undefined;
  goalTargetGear: number | undefined;
  goalTargetSkills: PlanTargetGoal['targetSkills'];
  goalTargetAffection: number | undefined;
  goalTargetPotential: PlanTargetGoal['targetPotential'];
  goalTargetEngrave: number | undefined;
  currentStar: number;
  currentUw: number;
}

export interface ContentGoalGroup {
  key: string;
  date: string;
  label: string;
  timing?: 'start' | 'end';
  contentId?: string;
  entries: GroupEntry[];
}

interface Options {
  contentItems: ContentItem[];
  growthPlans: GrowthPlan[];
  allStudents: Record<string | number, Student>;
  matchesStudent: (student: Student | undefined) => boolean;
  // Raids that have a party plan keep a group even when no student has a goal for them
  planContentIds?: readonly string[];
}

/** The target goals (the user's own plus the party plans') grouped by the content they are due for, in schedule order. */
export function useContentGoalGroups({ contentItems, growthPlans, allStudents, matchesStudent, planContentIds = [] }: Options) {
  // Party plan goals are built on read from the same schedule items the groups are resolved with
  const periodOf = useMemo<RaidPeriodOf>(() => {
    const items = contentItems.map((item) => ({ id: item.id, startTime: item.date, endTime: item.endDate ?? item.date }));
    return (plan) => findRaidPlanPeriod(plan, items);
  }, [contentItems]);
  const targetGoals = useTargetGoalsWithRaidPlans(periodOf);
  const contentMap = useMemo((): Record<string, ContentItem> => {
    const map: Record<string, ContentItem> = {};
    for (const ci of contentItems) map[ci.id] = ci;
    return map;
  }, [contentItems]);

  const planByStudentId = useMemo((): Record<number, GrowthPlan> => {
    const map: Record<number, GrowthPlan> = {};
    for (const p of growthPlans) {
      if (p.studentId != null) map[getCombatStylePlanGroupId(p.studentId)] = p;
    }
    return map;
  }, [growthPlans]);

  const groups = useMemo((): ContentGoalGroup[] => {
    const groupMap: Record<string, ContentGoalGroup> = {};

    const addEntry = (studentId: number, goal: PlanTargetGoal, contentRef: ContentRef | undefined, date: string | undefined) => {
      const { targetStar, targetUw, targetLevel, targetEquipment, targetGear, targetSkills, targetAffection, targetPotential, targetEngrave } = goal;
      const plan = planByStudentId[getCombatStylePlanGroupId(studentId)];
      const currentStar = plan?.current.star ?? 1;
      const currentUw = plan?.current.uw ?? 0;
      let key: string;
      let groupDate: string;
      let label: string;

      if (contentRef) {
        const ci = contentMap[contentRef.id];
        if (!ci) return;
        const timing = contentRef.timing ?? 'start';
        const resolvedDate = timing === 'end' ? (ci.endDate ?? ci.date) : ci.date;
        key = `${contentRef.id}_${timing}`;
        groupDate = resolvedDate;
        label = `${ci.prefix}${ci.season} ${ci.bossTitle}`;
      } else if (date) {
        key = `date_${date}`;
        groupDate = date;
        label = date;
      } else {
        return;
      }

      if (!groupMap[key]) {
        const timing = contentRef ? (contentRef.timing ?? 'start') : undefined;
        groupMap[key] = { key, date: groupDate, label, timing, contentId: contentRef?.id, entries: [] };
      }
      // One row per student per group: several goals on the same content keep the highest target
      const existing = groupMap[key].entries.find((entry) => entry.studentId === studentId);
      if (existing) {
        existing.goalTargetStar = Math.max(existing.goalTargetStar, targetStar);
        existing.goalTargetUw = Math.max(existing.goalTargetUw, targetUw);
        if (targetLevel !== undefined) existing.goalTargetLevel = Math.max(existing.goalTargetLevel ?? 0, targetLevel);
        if (targetEquipment) {
          const base = existing.goalTargetEquipment ?? [0, 0, 0];
          existing.goalTargetEquipment = [Math.max(base[0], targetEquipment[0]), Math.max(base[1], targetEquipment[1]), Math.max(base[2], targetEquipment[2])];
        }
        if (targetGear !== undefined) existing.goalTargetGear = Math.max(existing.goalTargetGear ?? 0, targetGear);
        if (targetSkills) {
          const base = existing.goalTargetSkills ?? { ex: 0, normal: 0, passive: 0, sub: 0 };
          existing.goalTargetSkills = {
            ex: Math.max(base.ex, targetSkills.ex),
            normal: Math.max(base.normal, targetSkills.normal),
            passive: Math.max(base.passive, targetSkills.passive),
            sub: Math.max(base.sub, targetSkills.sub),
          };
        }
        if (targetAffection !== undefined) existing.goalTargetAffection = Math.max(existing.goalTargetAffection ?? 0, targetAffection);
        if (targetEngrave !== undefined) existing.goalTargetEngrave = Math.max(existing.goalTargetEngrave ?? 0, targetEngrave);
        if (targetPotential) {
          const base = existing.goalTargetPotential ?? { hp: 0, atk: 0, heal: 0 };
          existing.goalTargetPotential = { hp: Math.max(base.hp, targetPotential.hp), atk: Math.max(base.atk, targetPotential.atk), heal: Math.max(base.heal, targetPotential.heal) };
        }
        return;
      }
      groupMap[key].entries.push({
        studentId,
        goalTargetStar: targetStar,
        goalTargetUw: targetUw,
        goalTargetLevel: targetLevel,
        goalTargetEquipment: targetEquipment,
        goalTargetGear: targetGear,
        goalTargetSkills: targetSkills,
        goalTargetAffection: targetAffection,
        goalTargetPotential: targetPotential,
        goalTargetEngrave: targetEngrave,
        currentStar,
        currentUw,
      });
    };

    for (const [idStr, goals] of Object.entries(targetGoals)) {
      const studentId = Number(idStr);
      for (const goal of goals) {
        addEntry(studentId, goal, goal.contentRef, goal.date);
      }
    }

    // A raid with a plan always has a group, even when no student needs a goal for it
    for (const contentId of planContentIds) {
      const ci = contentMap[contentId];
      if (!ci || Object.values(groupMap).some((group) => group.contentId === contentId)) continue;
      groupMap[`plan_${contentId}`] = { key: `plan_${contentId}`, date: ci.date, label: `${ci.prefix}${ci.season} ${ci.bossTitle}`, contentId, entries: [] };
    }

    return Object.values(groupMap)
      .map((group) => ({ ...group, entries: group.entries.filter((entry) => matchesStudent(allStudents[entry.studentId])) }))
      .filter((group) => group.entries.length > 0 || (group.contentId !== undefined && planContentIds.includes(group.contentId)))
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [targetGoals, contentMap, planByStudentId, allStudents, matchesStudent, planContentIds]);

  return { groups, planByStudentId, contentMap };
}
