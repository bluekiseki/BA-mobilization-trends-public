import { describe, expect, it } from 'vitest';
import { calculatePyroxeneTimeline, type PlannerSchedule, type PyroxeneConfig } from './pyroxeneCalc';

const baseConfig: PyroxeneConfig = {
  currentPyroxene: 0,
  monthlyCard: false,
  halfMonthlyCard: false,
  monthlyPackCost: 0,
  monthlyExtraGem: 0,
  apRefreshes_normal: 0,
  apRefreshes_event: 0,
  raidRank: 'platinum',
  pvpRankTier: 100,
};

describe('calculatePyroxeneTimeline main story rewards', () => {
  it('adds only selected past main story rewards on the first day', () => {
    const schedules: PlannerSchedule[] = [
      { id: 'cleared', name: 'Cleared story', start: '2026-01-01', end: '2026-01-01', type: 'MainStory', amount: 100 },
      { id: 'unclaimed', name: 'Unclaimed story', start: '2026-01-02', end: '2026-01-02', type: 'MainStory', amount: 200 },
    ];

    const result = calculatePyroxeneTimeline({ ...baseConfig, selectedMainStoryIds: ['unclaimed'] }, schedules, { simulationDays: 1 });
    const mainStoryLogs = result.timeline[0].logs.filter((log) => log.i18nKey === 'log.mainstory');

    expect(mainStoryLogs).toEqual([{ i18nKey: 'log.mainstory', params: { name: 'Unclaimed story' }, amount: 200 }]);
  });
});

it('projects total income through the cutoff and applies later manual entries separately', () => {
  const config = { ...baseConfig, apRefreshes_normal: 1 };
  const [first, second] = calculatePyroxeneTimeline(config, [], { simulationDays: 2 }).timeline;
  const options = {
    incomeThrough: first.date,
    simulationDays: 3,
    customIncomes: [
      { id: 'a', date: first.date, title: 'Gift', amount: 999 },
      { id: 'b', date: second.date, title: 'Gift', amount: 300 },
    ],
  };
  const stopped = calculatePyroxeneTimeline(config, [], options);
  expect(stopped.timeline[1].income).toBe(300);
  expect(stopped.timeline[2].income).toBe(0);
  const trend = calculatePyroxeneTimeline({ ...config, futureIncomeMode: 'trend' }, [], options);
  expect(trend.dailyTrend).toBe(first.income + 999);
  expect(trend.timeline[1].income).toBe(trend.dailyTrend + 300);
  expect(trend.timeline[2].expense).toBe(first.expense);
  expect(trend.stats.totalIncome - stopped.stats.totalIncome).toBe(trend.dailyTrend * 2);
});

it('averages every day from today through the cutoff, excluding the one-time Momotalk bulk', () => {
  const config = { ...baseConfig, futureIncomeMode: 'trend' as const, currentPyroxene: 24000, momotalkCount: 3 };
  const baseline = calculatePyroxeneTimeline(config, [], { simulationDays: 100 });
  const { timeline, dailyTrend } = calculatePyroxeneTimeline(config, [], { incomeThrough: baseline.timeline[99].date, simulationDays: 102 });
  expect(dailyTrend).toBe(Math.round((baseline.stats.totalIncome - 3 * 200) / 100));
  expect(timeline[100].income).toBe(dailyTrend);
  expect(timeline[101].income).toBe(dailyTrend);
});

it('has zero projected income when the cutoff is before today', () => {
  const { timeline, dailyTrend } = calculatePyroxeneTimeline({ ...baseConfig, futureIncomeMode: 'trend' }, [], { incomeThrough: '2000-01-01', simulationDays: 2 });
  expect(dailyTrend).toBe(0);
  expect(timeline.map((day) => day.income)).toEqual([0, 0]);
});

describe('calculatePyroxeneTimeline overlapping campaigns', () => {
  const day = calculatePyroxeneTimeline(baseConfig, [], { simulationDays: 1 }).timeline[0].date;
  const campaign = (id: string, campaignType: string): PlannerSchedule => ({ id, name: id, start: day, end: day, type: 'Campaign', campaignType, multiplier: 2 });
  const config = { ...baseConfig, apRefreshes_campaigns: { Normal_2: 3 } };
  const expenseOf = (schedules: PlannerSchedule[], customApOverrides: Record<string, number> = {}) =>
    calculatePyroxeneTimeline(config, schedules, { simulationDays: 1, customApOverrides }).timeline[0].expense;

  it('uses the AP default of every running campaign regardless of their order', () => {
    const normalOnly = expenseOf([campaign('normal', 'Normal')]);
    expect(normalOnly).toBeGreaterThan(0);
    expect(expenseOf([campaign('relay', 'TacticalRelay'), campaign('normal', 'Normal')])).toBe(normalOnly);
    expect(expenseOf([campaign('normal', 'Normal'), campaign('relay', 'TacticalRelay')])).toBe(normalOnly);
  });

  it('applies an override set on any running campaign', () => {
    const overridden = expenseOf([campaign('normal', 'Normal')], { normal: 1 });
    expect(expenseOf([campaign('relay', 'TacticalRelay'), campaign('normal', 'Normal')], { normal: 1 })).toBe(overridden);
  });
});
