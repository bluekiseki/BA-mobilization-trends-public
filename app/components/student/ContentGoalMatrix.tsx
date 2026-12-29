import { Link } from 'react-router';
import { useScheduleDay } from '~/hooks/useDisplayTime';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FaHeart } from 'react-icons/fa';
import { FiRepeat } from 'react-icons/fi';
import { StarRating } from '~/components/student/StarRating';
import { StudentIcon } from '~/components/student/studentIcon';
import { ItemIcon } from '~/components/item/Icon';
import { groupMaterialNeeds } from '~/utils/groupMaterialNeeds';
import { calculatedGrowthNeeds } from '~/utils/calculatedGrowthNeeds';
import type { GrowthPlan } from '~/types/growthPlan';
import type { ContentItem, EventData, IconData, StudentData } from '~/types/plannerData';
import type { Student } from '~/types/data';
import type { Character } from '~/types/raidReport';
import { getCombatStylePlanGroupId } from '~/utils/combatStyle';
import { getStarValue } from '~/utils/raid/report';
import { isUnrecruited } from '~/utils/student/recruitState';
import { planHasGrowthTarget } from '~/utils/calculatedGrowthNeeds';
import { uwMaxLevelMap } from '~/utils/student/const';
import { RAID_GOAL_PREFIX, raiseGrowthPlansToRaidGoals, type PlanTargetGoal } from '~/utils/raidPlanGoals';
import { GOAL_FACTORS, GoalFactorFilter, type GoalFactor } from '~/components/student/GoalFactorFilter';
import { HiddenItemsTile } from '~/components/item/HiddenItemsTile';
import { contentAnchorId } from '~/components/student/ContentGroupedStudentView';
import { useContentGoalGroups } from './useContentGoalGroups';

interface Props {
  contentItems: ContentItem[];
  growthPlans: GrowthPlan[];
  allStudents: StudentData;
  detailLinks?: { studentLink: (id: number) => string };
  matchesStudent?: (student: Student | undefined) => boolean;
  // For the materials each student still needs to reach the final goal
  iconData: IconData;
  iconInfo: EventData['icons'];
}

export const CELL_CLS = 'border-b border-l border-neutral-100 px-1 py-1 text-center align-middle sm:px-2 dark:border-neutral-800';
export const HEAD_CLS =
  'sticky top-0 z-10 border-b border-l border-neutral-200 bg-neutral-50 px-1 py-1.5 text-xs sm:px-2 font-semibold text-neutral-600 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300';

type Equipment = [number, number, number];
type Skills = { ex: number; normal: number; passive: number; sub: number };
type Potential = { hp: number; atk: number; heal: number };
const SKILL_KEYS = ['ex', 'normal', 'passive', 'sub'] as const;
const SUB_CLS = 'text-[10px] tabular-nums text-neutral-500 dark:text-neutral-400';

interface GearState {
  level: number | undefined;
  /** Level of the unique weapon, for a student that has one */
  uwLevel: number | undefined;
  equipment: Equipment | undefined;
  /** Bond gear tier; 0 is a real state (not made yet) */
  gear: number | undefined;
  skills: Skills | undefined;
  potential: Potential | undefined;
  /** Deep consultation level; 0 is a real state (not started) */
  engrave: number | undefined;
  affection: number | undefined;
}

/** A weapon level worth showing: one still below its star's cap. A weapon at its cap needs nothing more, so it is never shown. */
export const uwLevelToShow = (uw: number, level: number | undefined): number | undefined => (level !== undefined && uw > 0 && level < (uwMaxLevelMap[uw] ?? 0) ? level : undefined);

/** Finds the cells whose level, weapon level, equipment or skills differ from the nearest earlier cell that has them. Each of them is shown on every cell of a student that has any difference, and on none of a student that has none. */
function markGearChanges(cells: GearState[]) {
  const shown: Record<keyof GearState, boolean[]> = { level: [], uwLevel: [], equipment: [], gear: [], skills: [], potential: [], engrave: [], affection: [] };
  const changed = cells.map(() => false);
  const track = <K extends keyof GearState>(key: K, differs: (a: NonNullable<GearState[K]>, b: NonNullable<GearState[K]>) => boolean) => {
    const flags = cells.map(() => false);
    let last = -1;
    cells.forEach((cell, i) => {
      const value = cell[key];
      if (value === undefined) return;
      const before = last >= 0 ? cells[last][key] : undefined;
      if (before !== undefined && differs(value, before)) {
        flags[last] = true;
        flags[i] = true;
        changed[i] = true;
      }
      last = i;
    });
    // When anything differs, every cell that has a value shows it so the whole row can be compared
    if (flags.some(Boolean)) cells.forEach((cell, i) => (flags[i] = flags[i] || cell[key] !== undefined));
    shown[key] = flags;
  };
  track('level', (a, b) => a !== b);
  track('uwLevel', (a, b) => a !== b);
  track('equipment', (a, b) => a.some((tier, k) => tier !== b[k]));
  track('gear', (a, b) => a !== b);
  track('skills', (a, b) => SKILL_KEYS.some((key) => a[key] !== b[key]));
  track('potential', (a, b) => a.hp !== b.hp || a.atk !== b.atk || a.heal !== b.heal);
  track('engrave', (a, b) => a !== b);
  track('affection', (a, b) => a !== b);
  return {
    changed,
    shown: (i: number): GearState => ({
      level: shown.level[i] ? cells[i].level : undefined,
      uwLevel: shown.uwLevel[i] ? cells[i].uwLevel : undefined,
      equipment: shown.equipment[i] ? cells[i].equipment : undefined,
      gear: shown.gear[i] ? cells[i].gear : undefined,
      skills: shown.skills[i] ? cells[i].skills : undefined,
      potential: shown.potential[i] ? cells[i].potential : undefined,
      engrave: shown.engrave[i] ? cells[i].engrave : undefined,
      affection: shown.affection[i] ? cells[i].affection : undefined,
    }),
  };
}

export function GoalCell({
  star,
  uw,
  level,
  uwLevel,
  equipment,
  gear,
  skills,
  potential,
  engrave,
  affection,
  hideStar,
  dim,
}: {
  star: number;
  uw: number;
  level?: number;
  uwLevel?: number;
  equipment?: Equipment;
  gear?: number;
  skills?: Skills;
  potential?: Potential;
  engrave?: number;
  affection?: number;
  hideStar?: boolean;
  dim?: boolean;
}) {
  const { t: t_g } = useTranslation('game');
  return (
    <span className={`inline-flex flex-col items-center gap-0.5 ${dim ? 'opacity-25' : ''}`}>
      {hideStar ? null : <StarRating n={getStarValue(star, uw)} size={18} />}
      {level ? <span className={SUB_CLS}>Lv.{level}</span> : null}
      {uwLevel ? <span className={SUB_CLS}>UW Lv.{uwLevel}</span> : null}
      {equipment ? <span className={SUB_CLS}>{equipment.map((tier) => (tier ? `T${tier}` : '-')).join(' ')}</span> : null}
      {gear !== undefined ? <span className={SUB_CLS}>{`${t_g('gear')} ${gear ? `T${gear}` : '-'}`}</span> : null}
      {skills ? <span className={SUB_CLS}>{`${skills.ex}/${skills.normal}/${skills.passive}/${skills.sub}`}</span> : null}
      {potential ? <span className={SUB_CLS}>{`${potential.hp}/${potential.atk}/${potential.heal}`}</span> : null}
      {engrave !== undefined ? <span className={SUB_CLS}>{`${t_g('engrave')} ${engrave}`}</span> : null}
      {affection ? (
        <span className={`${SUB_CLS} inline-flex items-center gap-0.5`}>
          <FaHeart aria-hidden size={8} className="text-pink-400" />
          {affection}
        </span>
      ) : null}
    </span>
  );
}

/** Students down, contents across (or the other way round): the current state, the goal due for each content in schedule order, then the final goal. */
export default function ContentGoalMatrix({ contentItems, growthPlans, allStudents, detailLinks, matchesStudent = () => true, iconData, iconInfo }: Props) {
  const day = useScheduleDay();
  const { t } = useTranslation('resources');
  const { t: t_p } = useTranslation('planner');
  const { t: t_m } = useTranslation('mypage');
  const { t: t_s } = useTranslation('students');
  const [onlyGrowing, setOnlyGrowing] = useState(true);
  const [transposed, setTransposed] = useState(false);
  const [factors, setFactors] = useState<ReadonlySet<GoalFactor>>(new Set(GOAL_FACTORS));
  const { groups, planByStudentId } = useContentGoalGroups({ contentItems, growthPlans, allStudents, matchesStudent });

  // Students that have a goal for any content, in the order of the first content they appear in
  const studentIds = useMemo(() => {
    const seen = new Set<number>();
    for (const group of groups) for (const entry of group.entries) seen.add(entry.studentId);
    return [...seen];
  }, [groups]);
  // Each student's plan with every goal raised onto it (never lowered): the materials still needed for all of them, and who has to grow at all
  const { raisedOf, growingIds } = useMemo(() => {
    const raisedOf = new Map<number, GrowthPlan>();
    const growingIds = new Set<number>();
    for (const studentId of studentIds) {
      const plan = planByStudentId[getCombatStylePlanGroupId(studentId)];
      const goals = groups.flatMap((group) => goalsOf(group, studentId));
      // A student without a plan gets one in memory, built up from the base state
      const [raised] = raiseGrowthPlansToRaidGoals(plan ? [{ ...plan, target: { ...plan.target } }] : [], { [studentId]: goals }, allStudents);
      if (!raised) continue;
      raisedOf.set(studentId, raised);
      // A recruit still to come has to be built up from scratch
      if (!plan || isUnrecruited(plan) || planHasGrowthTarget(raised, allStudents)) growingIds.add(studentId);
    }
    return { raisedOf, growingIds };
  }, [studentIds, groups, planByStudentId, allStudents]);
  const shownIds = onlyGrowing ? studentIds.filter((id) => growingIds.has(id)) : studentIds;
  const entryOf = useMemo(() => {
    const map = new Map<string, (typeof groups)[number]['entries'][number]>();
    for (const group of groups) for (const entry of group.entries) map.set(`${group.key}_${entry.studentId}`, entry);
    return map;
  }, [groups]);
  // With the axes swapped the materials are per content: what every shown student still has to add to reach that content's goal from the goals before it
  const stepNeeds = useMemo(() => {
    if (!transposed) return null;
    const perGroup = groups.map((): Record<string, number> => ({}));
    const perGroupAll = groups.map((): Record<string, number> => ({}));
    const finalStep: Record<string, number> = {};
    const finalStepAll: Record<string, number> = {};
    const add = (sum: Record<string, number>, after: Record<string, number>, before: Record<string, number>) => {
      for (const [key, amount] of Object.entries(after)) {
        const step = amount - (before[key] ?? 0);
        if (step > 0) sum[key] = (sum[key] ?? 0) + step;
      }
    };
    for (const studentId of shownIds) {
      const plan = planByStudentId[getCombatStylePlanGroupId(studentId)];
      const goals: PlanTargetGoal[] = [];
      let before: Record<string, number> = {};
      let beforeAll: Record<string, number> = {};
      groups.forEach((group, index) => {
        const own = goalsOf(group, studentId);
        if (own.length === 0) return;
        goals.push(...own);
        const [raised] = raiseGrowthPlansToRaidGoals(plan ? [{ ...plan, target: { ...plan.current } }] : [], { [studentId]: goals }, allStudents);
        const after = raised ? needsOf(raised, allStudents, factors) : { all: beforeAll, shown: before };
        add(perGroup[index], after.shown, before);
        add(perGroupAll[index], after.all, beforeAll);
        before = after.shown;
        beforeAll = after.all;
      });
      const total = raisedOf.get(studentId);
      if (total) {
        const after = needsOf(total, allStudents, factors);
        add(finalStep, after.shown, before);
        add(finalStepAll, after.all, beforeAll);
      }
    }
    return { perGroup, perGroupAll, finalStep, finalStepAll };
  }, [transposed, groups, shownIds, planByStudentId, allStudents, raisedOf, factors]);
  const showAllFactors = () => setFactors(new Set(GOAL_FACTORS));

  const eventData = useMemo(() => ({ icons: iconInfo }) as EventData, [iconInfo]);

  if (studentIds.length === 0) return <div className="py-16 text-center text-sm text-neutral-400 dark:text-neutral-500">{t('trackedItems.noGoalsSet')}</div>;

  const buildRow = (studentId: number) => {
    const student = allStudents[studentId];
    const plan = planByStudentId[getCombatStylePlanGroupId(studentId)];
    const character: Character = { id: studentId, level: 0, star: plan?.current.star ?? 1, hasWeapon: (plan?.current.uw ?? 0) > 0, weaponStar: plan?.current.uw ?? 0, isAssist: false };
    // A goal that does not go beyond the current state or the goal before it is shown faded
    let baseStar = plan ? getStarValue(plan.current.star, plan.current.uw) : 0;
    let baseLevel = plan?.current.level ?? 0;
    // Equipment and skills only matter as a comparison: a cell shows them when they differ from the nearest cell before it that has them, and that cell shows them too
    const curSkills: Skills | undefined = plan ? { ex: plan.current.ex, normal: plan.current.normal, passive: plan.current.passive, sub: plan.current.sub } : undefined;
    const entries = groups.map((group) => entryOf.get(`${group.key}_${studentId}`));
    const gear = markGearChanges([
      {
        level: plan?.current.level,
        uwLevel: plan && plan.current.uw > 0 ? plan.current.uwLevel : undefined,
        equipment: plan?.current.equipment,
        gear: plan?.current.gear,
        skills: curSkills,
        potential: plan?.current.potential,
        engrave: plan ? (plan.current.engrave ?? 0) : undefined,
        affection: plan?.current.affection,
      },
      ...entries.map((entry) => ({
        level: entry?.goalTargetLevel,
        uwLevel: entry && entry.goalTargetUw > 0 ? uwMaxLevelMap[entry.goalTargetUw] : undefined,
        equipment: entry?.goalTargetEquipment,
        gear: entry?.goalTargetGear,
        skills: entry?.goalTargetSkills,
        potential: entry?.goalTargetPotential,
        engrave: entry?.goalTargetEngrave,
        affection: entry?.goalTargetAffection,
      })),
      {
        level: plan?.target.level,
        uwLevel: plan && plan.target.uw > 0 ? plan.target.uwLevel : undefined,
        equipment: plan?.target.equipment,
        gear: plan?.target.gear,
        skills: plan?.target,
        potential: plan?.target.potential,
        engrave: plan ? (plan.target.engrave ?? 0) : undefined,
        affection: plan?.target.affection,
      },
    ]);
    // Only the factors picked in the filter are shown (the star is hidden by the cell itself)
    const shownGear = (index: number): GearState => {
      const all = gear.shown(index);
      return {
        level: factors.has('level') ? all.level : undefined,
        uwLevel: factors.has('uwLevel') ? all.uwLevel : undefined,
        equipment: factors.has('equipment') ? all.equipment : undefined,
        // Bond gear goes with the equipment, as in the spreadsheet
        gear: factors.has('equipment') ? all.gear : undefined,
        skills: factors.has('skills') ? all.skills : undefined,
        potential: factors.has('potential') ? all.potential : undefined,
        engrave: factors.has('engrave') ? all.engrave : undefined,
        affection: factors.has('affection') ? all.affection : undefined,
      };
    };
    const hideStar = !factors.has('star');
    const uwShown = (index: number, uw: number) => uwLevelToShow(uw, shownGear(index).uwLevel);
    const advance = (star: number, uw: number, level: number | undefined, gearChanged: boolean) => {
      const value = getStarValue(star, uw);
      const repeat = value <= baseStar && (!level || level <= baseLevel) && !gearChanged;
      baseStar = Math.max(baseStar, value);
      baseLevel = Math.max(baseLevel, level ?? 0);
      return repeat;
    };
    const cells = groups.map((group, index) => {
      const entry = entries[index];
      return { key: group.key, entry, dim: entry ? advance(entry.goalTargetStar, entry.goalTargetUw, entry.goalTargetLevel, gear.changed[index + 1]) : false, ...shownGear(index + 1) };
    });
    const finalIndex = groups.length + 1;
    const final = plan ? { dim: advance(plan.target.star, plan.target.uw, plan.target.level, gear.changed[finalIndex]), ...shownGear(finalIndex) } : undefined;
    const identityOf = (withName: boolean) => (
      <span className="flex items-center gap-2">
        <span className="w-9 shrink-0">
          {/* The name is printed next to the icon, and a hover tooltip would be cut off by the scrolling table */}
          <StudentIcon character={character} student={student ? { BulletType: student.BulletType } : undefined} size="compact" />
        </span>
        {withName && (
          <span className="hidden truncate text-xs sm:inline" title={student?.Name}>
            {student?.Name}
          </span>
        )}
      </span>
    );
    const linkedOf = (withName: boolean) =>
      detailLinks ? (
        <Link to={detailLinks.studentLink(getCombatStylePlanGroupId(studentId))} aria-label={student?.Name} title={student?.Name} prefetch="intent">
          {identityOf(withName)}
        </Link>
      ) : (
        <span title={student?.Name}>{identityOf(withName)}</span>
      );
    const linked = linkedOf(true);
    // Column headers of the swapped table are narrow: the icon alone, the name is in the tooltip
    const iconLinked = linkedOf(false);
    const currentCell =
      plan && isUnrecruited(plan) ? (
        // Only the star is set for a recruit-planned student
        <span className="inline-flex flex-col items-center gap-0.5">
          <GoalCell star={plan.current.star} uw={plan.current.uw} hideStar={hideStar} />
          <span className="text-[10px] text-neutral-500 dark:text-neutral-400">{t_p('growthCard.unrecruited')}</span>
        </span>
      ) : plan ? (
        <GoalCell star={plan.current.star} uw={plan.current.uw} {...shownGear(0)} uwLevel={uwShown(0, plan.current.uw)} hideStar={hideStar} />
      ) : null;
    const goalCell = (index: number) => {
      const cell = cells[index];
      return cell.entry ? (
        <GoalCell
          star={cell.entry.goalTargetStar}
          uw={cell.entry.goalTargetUw}
          level={cell.level}
          uwLevel={uwShown(index + 1, cell.entry.goalTargetUw)}
          equipment={cell.equipment}
          gear={cell.gear}
          skills={cell.skills}
          potential={cell.potential}
          engrave={cell.engrave}
          affection={cell.affection}
          hideStar={hideStar}
          dim={cell.dim}
        />
      ) : null;
    };
    const finalCell = plan ? (
      <GoalCell
        star={plan.target.star}
        uw={plan.target.uw}
        level={final?.level}
        uwLevel={uwShown(finalIndex, plan.target.uw)}
        equipment={final?.equipment}
        gear={final?.gear}
        skills={final?.skills}
        potential={final?.potential}
        engrave={final?.engrave}
        affection={final?.affection}
        hideStar={hideStar}
        dim={final?.dim}
      />
    ) : null;
    return { studentId, linked, iconLinked, currentCell, goalCell, finalCell, raised: raisedOf.get(studentId) };
  };
  const rows = shownIds.map(buildRow);
  const groupLabel = (group: (typeof groups)[number]) => {
    const name = (
      <>
        {/* Season (e.g. "R92") and boss name go on separate lines to keep the column narrow */}
        <div className="truncate" title={group.label}>
          {group.label.split(' ')[0]}
        </div>
        {group.label.includes(' ') && (
          <div className="truncate" title={group.label}>
            {group.label.slice(group.label.indexOf(' ') + 1)}
          </div>
        )}
      </>
    );
    return (
      <>
        {group.contentId !== undefined ? (
          // Jumps to the content's plans (or student list) above
          <button
            type="button"
            className="block w-full hover:underline"
            onClick={() => document.getElementById(contentAnchorId(group.contentId ?? group.key))?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
          >
            {name}
          </button>
        ) : (
          name
        )}
        {/* The start is the default, so only an end is marked; the year is in the tooltip */}
        <div className="font-normal text-neutral-400 dark:text-neutral-500" title={group.date}>
          {day(`${group.date} 11:00:00`).slice(5)}
          {group.timing === 'end' ? ` · ${t('elephCard.timingEnd')}` : ''}
        </div>
      </>
    );
  };
  const ROW_HEAD_CLS =
    'sticky left-0 z-30 min-w-20 max-w-32 border-b border-neutral-100 bg-white px-1 sm:px-2 py-1 text-center text-xs font-semibold text-neutral-600 dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-300';

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <label className="flex w-fit items-center gap-1.5 text-xs text-neutral-600 dark:text-neutral-300">
          <input
            type="checkbox"
            checked={onlyGrowing}
            onChange={(event) => setOnlyGrowing(event.currentTarget.checked)}
            className="h-3.5 w-3.5 rounded border-neutral-300 dark:border-neutral-600 dark:bg-neutral-800"
          />
          {t_m('raids.plan.onlyGrowing')}
        </label>
        <button
          type="button"
          onClick={() => setTransposed((value) => !value)}
          aria-pressed={transposed}
          className="flex items-center gap-1 text-xs text-neutral-600 hover:underline dark:text-neutral-300"
        >
          <FiRepeat aria-hidden size={12} />
          {transposed ? t_s('planViews.byStudentNeeds') : t_s('planViews.byContentNeeds')}
        </button>
      </div>
      <GoalFactorFilter
        eventData={eventData}
        iconData={iconData}
        shown={factors}
        onShowAll={showAllFactors}
        onToggle={(factor) =>
          setFactors((current) => {
            const next = new Set(current);
            if (!next.delete(factor)) next.add(factor);
            return next;
          })
        }
      />
      {shownIds.length === 0 ? (
        <div className="py-10 text-center text-sm text-neutral-400 dark:text-neutral-500">{t_m('raids.plan.growthDone')}</div>
      ) : transposed && stepNeeds ? (
        <div className="max-h-[75vh] overflow-auto border border-x-0 border-neutral-200 sm:rounded sm:border-x dark:border-neutral-700">
          <table className="w-max min-w-full border-separate border-spacing-0 text-sm">
            <thead>
              <tr>
                <th className={`${HEAD_CLS} left-0 z-40 border-l-0`}> </th>
                {rows.map((row) => (
                  <th key={row.studentId} scope="col" className={`${HEAD_CLS} font-normal`}>
                    {row.iconLinked}
                  </th>
                ))}
                <th className={HEAD_CLS}>{t('trackedItems.neededMaterials')}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row" className={ROW_HEAD_CLS}>
                  {t('elephCard.current')}
                </th>
                {rows.map((row) => (
                  <td key={row.studentId} className={CELL_CLS}>
                    {row.currentCell}
                  </td>
                ))}
                <td className={CELL_CLS} />
              </tr>
              {groups.map((group, index) => (
                <tr key={group.key}>
                  <th scope="row" className={ROW_HEAD_CLS}>
                    {groupLabel(group)}
                  </th>
                  {rows.map((row) => (
                    <td key={row.studentId} className={CELL_CLS}>
                      {row.goalCell(index)}
                    </td>
                  ))}
                  <td className={`${CELL_CLS} min-w-48 max-w-[calc(100vw-5.5rem)] text-left sm:min-w-64 sm:max-w-md`}>
                    <NeedIcons needs={stepNeeds.perGroup[index]} all={stepNeeds.perGroupAll[index]} onShowAll={showAllFactors} eventData={eventData} iconData={iconData} />
                  </td>
                </tr>
              ))}
              <tr>
                <th scope="row" className={ROW_HEAD_CLS}>
                  {t('elephCard.finalGoal')}
                </th>
                {rows.map((row) => (
                  <td key={row.studentId} className={CELL_CLS}>
                    {row.finalCell}
                  </td>
                ))}
                <td className={`${CELL_CLS} min-w-48 max-w-[calc(100vw-5.5rem)] text-left sm:min-w-64 sm:max-w-md`}>
                  <NeedIcons needs={stepNeeds.finalStep} all={stepNeeds.finalStepAll} onShowAll={showAllFactors} eventData={eventData} iconData={iconData} />
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      ) : (
        <div className="max-h-[75vh] overflow-auto border border-x-0 border-neutral-200 sm:rounded sm:border-x dark:border-neutral-700">
          <table className="w-max min-w-full border-separate border-spacing-0 text-sm">
            <thead>
              <tr>
                <th className={`${HEAD_CLS} left-0 z-40 border-l-0 text-left`}> </th>
                <th className={HEAD_CLS}>{t('elephCard.current')}</th>
                {groups.map((group) => (
                  <th key={group.key} className={`${HEAD_CLS} min-w-20 max-w-32`}>
                    {groupLabel(group)}
                  </th>
                ))}
                <th className={HEAD_CLS}>{t('elephCard.finalGoal')}</th>
                <th className={HEAD_CLS}>{t('trackedItems.neededMaterials')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.studentId}>
                  <th scope="row" className="sticky left-0 z-30 sm:max-w-40 border-b border-neutral-100 bg-white px-0 py-1 text-left sm:px-2 font-normal dark:border-neutral-800 dark:bg-neutral-950">
                    {row.linked}
                  </th>
                  <td className={CELL_CLS}>{row.currentCell}</td>
                  {groups.map((group, index) => (
                    <td key={group.key} className={CELL_CLS}>
                      {row.goalCell(index)}
                    </td>
                  ))}
                  <td className={CELL_CLS}>{row.finalCell}</td>
                  <td className={`${CELL_CLS} min-w-48 max-w-[calc(100vw-5.5rem)] text-left sm:min-w-64 sm:max-w-md`}>
                    {row.raised ? <StudentMaterials plan={row.raised} allStudents={allStudents} factors={factors} onShowAll={showAllFactors} eventData={eventData} iconData={iconData} /> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** The plan with only the picked growth factors still to do: the others stay at the current state, so their materials drop out of the needs (credits included). */
function maskPlan(plan: GrowthPlan, factors: ReadonlySet<GoalFactor>): GrowthPlan {
  const { current, target } = plan;
  const masked = { ...current };
  if (factors.has('star')) {
    masked.star = target.star;
    masked.uw = target.uw;
  }
  if (factors.has('uwLevel')) masked.uwLevel = target.uwLevel;
  if (factors.has('level')) masked.level = target.level;
  if (factors.has('skills')) Object.assign(masked, { ex: target.ex, normal: target.normal, passive: target.passive, sub: target.sub });
  if (factors.has('equipment')) {
    masked.equipment = target.equipment;
    masked.gear = target.gear;
  }
  if (factors.has('potential')) masked.potential = target.potential;
  if (factors.has('engrave')) masked.engrave = target.engrave;
  if (factors.has('affection')) masked.affection = target.affection;
  return { ...plan, target: masked };
}

/** What a plan needs, and the part of it the factor filter keeps. */
function needsOf(plan: GrowthPlan, allStudents: StudentData, factors: ReadonlySet<GoalFactor>) {
  return { all: calculatedGrowthNeeds([plan], allStudents), shown: calculatedGrowthNeeds([maskPlan(plan, factors)], allStudents) };
}

/** The goals a content sets for one student, as plan goals. */
function goalsOf(
  group: {
    key: string;
    entries: {
      studentId: number;
      goalTargetStar: number;
      goalTargetUw: number;
      goalTargetLevel?: number;
      goalTargetEquipment?: Equipment;
      goalTargetGear?: number;
      goalTargetSkills?: Skills;
      goalTargetAffection?: number;
      goalTargetPotential?: Potential;
      goalTargetEngrave?: number;
    }[];
  },
  studentId: number,
): PlanTargetGoal[] {
  return group.entries
    .filter((entry) => entry.studentId === studentId)
    .map((entry) => ({
      id: `${RAID_GOAL_PREFIX}${group.key}`,
      targetStar: entry.goalTargetStar,
      targetUw: entry.goalTargetUw,
      targetLevel: entry.goalTargetLevel,
      targetEquipment: entry.goalTargetEquipment,
      targetGear: entry.goalTargetGear,
      targetSkills: entry.goalTargetSkills,
      targetAffection: entry.goalTargetAffection,
      targetPotential: entry.goalTargetPotential,
      targetEngrave: entry.goalTargetEngrave,
    }));
}

function StudentMaterials({
  plan,
  allStudents,
  factors,
  onShowAll,
  eventData,
  iconData,
}: {
  plan: GrowthPlan;
  allStudents: StudentData;
  factors: ReadonlySet<GoalFactor>;
  onShowAll: () => void;
  eventData: EventData;
  iconData: IconData;
}) {
  const needs = useMemo(() => needsOf(plan, allStudents, factors), [plan, allStudents, factors]);
  return <NeedIcons needs={needs.shown} all={needs.all} onShowAll={onShowAll} eventData={eventData} iconData={iconData} />;
}

function NeedIcons({ needs, all, onShowAll, eventData, iconData }: { needs: Record<string, number>; all: Record<string, number>; onShowAll: () => void; eventData: EventData; iconData: IconData }) {
  // Same order as the needs section: by category, then by item id
  const entries = useMemo(
    () =>
      groupMaterialNeeds(Object.fromEntries(Object.entries(needs).filter(([, amount]) => amount > 0))).flatMap(({ items }) =>
        [...items].sort((a, b) => Number(a.key.split('_')[1]) - Number(b.key.split('_')[1])).map(({ key, amount }): [string, number] => [key, amount]),
      ),
    [needs],
  );
  // Items the factor filter leaves out, counted like the inventory does
  const hiddenCount = Object.entries(all).filter(([key, amount]) => amount > 0 && !((needs[key] ?? 0) > 0)).length;
  if (entries.length === 0 && hiddenCount === 0) return <span className="text-neutral-300 dark:text-neutral-600">-</span>;
  return (
    // isolate: the amount labels of the icons stay under the sticky header when the table scrolls
    <div className="isolate flex flex-wrap gap-1 lg:[--item-icon-size:2.5rem]">
      {entries.map(([key, amount]) => {
        const [type, id] = key.split('_');
        return <ItemIcon key={key} type={type} itemId={id} amount={amount} size={8} eventData={eventData} iconData={iconData} />;
      })}
      {hiddenCount > 0 && <HiddenItemsTile count={hiddenCount} onClick={onShowAll} style={{ width: 'var(--item-icon-size, 2rem)', height: 'var(--item-icon-size, 2rem)' }} />}
    </div>
  );
}
