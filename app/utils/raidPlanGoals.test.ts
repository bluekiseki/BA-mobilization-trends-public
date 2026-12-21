import { describe, expect, it } from 'vitest';
import type { RaidHistoryStudent, RaidHistoryTeam } from '~/types/raidHistory';
import type { RaidPlan } from '~/types/raidPlan';
import type { StudentTargetGoal } from '~/types/resourcePlan';
import {
  buildRaidPlanGoals,
  collectRaidPlanStarGoals,
  getRaidPlanDeadline,
  getRaidPlanPhase,
  gmt9Today,
  findRaidPlanPeriod,
  mergeRaidPlanGoals,
  resolveRaidPlanGoals,
  raidGoalId,
} from './raidPlanGoals';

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
