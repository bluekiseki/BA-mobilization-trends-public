import { uwMaxLevelMap } from '~/utils/student/const';
import type { RaidPlan, RaidPlanParty } from '~/types/raidPlan';
import type { GrowthPlan } from '~/types/growthPlan';
import { getCombatStylePlanGroupId } from '~/utils/combatStyle';
import { buildGrowthPlanForStudent } from '~/utils/growthPlanFactory';
import { planHasGrowthTarget } from '~/utils/calculatedGrowthNeeds';
import { isUnrecruited } from '~/utils/student/recruitState';
import type { StudentData } from '~/types/plannerData';
import type { SuggestedStudentBuild } from '~/types/raidHistory';
import type { StudentTargetGoal } from '~/types/resourcePlan';

/** Goals written from a raid plan carry this id prefix, so they can be told apart from goals the user made. */
/** Display name of a game server; the Korean server is always shown as GL/KR. */
export const RAID_PLAN_SERVER_LABEL: Record<string, string> = { jp: 'JP', kr: 'GL/KR' };

export const RAID_GOAL_PREFIX = 'raid:';
export const raidGoalId = (planId: string): string => `${RAID_GOAL_PREFIX}${planId}`;

export type RaidPlanPhase = 'upcoming' | 'ongoing' | 'ended';

export interface RaidPlanSkills {
  ex: number;
  normal: number;
  passive: number;
  sub: number;
}

export interface RaidPlanPotential {
  hp: number;
  atk: number;
  heal: number;
}

export interface RaidPlanStarGoal {
  targetStar: number;
  targetUw: number;
  /** Highest level among the party students; absent when none has a level. */
  targetLevel?: number;
  /** Optional extras of the party's students: the highest equipment tier per slot and skill level. */
  targetEquipment?: [number, number, number];
  /** Bond gear tier. */
  targetGear?: number;
  targetSkills?: RaidPlanSkills;
  /** Bond rank and potential levels of the party's students, highest of each. */
  targetAffection?: number;
  targetPotential?: RaidPlanPotential;
  /** Deep consultation level. */
  targetEngrave?: number;
}

/** A goal derived from a party plan: the stored goal shape plus the level the party needs (shown only). */
export type PlanTargetGoal = StudentTargetGoal & {
  targetLevel?: number;
  targetEquipment?: [number, number, number];
  targetGear?: number;
  targetSkills?: RaidPlanSkills;
  targetAffection?: number;
  targetPotential?: RaidPlanPotential;
  /** Deep consultation level. */
  targetEngrave?: number;
};

export type RaidPlanGoalDraft = Omit<PlanTargetGoal, 'id'>;

/** Today in KST (`YYYY-MM-DD`): raid schedules are compared as KST dates. */
export function gmt9Today(now: number = Date.now()): string {
  return new Date(now + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** A raid's period from the schedule (`YYYY-MM-DD`, KST); the end date is the last day of the raid. */
export interface RaidPeriod {
  startDate: string;
  endDate: string;
}

/** Looks up the current period of a plan's raid in the schedule; undefined when the schedule has no such raid. */
export type RaidPeriodOf = (plan: RaidPlan) => RaidPeriod | undefined;

/** A raid the schedule no longer lists counts as ended: nothing can be reflected for it. */
export function getRaidPlanPhase(period: RaidPeriod | undefined, today: string): RaidPlanPhase {
  if (!period) return 'ended';
  if (today < period.startDate) return 'upcoming';
  if (today <= period.endDate) return 'ongoing';
  return 'ended';
}

export interface RaidPlanDeadline {
  date: string;
  timing: 'start' | 'end';
}

/**
 * When the party has to be ready: the start while the raid has not begun, the end while it is running.
 * The resource projection drops dated goals that are already in the past, so an ongoing raid keeps its goals visible
 * through its end date, and an ended raid has none.
 */
export function getRaidPlanDeadline(phase: RaidPlanPhase, period: RaidPeriod | undefined): RaidPlanDeadline | null {
  if (!period) return null;
  if (phase === 'upcoming') return { date: period.startDate, timing: 'start' };
  if (phase === 'ongoing') return { date: period.endDate, timing: 'end' };
  return null;
}

/** Finds a plan's raid among schedule items of its server (`raid-89`, `jfd-30`, ...). */
export function findRaidPlanPeriod(plan: RaidPlan, items: readonly { id: string; startTime: string; endTime: string }[]): RaidPeriod | undefined {
  const contentId = getRaidPlanContentId(plan.raidId);
  const item = contentId ? items.find((candidate) => candidate.id === contentId) : undefined;
  return item ? { startDate: item.startTime.slice(0, 10), endDate: item.endTime.slice(0, 10) } : undefined;
}

export const maxEquipment = (a: [number, number, number] | undefined, b: [number, number, number] | undefined): [number, number, number] | undefined =>
  a && b ? [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.max(a[2], b[2])] : (a ?? b);

export const maxSkills = (a: RaidPlanSkills | undefined, b: RaidPlanSkills | undefined): RaidPlanSkills | undefined =>
  a && b ? { ex: Math.max(a.ex, b.ex), normal: Math.max(a.normal, b.normal), passive: Math.max(a.passive, b.passive), sub: Math.max(a.sub, b.sub) } : (a ?? b);

/** A weapon star is only worth having at its level cap, so the weapon level a goal assumes is raised to it (never lowered). */
export const uwLevelForStar = (uw: number, level: number): number => (uw > 0 ? Math.max(level, uwMaxLevelMap[uw] ?? level) : level);

export const maxPotential = (a: RaidPlanPotential | undefined, b: RaidPlanPotential | undefined): RaidPlanPotential | undefined =>
  a && b ? { hp: Math.max(a.hp, b.hp), atk: Math.max(a.atk, b.atk), heal: Math.max(a.heal, b.heal) } : (a ?? b);

const maxRank = (a: number | undefined, b: number | undefined): number | undefined => (a !== undefined && b !== undefined ? Math.max(a, b) : (a ?? b));

/** Star rank used for comparison: 1-5 stars, then 6 + unique weapon rank. */
const rank = (goal: RaidPlanStarGoal): number => (goal.targetUw > 0 ? 5 + goal.targetUw : goal.targetStar);

/** The higher of two goals, value by value; a value neither goal has stays absent. */
function higherStarGoal(a: RaidPlanStarGoal, b: RaidPlanStarGoal): RaidPlanStarGoal {
  const best = rank(b) > rank(a) ? b : a;
  const level = maxRank(a.targetLevel, b.targetLevel);
  const equipment = maxEquipment(a.targetEquipment, b.targetEquipment);
  const gear = maxRank(a.targetGear, b.targetGear);
  const skills = maxSkills(a.targetSkills, b.targetSkills);
  const affection = maxRank(a.targetAffection, b.targetAffection);
  const engrave = maxRank(a.targetEngrave, b.targetEngrave);
  const potential = maxPotential(a.targetPotential, b.targetPotential);
  return {
    targetStar: best.targetStar,
    targetUw: best.targetUw,
    ...(level !== undefined ? { targetLevel: level } : {}),
    ...(equipment ? { targetEquipment: equipment } : {}),
    ...(gear !== undefined ? { targetGear: gear } : {}),
    ...(skills ? { targetSkills: skills } : {}),
    ...(affection !== undefined ? { targetAffection: affection } : {}),
    ...(potential ? { targetPotential: potential } : {}),
    ...(engrave !== undefined ? { targetEngrave: engrave } : {}),
  };
}

/**
 * Highest star / unique weapon rank each student needs across the included parties.
 * Assist students are borrowed from friends, so they never create a goal.
 */
export function collectRaidPlanStarGoals(plan: RaidPlan): Map<number, RaidPlanStarGoal> {
  const result = new Map<number, RaidPlanStarGoal>();
  for (const party of plan.parties) {
    if (!party.included) continue;
    for (const team of party.teams) {
      for (const student of [...team.m, ...team.s]) {
        if (!student || student.isAssist) continue;
        const goal: RaidPlanStarGoal = student.hasWeapon ? { targetStar: 5, targetUw: Math.max(0, student.weaponStar ?? 0) } : { targetStar: student.star ?? 1, targetUw: 0 };
        const existing = result.get(student.id);
        const level = Math.max(student.level ?? 0, existing?.targetLevel ?? 0);
        const best = !existing || rank(goal) > rank(existing) ? goal : existing;
        const equipment = maxEquipment(existing?.targetEquipment, student.equipment);
        const gear = maxRank(existing?.targetGear, student.gear);
        const skills = maxSkills(existing?.targetSkills, student.skills);
        const affection = maxRank(existing?.targetAffection, student.affection);
        const engrave = maxRank(existing?.targetEngrave, student.engrave);
        const potential = maxPotential(existing?.targetPotential, student.potential);
        result.set(student.id, {
          targetStar: best.targetStar,
          targetUw: best.targetUw,
          ...(level > 0 ? { targetLevel: Math.min(100, level) } : {}),
          ...(equipment ? { targetEquipment: equipment } : {}),
          ...(gear !== undefined ? { targetGear: gear } : {}),
          ...(skills ? { targetSkills: skills } : {}),
          ...(affection !== undefined ? { targetAffection: affection } : {}),
          ...(potential ? { targetPotential: potential } : {}),
          ...(engrave !== undefined ? { targetEngrave: engrave } : {}),
        });
      }
    }
  }
  return result;
}

/** Schedule item id (`raid-89`, `eraid-37`, `multifloor-5`, `jfd-30`) of a plan's raid id (`R89`, `E37`, `F5`, `JFD30`); null for an unknown id. */
export function getRaidPlanContentId(raidId: string): string | null {
  const match = /^(R|E|F|JFD)(\d+)$/.exec(raidId);
  if (!match) return null;
  return `${{ R: 'raid', E: 'eraid', F: 'multifloor', JFD: 'jfd' }[match[1]]}-${match[2]}`;
}

/**
 * When a goal is due. A raid in the schedule is referenced by content, so the date follows the schedule if it
 * moves; the start of an upcoming raid, the end of a running one. An unknown id falls back to the date.
 */
export function getRaidPlanGoalSchedule(plan: RaidPlan, deadline: RaidPlanDeadline): Pick<StudentTargetGoal, 'date' | 'contentRef'> {
  const contentId = getRaidPlanContentId(plan.raidId);
  if (!contentId) return { date: deadline.date };
  return { contentRef: { id: contentId, timing: deadline.timing } };
}

/** The goals a raid plan holds in the target schedule for the given deadline. */
export function buildRaidPlanGoals(plan: RaidPlan, deadline: RaidPlanDeadline): Map<number, RaidPlanGoalDraft> {
  const goals = new Map<number, RaidPlanGoalDraft>();
  const schedule = getRaidPlanGoalSchedule(plan, deadline);
  for (const [studentId, goal] of collectRaidPlanStarGoals(plan)) goals.set(studentId, { ...goal, ...schedule });
  return goals;
}

/** The included parties of a raid's plans that bring a student (by plan group id) into the party plan goal; assist students do not count. */
export function findRaidPlanGoalParties(plans: readonly RaidPlan[], server: string, contentId: string, studentGroupId: number): { party: RaidPlanParty; index: number }[] {
  const found: { party: RaidPlanParty; index: number }[] = [];
  for (const plan of plans) {
    if (plan.server !== server || plan.included === false || getRaidPlanContentId(plan.raidId) !== contentId) continue;
    plan.parties.forEach((party, index) => {
      const brings = party.included && party.teams.some((team) => [...team.m, ...team.s].some((student) => student && !student.isAssist && getCombatStylePlanGroupId(student.id) === studentGroupId));
      if (brings) found.push({ party, index });
    });
  }
  return found;
}

/**
 * Goals of every plan that still counts, built on read from the party plans and the schedule: nothing is copied into
 * the stored target goals, so editing a party or a schedule change shows up everywhere at once. Only plans of the
 * given server count, ended ones and raids missing from the schedule are left out.
 */
export function resolveRaidPlanGoals(plans: readonly RaidPlan[], server: string, today: string, periodOf: RaidPeriodOf): Record<number, PlanTargetGoal[]> {
  const result: Record<number, PlanTargetGoal[]> = {};
  for (const plan of plans) {
    if (plan.server !== server || plan.included === false) continue;
    const period = periodOf(plan);
    const deadline = getRaidPlanDeadline(getRaidPlanPhase(period, today), period);
    if (deadline === null) continue;
    for (const [studentId, goal] of buildRaidPlanGoals(plan, deadline)) {
      const list = (result[studentId] ??= []);
      // Plans of the same raid (one per armor type) share a deadline: a student needs the highest of them once
      const same = list.find((existing) => existing.date === goal.date && existing.contentRef?.id === goal.contentRef?.id && existing.contentRef?.timing === goal.contentRef?.timing);
      if (!same) list.push({ ...goal, id: raidGoalId(plan.id) });
      else Object.assign(same, higherStarGoal(same, goal));
    }
  }
  return result;
}

/** The growth a student already has, in the goal shape. An unrecruited student only has the star they are recruited at. */
function currentStarGoal({ current, recruited }: GrowthPlan): RaidPlanStarGoal {
  const star = { targetStar: current.star, targetUw: current.uw };
  if (isUnrecruited({ recruited })) return star;
  return {
    ...star,
    targetLevel: current.level,
    targetEquipment: current.equipment,
    targetGear: current.gear,
    targetSkills: { ex: current.ex, normal: current.normal, passive: current.passive, sub: current.sub },
    targetAffection: current.affection,
    targetPotential: current.potential,
    targetEngrave: current.engrave ?? 0,
  };
}

/**
 * Default growth of a student picked into a party plan: the higher of the current growth and the goals of the plans
 * that start earlier on the same server (counted and not ended, like every plan goal). Values known from neither are
 * absent. The optional values start checked only when an earlier plan asks for them, so the current growth alone never
 * becomes a requirement.
 */
export function suggestPartyStudentBuild(
  studentId: number,
  {
    server,
    startDate,
    plans,
    growthPlans,
    today,
    periodOf,
  }: { server: string; startDate: string | undefined; plans: readonly RaidPlan[]; growthPlans: readonly GrowthPlan[]; today: string; periodOf: RaidPeriodOf },
): SuggestedStudentBuild {
  const groupId = getCombatStylePlanGroupId(studentId);
  const own = growthPlans.find((plan) => plan.studentId != null && getCombatStylePlanGroupId(plan.studentId) === groupId);
  const earlierPlans = plans.filter((plan) => {
    const period = periodOf(plan);
    return startDate !== undefined && period !== undefined && period.startDate < startDate;
  });
  const earlier = Object.entries(resolveRaidPlanGoals(earlierPlans, server, today, periodOf)).flatMap(([id, goals]) => (getCombatStylePlanGroupId(Number(id)) === groupId ? goals : []));
  const include = {
    equipment: earlier.some((goal) => goal.targetEquipment),
    gear: earlier.some((goal) => goal.targetGear !== undefined),
    skills: earlier.some((goal) => goal.targetSkills),
    affection: earlier.some((goal) => goal.targetAffection !== undefined),
    potential: earlier.some((goal) => goal.targetPotential),
    engrave: earlier.some((goal) => goal.targetEngrave !== undefined),
  };
  const known: RaidPlanStarGoal[] = [...(own ? [currentStarGoal(own)] : []), ...earlier];
  if (known.length === 0) return { id: studentId, include };
  const best = known.reduce(higherStarGoal);
  return {
    id: studentId,
    star: best.targetStar,
    hasWeapon: best.targetUw > 0,
    weaponStar: best.targetUw,
    level: best.targetLevel,
    equipment: best.targetEquipment,
    gear: best.targetGear,
    skills: best.targetSkills,
    affection: best.targetAffection,
    potential: best.targetPotential,
    engrave: best.targetEngrave,
    include,
  };
}

/**
 * The user's own goals plus the plan goals; plan goals sit before the student's final goal, as stored goals do.
 * Stored `raid:` goals (written by an earlier reflect button) are dropped: plan goals are derived on read now.
 */
export function mergeRaidPlanGoals(stored: Record<number, StudentTargetGoal[]>, fromPlans: Record<number, PlanTargetGoal[]>): Record<number, PlanTargetGoal[]> {
  const result: Record<number, PlanTargetGoal[]> = {};
  for (const [key, list] of Object.entries(stored)) {
    result[Number(key)] = list.filter((g) => !g.id.startsWith(RAID_GOAL_PREFIX));
  }
  for (const [key, extra] of Object.entries(fromPlans)) {
    const studentId = Number(key);
    const list = result[studentId] ?? [];
    result[studentId] = [...list.filter((g) => g.id !== 'final'), ...extra, ...list.filter((g) => g.id === 'final')];
  }
  return result;
}

/**
 * Growth plans whose target is raised to what the party plan goals ask for (never lowered), so the materials a
 * party needs count as needed. A student the party plans ask for but who has no growth plan gets one in memory
 * (level 1 at the base star), and a student's party plan counts even when the plan is not checked as interesting.
 */
export function raiseGrowthPlansToRaidGoals(growthPlans: GrowthPlan[], goals: Record<number, PlanTargetGoal[]>, students: Record<number, { StarGrade: number }>): GrowthPlan[] {
  const byPlanId = new Map<number, PlanTargetGoal[]>();
  for (const [key, list] of Object.entries(goals)) {
    const raidGoals = list.filter((goal) => goal.id.startsWith(RAID_GOAL_PREFIX));
    if (raidGoals.length === 0) continue;
    const groupId = getCombatStylePlanGroupId(Number(key));
    byPlanId.set(groupId, [...(byPlanId.get(groupId) ?? []), ...raidGoals]);
  }
  if (byPlanId.size === 0) return growthPlans;
  const known = new Set(growthPlans.flatMap((plan) => (plan.studentId == null ? [] : [getCombatStylePlanGroupId(plan.studentId)])));
  const missing = [...byPlanId.keys()]
    .filter((studentId) => !known.has(studentId))
    .map((studentId) => buildGrowthPlanForStudent(studentId, students[studentId]?.StarGrade ?? 1, students[studentId]?.StarGrade ?? 1, true, `raid-plan-${studentId}`));
  return [...growthPlans, ...missing].map((plan) => {
    const list = plan.studentId == null ? undefined : byPlanId.get(getCombatStylePlanGroupId(plan.studentId));
    if (!list) return plan;
    const target = { ...plan.target };
    for (const goal of list) {
      if (rank(goal) > rank({ targetStar: target.star, targetUw: target.uw })) {
        target.star = goal.targetStar;
        target.uw = goal.targetUw;
      }
      target.uwLevel = uwLevelForStar(target.uw, target.uwLevel);
      target.level = Math.max(target.level, goal.targetLevel ?? 0);
      if (goal.targetEquipment) target.equipment = target.equipment.map((value, index) => Math.max(value, goal.targetEquipment?.[index] ?? 0)) as [number, number, number];
      if (goal.targetGear !== undefined) target.gear = Math.max(target.gear ?? 0, goal.targetGear);
      if (goal.targetSkills) {
        target.ex = Math.max(target.ex, goal.targetSkills.ex);
        target.normal = Math.max(target.normal, goal.targetSkills.normal);
        target.passive = Math.max(target.passive, goal.targetSkills.passive);
        target.sub = Math.max(target.sub, goal.targetSkills.sub);
      }
      if (goal.targetAffection !== undefined) target.affection = Math.max(target.affection, goal.targetAffection);
      // Written only when raised: a plan without the field stays as it is
      if ((goal.targetEngrave ?? 0) > (target.engrave ?? 0)) target.engrave = goal.targetEngrave;
      if (goal.targetPotential)
        target.potential = {
          hp: Math.max(target.potential.hp, goal.targetPotential.hp),
          atk: Math.max(target.potential.atk, goal.targetPotential.atk),
          heal: Math.max(target.potential.heal, goal.targetPotential.heal),
        };
    }
    return { ...plan, target, isSelected: true };
  });
}

type GearState = { equipment: readonly [number, number, number]; gear?: number; ex: number; normal: number; passive: number; sub: number; engrave?: number };

export interface ChangedGear {
  equipment?: [number, number, number];
  gear?: number;
  skills?: RaidPlanSkills;
  engrave?: number;
}

/**
 * The equipment, bond gear, skills and deep consultation level worth showing on a list of goals (in due order): every goal that has one once any goal differs from the closest earlier state that has it.
 * A goal without a value has nothing to compare, and unchanged ones are left out so rows do not repeat the same values.
 */
export function changedGearOf(goals: readonly PlanTargetGoal[], current: GearState | undefined): Record<string, ChangedGear> {
  const result: Record<string, ChangedGear> = {};
  for (const goal of goals) result[goal.id] = {};
  const show = <K extends keyof ChangedGear>(
    key: K,
    start: ChangedGear[K],
    valueOf: (goal: PlanTargetGoal) => ChangedGear[K],
    differs: (a: NonNullable<ChangedGear[K]>, b: NonNullable<ChangedGear[K]>) => boolean,
  ) => {
    let last = start;
    const changed = goals.some((goal) => {
      const value = valueOf(goal);
      if (value === undefined) return false;
      const before = last;
      last = value;
      return before !== undefined && differs(value, before);
    });
    // When anything differs, every goal that has a value shows it so the rows can be compared
    if (changed) for (const goal of goals) result[goal.id][key] = valueOf(goal);
  };
  const skillKeys = ['ex', 'normal', 'passive', 'sub'] as const;
  show(
    'equipment',
    current && [...current.equipment],
    (goal) => goal.targetEquipment,
    (a, b) => a.some((tier, i) => tier !== b[i]),
  );
  // A plan without the field has not started it
  show(
    'gear',
    current && (current.gear ?? 0),
    (goal) => goal.targetGear,
    (a, b) => a !== b,
  );
  show(
    'skills',
    current && { ex: current.ex, normal: current.normal, passive: current.passive, sub: current.sub },
    (goal) => goal.targetSkills,
    (a, b) => skillKeys.some((key) => a[key] !== b[key]),
  );
  show(
    'engrave',
    current && (current.engrave ?? 0),
    (goal) => goal.targetEngrave,
    (a, b) => a !== b,
  );
  return result;
}

export interface PartyGrowthRow {
  studentId: number;
  /** The student's growth plan with its target raised to what the party asks (current state untouched). */
  plan: GrowthPlan;
  /** Whether the party still asks for more than the student's current state. */
  grow: boolean;
  /** Not recruited yet (a recruit-planned student, or one with no plan at all): the current state means nothing. */
  unrecruited: boolean;
  /** Has no plan at all, not even a planned recruit: the party cannot be formed until the student is recruited. */
  recruitMissing: boolean;
}

/**
 * Where each student of a party stands against the party: the party's goals are raised onto the student's current
 * state (own targets ignored) and any remaining need counts. Reuses the plan-goal raising and the growth-need
 * calculation, so star, unique weapon, level, equipment and skills all count.
 */
export function buildPartyGrowth(plan: RaidPlan, party: RaidPlanParty, growthPlans: GrowthPlan[], students: StudentData): PartyGrowthRow[] {
  const goals: Record<number, PlanTargetGoal[]> = {};
  for (const [studentId, goal] of collectRaidPlanStarGoals({ ...plan, parties: [{ ...party, included: true }] })) {
    goals[studentId] = [{ ...goal, id: raidGoalId(plan.id) }];
  }
  // The plans are matched to the party's students by plan group id, so a plan stored under another style's id is not mistaken for a missing one
  const atCurrent = growthPlans.map((growthPlan) => ({
    ...growthPlan,
    studentId: growthPlan.studentId == null ? null : getCombatStylePlanGroupId(growthPlan.studentId),
    target: { ...growthPlan.current },
  }));
  const raised = raiseGrowthPlansToRaidGoals(atCurrent, goals, students);
  const rows: PartyGrowthRow[] = [];
  for (const studentId of Object.keys(goals).map(Number)) {
    const raisedPlan = raised.find((growthPlan) => growthPlan.studentId === getCombatStylePlanGroupId(studentId));
    if (!raisedPlan) continue;
    // A combat style student's plan may be stored under another style's id: compare by plan group, like the student icons do
    const own = growthPlans.find((growthPlan) => growthPlan.studentId != null && getCombatStylePlanGroupId(growthPlan.studentId) === getCombatStylePlanGroupId(studentId));
    // A student the player has no plan for has not been recruited either, and the party needs them as a recruit
    const unrecruited = own === undefined || isUnrecruited(own);
    rows.push({ studentId, plan: raisedPlan, grow: unrecruited || planHasGrowthTarget(raisedPlan, students), unrecruited, recruitMissing: own === undefined });
  }
  return rows;
}
