import { describe, expect, it } from 'vitest';
import type { RaidHistoryStudent, RaidHistoryTeam } from '~/types/raidHistory';
import type { RaidPlan } from '~/types/raidPlan';
import type { StudentTargetGoal } from '~/types/resourcePlan';
import {
  buildRaidPlanGoals,
  changedGearOf,
  collectRaidPlanStarGoals,
  getRaidPlanDeadline,
  getRaidPlanPhase,
  gmt9Today,
  findRaidPlanPeriod,
  mergeRaidPlanGoals,
  raiseGrowthPlansToRaidGoals,
  resolveRaidPlanGoals,
  raidGoalId,
  suggestPartyStudentBuild,
} from './raidPlanGoals';
import { buildGrowthPlanForStudent } from './growthPlanFactory';
import { calculatedGrowthNeeds } from './calculatedGrowthNeeds';
import type { Student } from '~/types/plannerData';

const team = (m: (RaidHistoryStudent | null)[], s: (RaidHistoryStudent | null)[] = []): RaidHistoryTeam => ({ m, s });
const period = { startDate: '2026-05-10', endDate: '2026-05-17' };
const start = { date: '2026-05-10', timing: 'start' } as const;
const end = { date: '2026-05-17', timing: 'end' } as const;
const plan = (parties: RaidPlan['parties']): RaidPlan => ({ id: 'p1', server: 'kr', raidId: 'R10', parties });

describe('getRaidPlanPhase / getRaidPlanDeadline', () => {
  it('splits upcoming, ongoing and ended by date', () => {
    expect(getRaidPlanPhase(period, '2026-05-09')).toBe('upcoming');
    expect(getRaidPlanPhase(period, '2026-05-10')).toBe('ongoing');
    expect(getRaidPlanPhase(period, '2026-05-17')).toBe('ongoing');
    expect(getRaidPlanPhase(period, '2026-05-18')).toBe('ended');
  });

  it('treats a raid missing from the schedule as ended', () => {
    expect(getRaidPlanPhase(undefined, '2026-05-09')).toBe('ended');
    expect(getRaidPlanDeadline('upcoming', undefined)).toBeNull();
  });

  it('uses the start while upcoming, the end while ongoing, and none once ended', () => {
    expect(getRaidPlanDeadline('upcoming', period)).toEqual(start);
    expect(getRaidPlanDeadline('ongoing', period)).toEqual(end);
    expect(getRaidPlanDeadline('ended', period)).toBeNull();
  });
});

describe('gmt9Today', () => {
  it('rolls over at 15:00 UTC', () => {
    expect(gmt9Today(Date.UTC(2026, 4, 9, 14, 59))).toBe('2026-05-09');
    expect(gmt9Today(Date.UTC(2026, 4, 9, 15, 0))).toBe('2026-05-10');
  });
});

describe('collectRaidPlanStarGoals', () => {
  it('takes the highest rank per student across included parties only', () => {
    const goals = collectRaidPlanStarGoals(
      plan([
        {
          id: 'a',
          included: true,
          teams: [
            team([
              { id: 1, star: 3 },
              { id: 2, star: 5, hasWeapon: true, weaponStar: 2 },
            ]),
          ],
        },
        {
          id: 'b',
          included: true,
          teams: [
            team([
              { id: 1, star: 5 },
              { id: 2, star: 5, hasWeapon: true, weaponStar: 1 },
            ]),
          ],
        },
        {
          id: 'c',
          included: false,
          teams: [
            team([
              { id: 3, star: 5 },
              { id: 1, star: 5, hasWeapon: true, weaponStar: 4 },
            ]),
          ],
        },
      ]),
    );
    expect(goals.get(1)).toEqual({ targetStar: 5, targetUw: 0 });
    expect(goals.get(2)).toEqual({ targetStar: 5, targetUw: 2 });
    expect(goals.has(3)).toBe(false);
  });

  it('ignores assists and empty slots', () => {
    const goals = collectRaidPlanStarGoals(plan([{ id: 'a', included: true, teams: [team([null, { id: 7, star: 5, isAssist: true }], [{ id: 8, star: 2 }])] }]));
    expect([...goals.keys()]).toEqual([8]);
  });
});

describe('goal level and schedule reference', () => {
  it('keeps the highest level and omits it when no student has one', () => {
    const goals = collectRaidPlanStarGoals(
      plan([
        {
          id: 'a',
          included: true,
          teams: [
            team([
              { id: 1, star: 5, level: 80 },
              { id: 2, star: 3 },
            ]),
          ],
        },
        { id: 'b', included: true, teams: [team([{ id: 1, star: 4, level: 90 }])] },
      ]),
    );
    expect(goals.get(1)).toEqual({ targetStar: 5, targetUw: 0, targetLevel: 90 });
    expect(goals.get(2)).toEqual({ targetStar: 3, targetUw: 0 });
  });

  it('references a joint firing drill by its schedule item and falls back to a date for unknown ids', () => {
    const goals = buildRaidPlanGoals({ ...plan([{ id: 'a', included: true, teams: [team([{ id: 1, star: 4 }])] }]), raidId: 'JFD3' }, start);
    expect(goals.get(1)).toEqual({ targetStar: 4, targetUw: 0, contentRef: { id: 'jfd-3', timing: 'start' } });
    const unknown = buildRaidPlanGoals({ ...plan([{ id: 'a', included: true, teams: [team([{ id: 1, star: 4 }])] }]), raidId: 'X3' }, start);
    expect(unknown.get(1)).toEqual({ targetStar: 4, targetUw: 0, date: '2026-05-10' });
  });
});

describe('resolveRaidPlanGoals / mergeRaidPlanGoals', () => {
  const raidPlan = plan([{ id: 'a', included: true, teams: [team([{ id: 1, star: 4, level: 80 }])] }]);
  const periodOf = () => period;

  it('builds goals on read: the start while upcoming, the end while running', () => {
    expect(resolveRaidPlanGoals([raidPlan], 'kr', '2026-05-09', periodOf)[1]).toEqual([
      { id: raidGoalId('p1'), targetStar: 4, targetUw: 0, targetLevel: 80, contentRef: { id: 'raid-10', timing: 'start' } },
    ]);
    expect(resolveRaidPlanGoals([raidPlan], 'kr', '2026-05-12', periodOf)[1][0].contentRef).toEqual({ id: 'raid-10', timing: 'end' });
  });

  it('leaves out ended plans, raids missing from the schedule and other servers', () => {
    expect(resolveRaidPlanGoals([raidPlan], 'kr', '2026-05-18', periodOf)).toEqual({});
    expect(resolveRaidPlanGoals([raidPlan], 'kr', '2026-05-12', () => undefined)).toEqual({});
    expect(resolveRaidPlanGoals([raidPlan], 'jp', '2026-05-12', periodOf)).toEqual({});
  });

  it('counts a student once across the armor-type plans of the same raid, at the highest need', () => {
    const light = { ...plan([{ id: 'a', included: true, teams: [team([{ id: 1, star: 3, level: 70 }])] }]), id: 'p1', armorType: 'LightArmor' };
    const heavy = { ...plan([{ id: 'b', included: true, teams: [team([{ id: 1, star: 5, hasWeapon: true, weaponStar: 2, level: 90 }])] }]), id: 'p2', armorType: 'HeavyArmor' };
    const goals = resolveRaidPlanGoals([light, heavy], 'kr', '2026-05-09', periodOf);
    expect(goals[1]).toHaveLength(1);
    expect(goals[1][0]).toMatchObject({ targetStar: 5, targetUw: 2, targetLevel: 90 });
  });

  it('skips parties that are not included', () => {
    const excluded = plan([{ id: 'a', included: false, teams: [team([{ id: 1, star: 4 }])] }]);
    expect(resolveRaidPlanGoals([excluded], 'kr', '2026-05-09', periodOf)).toEqual({});
  });

  it('puts plan goals before the final goal and keeps the stored goals', () => {
    const stored: Record<number, StudentTargetGoal[]> = {
      1: [
        { id: 'g1', targetStar: 3, targetUw: 0, date: '2026-06-01' },
        { id: 'final', targetStar: 5, targetUw: 0 },
      ],
    };
    const merged = mergeRaidPlanGoals(stored, resolveRaidPlanGoals([raidPlan], 'kr', '2026-05-09', periodOf));
    expect(merged[1].map((g) => g.id)).toEqual(['g1', raidGoalId('p1'), 'final']);
    expect(mergeRaidPlanGoals(stored, {})).toEqual(stored);
    // Goals an earlier reflect button stored are dropped, plan goals are derived on read
    const stale = { 1: [{ id: raidGoalId('old'), targetStar: 4, targetUw: 0 }, ...stored[1]] };
    expect(mergeRaidPlanGoals(stale, {})[1].map((g) => g.id)).toEqual(stored[1].map((g) => g.id));
  });
});

describe('buildRaidPlanGoals', () => {
  it('stamps the deadline on every student goal', () => {
    const goals = buildRaidPlanGoals(plan([{ id: 'a', included: true, teams: [team([{ id: 1, star: 4 }])] }]), start);
    expect(goals.get(1)).toEqual({ targetStar: 4, targetUw: 0, contentRef: { id: 'raid-10', timing: 'start' } });
  });
});

describe('findRaidPlanPeriod', () => {
  it('reads the period from the schedule item of the plan raid', () => {
    const items = [{ id: 'raid-10', startTime: '2026-05-10T11:00:00+09:00', endTime: '2026-05-17T03:59:00+09:00' }];
    expect(findRaidPlanPeriod(plan([]), items)).toEqual(period);
    expect(findRaidPlanPeriod({ ...plan([]), raidId: 'R11' }, items)).toBeUndefined();
  });
});

describe('suggestPartyStudentBuild', () => {
  const periods: Record<string, { startDate: string; endDate: string }> = {
    R9: { startDate: '2026-04-01', endDate: '2026-04-08' },
    R10: period,
    R11: { startDate: '2026-06-10', endDate: '2026-06-17' },
    R12: { startDate: '2026-07-10', endDate: '2026-07-17' },
  };
  const raid = (raidId: string, student: RaidHistoryStudent, extra: Partial<RaidPlan> = {}): RaidPlan => ({
    ...plan([{ id: `${raidId}-party`, included: true, teams: [team([student])] }]),
    id: raidId,
    raidId,
    ...extra,
  });
  const grown = buildGrowthPlanForStudent(1, 4, 4, true, 'own');
  grown.current = { ...grown.current, level: 80, equipment: [7, 6, 5], ex: 3, normal: 4, affection: 20 };
  const suggest = (plans: RaidPlan[], growthPlans = [grown]) =>
    suggestPartyStudentBuild(1, { server: 'kr', startDate: periods.R11.startDate, plans, growthPlans, today: '2026-05-01', periodOf: (item) => periods[item.raidId] });

  it('starts from the current growth, with the optional values unchecked', () => {
    expect(suggest([])).toMatchObject({
      star: 4,
      hasWeapon: false,
      level: 80,
      equipment: [7, 6, 5],
      skills: { ex: 3, normal: 4, passive: 1, sub: 1 },
      affection: 20,
      include: { equipment: false, gear: false, skills: false, affection: false, potential: false, engrave: false },
    });
  });

  it('takes the higher value one by one and checks what an earlier plan asks for', () => {
    const earlier = raid('R10', { id: 1, star: 5, hasWeapon: true, weaponStar: 2, level: 75, equipment: [5, 8, 5] });
    expect(suggest([earlier])).toMatchObject({
      star: 5,
      hasWeapon: true,
      weaponStar: 2,
      level: 80,
      equipment: [7, 8, 5],
      include: { equipment: true, gear: false, skills: false, affection: false, potential: false, engrave: false },
    });
  });

  it('ignores ended, same-time, later, uncounted and other-server plans, and assists', () => {
    const high: RaidHistoryStudent = { id: 1, star: 5, level: 90 };
    const plans = [
      raid('R9', high),
      raid('R11', high),
      raid('R12', high),
      raid('R10', high, { id: 'off', included: false }),
      raid('R10', high, { id: 'jp', server: 'jp' }),
      raid('R10', { ...high, isAssist: true }, { id: 'assist' }),
    ];
    expect(suggest(plans)).toMatchObject({ star: 4, level: 80 });
  });

  it('knows only the star of an unrecruited student, and nothing without a growth plan', () => {
    const unrecruited = suggest([], [buildGrowthPlanForStudent(1, 3, 5, false, 'recruit')]);
    expect(unrecruited.star).toBe(3);
    expect(unrecruited.level).toBeUndefined();
    expect(unrecruited.equipment).toBeUndefined();
    expect(suggest([], []).star).toBeUndefined();
  });
});

describe('raiseGrowthPlansToRaidGoals', () => {
  it('counts the bond gear materials of the highest tier the parties ask for', () => {
    const saved = buildGrowthPlanForStudent(1, 3, 3, true, 'saved');
    const asked = plan([{ id: 'a', included: true, teams: [team([{ id: 1, star: 3, gear: 1 }]), team([{ id: 1, star: 3, gear: 2 }])] }]);
    const goals = resolveRaidPlanGoals([asked], 'kr', '2026-05-01', () => period);
    expect(goals[1][0].targetGear).toBe(2);
    const raised = raiseGrowthPlansToRaidGoals([saved], goals, {});
    expect(raised[0].target.gear).toBe(2);
    const student = { Equipment: ['Hat', 'Hairpin', 'Watch'], Gear: { Name: '', Desc: '', TierUpMaterial: [[5001]], TierUpMaterialAmount: [[4]] } } as Student;
    expect(calculatedGrowthNeeds(raised, { 1: student })).toMatchObject({ Item_5001: 4 });
    // A plan already at the tier needs nothing more
    expect(calculatedGrowthNeeds([{ ...raised[0], current: { ...raised[0].current, gear: 2 } }], { 1: student }).Item_5001).toBeUndefined();
  });

  it('raises the deep consultation level, and leaves a plan that is already there untouched', () => {
    const saved = buildGrowthPlanForStudent(1, 3, 3, true, 'saved');
    const goalOf = (targetEngrave: number) => ({ 1: [{ id: raidGoalId('p1'), targetStar: 3, targetUw: 0, targetEngrave }] });
    const [raised] = raiseGrowthPlansToRaidGoals([saved], goalOf(10), {});
    expect(raised.target.engrave).toBe(10);
    expect(calculatedGrowthNeeds([raised], { 1: { Equipment: ['Hat', 'Hairpin', 'Watch'], BulletType: 'Explosion' } as Student }).Item_10010001).toBeGreaterThan(0);
    expect(raiseGrowthPlansToRaidGoals([saved], goalOf(0), {})[0].target).toEqual(saved.target);
  });

  it('raises a plan saved under the other combat style instead of adding a second plan', () => {
    const saved = buildGrowthPlanForStudent(10099, 3, 3, true, 'saved');
    const goals = { 10098: [{ id: raidGoalId('p1'), targetStar: 5, targetUw: 0, targetLevel: 90 }] };
    const raised = raiseGrowthPlansToRaidGoals([saved], goals, {});
    expect(raised).toHaveLength(1);
    expect(raised[0]).toMatchObject({ uuid: 'saved', studentId: 10099, target: { star: 5, level: 90 } });
  });
});

describe('changedGearOf', () => {
  const current = buildGrowthPlanForStudent(1, 3, 3, true, 'saved').current;
  const goal = (id: string, extra: { targetGear?: number; targetEngrave?: number }) => ({ id, targetStar: 3, targetUw: 0, ...extra });

  it('shows bond gear and deep consultation on every goal that has them once any goal raises them', () => {
    expect(changedGearOf([goal('a', { targetGear: 0, targetEngrave: 0 }), goal('b', { targetGear: 2, targetEngrave: 10 })], current)).toEqual({
      a: { gear: 0, engrave: 0 },
      b: { gear: 2, engrave: 10 },
    });
  });

  it('leaves them out when no goal differs from the current state', () => {
    expect(changedGearOf([goal('a', { targetGear: 0, targetEngrave: 0 })], current)).toEqual({ a: {} });
  });
});
