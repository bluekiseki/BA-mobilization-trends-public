import { describe, it, expect } from 'vitest';
import {
  buildCoinShopOptional,
  buildOptionalRange,
  isUpcoming,
  buildEventIncome,
  buildCoinShopIncome,
  buildExpectedIncome,
  multifloorSeasonTotals,
  buildMultifloorIncome,
  buildRaidIncome,
  isCoveredByIncome,
  monthsThrough,
  type RaidSeasonRewards,
} from '~/utils/itemOutlook';
import type { ScheduleItemV2 } from '~/utils/calender.data.v2';
import { hardStageOffers } from '~/features/inventory/logic/supplyOutlook';

const title = (item: ScheduleItemV2) => item.id;

const event = (id: string, start: string, end: string, prediction = false): ScheduleItemV2 => ({
  id,
  type: 'event',
  startTime: `${start} 11:00:00`,
  endTime: `${end} 10:59:59`,
  details: { prediction },
});

const plan = (gained: Record<string, number>) => ({
  cachedTotalItems: {
    savedAt: 0,
    availableAp: 0,
    spent: {},
    gained: Object.fromEntries(Object.entries(gained).map(([key, amount]) => [key, { amount, isBonusApplied: false }])),
  },
});

describe('buildEventIncome', () => {
  const events = [event('event-860', '2026-11-10', '2026-11-24', true), event('event-10846', '2026-10-01', '2026-10-15')];

  it('includes saved plans of events that have not ended and flags predictions', () => {
    const result = buildEventIncome({ '860': plan({ Item_130: 60 }), '10846': plan({ Item_130: 99 }) }, events, '2026-11-01', title);
    expect(result.Item_130).toEqual([{ id: 'event-860', kind: 'event', name: 'event-860', date: '2026-11-10', amount: 60, prediction: true }]);
  });

  it('ignores events without a saved plan or with zero amounts', () => {
    expect(buildEventIncome({ '860': plan({ Item_130: 0 }) }, events, '2026-11-01', title)).toEqual({});
    expect(buildEventIncome({}, events, '2026-11-01', title)).toEqual({});
  });
});

describe('buildRaidIncome', () => {
  const rewards: RaidSeasonRewards = {
    raid: {
      '94': [
        [250000, { Item_130: 6 }],
        [500000, { Item_130: 4, Equipment_1: 16 }],
      ],
      '95': [[250000, { Item_200: 30 }]],
    },
    eraid: { '40': [[250000, { Item_130: 1 }]] },
  };
  const raidItem = (season: number, start: string, end: string) => ({
    id: `raid-${season}`,
    type: 'raid',
    season,
    startTime: `${start} 11:00:00`,
    endTime: `${end} 03:59:59`,
    details: { prediction: true },
  });
  const items = [
    raidItem(94, '2027-02-16', '2027-02-23'),
    { id: 'eraid-40', type: 'eraid', season: 40, startTime: '2026-12-01 11:00:00', endTime: '2026-12-08 03:59:59' },
    raidItem(80, '2026-09-01', '2026-09-08'),
    { id: 'jfd-1', type: 'jointFiringDrill', season: 1, startTime: '2026-12-01 11:00:00', endTime: '2026-12-08 03:59:59' },
  ] satisfies ScheduleItemV2[];

  it('sums every milestone for upcoming raid and eraid seasons only', () => {
    const result = buildRaidIncome(rewards, items, '2026-11-01', title, { server: 'jp' });
    expect(result.Item_130.map((i) => [i.id, i.amount, i.date])).toEqual([
      ['eraid-40', 1, '2026-12-08'],
      ['raid-94', 10, '2027-02-23'],
    ]);
    expect(result.Equipment_1).toHaveLength(1);
  });

  it('gives each season its own rewards', () => {
    const result = buildRaidIncome(rewards, [raidItem(94, '2027-02-16', '2027-02-23'), raidItem(95, '2027-03-16', '2027-03-23')], '2026-11-01', title, { server: 'jp' });
    expect(result.Item_200.map((i) => [i.id, i.amount])).toEqual([['raid-95', 30]]);
    expect(result.Item_130.map((i) => i.id)).toEqual(['raid-94']);
  });

  it('maps a KR raid season to the JP season three ahead', () => {
    const result = buildRaidIncome(rewards, [raidItem(91, '2027-02-16', '2027-02-23')], '2026-11-01', title, { server: 'kr' });
    expect(result.Item_130.map((i) => i.id)).toEqual(['raid-91']);
    expect(result.Item_130[0].amount).toBe(10);
  });
});

describe('isCoveredByIncome', () => {
  const incomes = [{ id: 'a', kind: 'event' as const, name: 'a', date: '2026-11-10', amount: 60, prediction: false }];

  it('is not covered when nothing is missing', () => {
    expect(isCoveredByIncome(0, incomes)).toBe(false);
  });
  it('is covered when expected income closes the gap', () => {
    expect(isCoveredByIncome(60, incomes)).toBe(true);
  });
  it('is not covered when income is not enough or absent', () => {
    expect(isCoveredByIncome(61, incomes)).toBe(false);
    expect(isCoveredByIncome(5)).toBe(false);
  });
});

describe('buildCoinShopIncome', () => {
  const monthly = { Item_60: { Item_200: { amount: 40, cost: 40 }, Item_201: { amount: 30, cost: 135 } } };

  it('buys marked items at the monthly maximum, starting next month', () => {
    const result = buildCoinShopIncome(monthly, { Item_200: true }, '2026-11-15');
    expect(result.Item_200?.slice(0, 3).map((income) => [income.date, income.amount])).toEqual([
      ['2026-12-01', 40],
      ['2027-01-01', 40],
      ['2027-02-01', 40],
    ]);
    expect(result.Item_201).toBeUndefined();
    expect(result.Item_200).toHaveLength(12);
    expect(result.Item_60?.slice(0, 2).map((income) => [income.date, income.amount])).toEqual([
      ['2026-12-01', -40],
      ['2027-01-01', -40],
    ]);
  });
});

describe('buildMultifloorIncome', () => {
  const rewards = { '33': { '1': { Item_11: 20 }, '2': { Item_11: 20, Item_2000: 10 }, '3': { Item_2000: 5 } } };
  const items = [{ ...event('multifloor-33', '2026-11-26', '2026-12-23'), season: 33 }];

  it('sums floors up to the planned floor and skips modeled keys', () => {
    const result = buildMultifloorIncome(rewards, items, { 'multifloor-33': 2 }, 0, '2026-11-01', title, 'jp', new Set(['Item_11']));
    expect(result.Item_2000?.[0].amount).toBe(10);
    expect(result.Item_11).toBeUndefined();
  });

  it('adds nothing without a planned floor or a season entry', () => {
    expect(buildMultifloorIncome(rewards, items, {}, 0, '2026-11-01', title, 'jp')).toEqual({});
    expect(buildMultifloorIncome({}, items, {}, 5, '2026-11-01', title, 'jp')).toEqual({});
  });
});

describe('buildExpectedIncome', () => {
  const base = {
    eventPlans: { '860': plan({ Item_130: 7 }) },
    events: [event('event-860', '2026-11-10', '2026-11-24')],
    raidItems: [{ ...event('raid-94', '2026-11-20', '2026-11-27'), season: 94 }],
    multifloorItems: [],
    multifloor: { rewards: null, maxFloors: {}, defaultMaxFloor: 0 },
    coinShop: { monthly: null, autoBuy: {} },
    raidRewards: { raid: { '94': [[1, { Item_130: 6 }]] as Array<[number, Record<string, number>]> }, eraid: {} },
    server: 'jp' as const,
    today: '2026-11-01',
    getTitle: title,
    raidSettings: { raidGlobalConfig: null, eraidGlobalConfig: null, raidDetailConfigs: {}, jfdDefaultDailyCoins: 80, jfdPerPeriodCoins: {} },
  };

  it('uses event planner results and keeps raid on by default', () => {
    const result = buildExpectedIncome({ ...base, assumptions: undefined });
    expect(result.Item_130?.map((income) => [income.kind, income.amount])).toEqual([
      ['event', 7],
      ['raid', 6],
    ]);
  });
});

describe('buildRaidIncome ranking', () => {
  const raid: ScheduleItemV2 = { id: 'raid-95', type: 'raid', season: 95, startTime: '2026-12-30T11:00:00+09:00', endTime: '2027-01-06T03:59:00+09:00' };
  const rewards: RaidSeasonRewards = {
    raid: { '95': [[1000, { Currency_1: 100 }]] },
    eraid: {},
    raidRanking: { '95': { '4': { Currency_3: 1200, Item_9: 300 }, '2': { Currency_3: 800 } } },
  };
  const amounts = (tier: number) => {
    const income = buildRaidIncome(rewards, [raid], '2026-12-01', title, { server: 'jp', tierOf: () => tier });
    return Object.fromEntries(Object.entries(income).map(([key, list]) => [key, list.reduce((sum, entry) => sum + entry.amount, 0)]));
  };

  it('adds the ranking reward of the chosen tier to the score rewards', () => {
    expect(amounts(4)).toEqual({ Currency_1: 100, Currency_3: 1200, Item_9: 300 });
    expect(amounts(2)).toEqual({ Currency_1: 100, Currency_3: 800 });
    expect(amounts(0)).toEqual({ Currency_1: 100 });
  });
});

describe('buildCoinShopOptional', () => {
  const monthly = { Item_7: { Item_3003: { amount: 6, cost: 600 }, Item_3000: { amount: 40, cost: 400 } } };

  it('spends the coin budget on one item at a time, capped by the monthly limits of the months given', () => {
    expect(
      buildCoinShopOptional(
        monthly,
        {},
        () => 1_000_000,
        () => 2,
      ),
    ).toEqual({ Item_3003: 12, Item_3000: 80 });
    expect(
      buildCoinShopOptional(
        monthly,
        {},
        () => 1_000_000,
        () => 0,
      ),
    ).toEqual({});
    expect(
      buildCoinShopOptional(
        monthly,
        {},
        () => 1000,
        () => 12,
      ),
    ).toEqual({ Item_3003: 10, Item_3000: 100 });
    expect(
      buildCoinShopOptional(
        monthly,
        {},
        () => 1_000_000,
        () => 12,
      ),
    ).toEqual({ Item_3003: 72, Item_3000: 480 });
  });

  it('leaves out auto-bought items of the auto-buy shop only, and coins already spent', () => {
    expect(
      buildCoinShopOptional(
        { Item_60: monthly.Item_7 },
        { Item_3000: true },
        () => 600,
        () => 12,
      ),
    ).toEqual({ Item_3003: 6 });
    expect(
      buildCoinShopOptional(
        monthly,
        { Item_3000: true },
        () => 600,
        () => 12,
      ),
    ).toEqual({ Item_3003: 6, Item_3000: 60 });
    expect(
      buildCoinShopOptional(
        monthly,
        {},
        () => -50,
        () => 12,
      ),
    ).toEqual({});
  });

  it('counts the shop refreshes after this month (this one too on the 1st) up to the month of the last coin income', () => {
    expect(monthsThrough('2026-11-29', '2026-11-30')).toBe(0);
    expect(monthsThrough('2026-11-29', '2027-02-03')).toBe(3);
    expect(monthsThrough('2026-11-01', '2026-11-30')).toBe(1);
    expect(monthsThrough('2026-11-29', '2026-10-01')).toBe(0);
  });
});

describe('buildRaidIncome clear rewards', () => {
  const raid: ScheduleItemV2 = { id: 'raid-95', type: 'raid', season: 95, startTime: '2026-12-30T11:00:00+09:00', endTime: '2027-01-06T03:59:00+09:00' };
  const jfd: ScheduleItemV2 = { id: 'jfd-30', type: 'jointFiringDrill', season: 30, startTime: '2026-12-08T11:00:00+09:00', endTime: '2026-12-15T03:59:00+09:00' };
  const rewards: RaidSeasonRewards = { raid: { '95': [[1000, { Currency_1: 100 }]] }, eraid: {} };
  const config = { killDifficulty: 'Insane', trophy: 'gold', m360: false, m400: false } as const;
  const clearSettingOf = (item: ScheduleItemV2) => (item.id.startsWith('jfd-') ? { kind: 'jfd' as const, coinsPerRun: 140 } : { kind: 'raid' as const, config });
  const sums = (income: ReturnType<typeof buildRaidIncome>) => Object.fromEntries(Object.entries(income).map(([key, list]) => [key, list.map((entry) => [entry.kind, entry.amount, entry.date])]));

  it('adds every clear to the score rewards, and gives the Joint Firing Drill its runs on the last day', () => {
    const income = buildRaidIncome(rewards, [raid, jfd], '2026-12-01', title, { server: 'jp', clearSettingOf });
    expect(sums(income)).toEqual({
      Currency_1: [
        ['jfd', 21 * Math.round((699999 * 241500) / 301500), '2026-12-15'],
        ['raid', 100, '2027-01-06'],
      ],
      Item_60: [['jfd', 2940, '2026-12-15']],
      // The Hard..Extreme climb (one clear each), then 17 Insane clears.
      Item_7: [['raid', 2740, '2027-01-06']],
      Item_9: [['raid', 710, '2027-01-06']],
    });
  });

  it('counts only the score milestones the clears reach', () => {
    const milestones: RaidSeasonRewards = {
      raid: {
        '95': [
          [1000, { Item_1: 1 }],
          [600000000, { Item_2: 1 }],
        ],
      },
      eraid: {},
    };
    // Insane clears reach about 504M even at 0 seconds, short of the 600M milestone.
    const income = buildRaidIncome(milestones, [raid], '2026-12-01', title, { server: 'jp', clearSettingOf });
    expect(Object.keys(income).filter((key) => key === 'Item_1' || key === 'Item_2')).toEqual(['Item_1']);
  });

  it('leaves out keys another model covers and kinds that are off', () => {
    const income = buildRaidIncome(rewards, [raid, jfd], '2026-12-01', title, { server: 'jp', clearSettingOf, skipKeys: new Set(['Item_7', 'Item_9', 'Item_60']), kinds: new Set(['jfd']) });
    expect(Object.keys(income)).toEqual(['Currency_1']);
    expect(income.Currency_1?.map((entry) => entry.kind)).toEqual(['jfd']);
  });
});

describe('multifloorSeasonTotals', () => {
  const item: ScheduleItemV2 = { id: 'multifloor-33', type: 'multifloor', season: 33, startTime: '2026-12-08T11:00:00+09:00', endTime: '2026-12-22T03:59:00+09:00' };
  // Floor rewards as the pipeline exports them: random equipment boxes already opened into expected pieces.
  const rewards = {
    '33': {
      '1': { Currency_1: 500000, Equipment_101001: 2.2222 },
      '96': { Equipment_101001: 1, Equipment_1001: 2, Equipment_501000: 4 },
      '97': { Equipment_101005: 0.5 },
      '98': { Equipment_101005: 100 },
    },
  };

  it('grants every floor up to the cleared one', () => {
    expect(multifloorSeasonTotals(rewards, item, 'jp', 97)).toEqual({ Currency_1: 500000, Equipment_1001: 5.2222, Equipment_1005: 0.5, Equipment_501000: 4 });
    expect(multifloorSeasonTotals(rewards, item, 'jp', 0)).toEqual({});
  });
});

describe('buildOptionalRange', () => {
  it('caps each offer by its limit and by the coins left, and adds offers of one item', () => {
    const budget = (coinKey: string) => ({ Currency_18: 1800 })[coinKey] ?? 0;
    const range = buildOptionalRange(
      [
        { key: 'Item_10021', amount: 10, coinKey: 'Currency_18', cost: 3600 },
        { key: 'Item_10021', amount: 6, coinKey: null, cost: 0 },
        { key: 'Item_13', amount: 40, coinKey: 'Item_7', cost: 6000 },
      ],
      budget,
    );
    expect(range).toEqual({ Item_10021: 5 + 6 });
  });
});

describe('hardStageOffers', () => {
  const stage = (type: 'Normal' | 'Hard', prob: number) => ({
    Type: type,
    Chapter: 1,
    Stage: 1,
    Name: '',
    RecommandLevel: 1,
    StageEnterCostTypeStr: 'Currency' as const,
    AP: 20,
    Reward: [
      {
        GroupId: 1,
        IsDisplayed: true,
        RewardTag: 1,
        StageRewardAmount: 1,
        StageRewardId: 10021,
        StageRewardParcelType: 4,
        StageRewardProb: prob,
        RewardTagStr: 'Rare' as const,
        StageRewardParcelTypeStr: 'Item' as const,
      },
    ],
  });
  const campaign = { '1011101': stage('Hard', 4000), '1011102': stage('Normal', 10000) };
  const isEleph = (key: string) => key.startsWith('Item_1');

  it('counts 3 clears a day of every Hard stage, less the planned runs', () => {
    // 10 days × 3 clears = 30 runs, 4 planned in the period → 26 × 0.4 = 10.4 → 10.
    const offers = hardStageOffers(campaign, { 'kr:1011101': { dailyRuns: { '2026-12-01': 3, '2026-12-02': 1, '2026-11-30': 3 } } }, 'kr', '2026-12-01', '2026-12-10', isEleph);
    expect(offers).toEqual([{ key: 'Item_10021', amount: 10, coinKey: null, cost: 0 }]);
    expect(hardStageOffers(campaign, {}, 'kr', '2026-12-01', '2026-11-30', isEleph)).toEqual([]);
  });
});

describe('isUpcoming with the current moment', () => {
  const raid: ScheduleItemV2 = { id: 'raid-95', type: 'raid', season: 95, startTime: '2026-11-24T11:00:00+09:00', endTime: '2026-12-01T03:59:00+09:00' };
  const at = (time: string) => Date.parse(time);

  it('drops content once its end time has passed, even on its end day', () => {
    expect(isUpcoming(raid, '2026-12-01', at('2026-12-01T01:01:00+09:00'))).toBe(true);
    expect(isUpcoming(raid, '2026-12-01', at('2026-12-01T04:15:00+09:00'))).toBe(false);
    // Without a moment it counts through its end day.
    expect(isUpcoming(raid, '2026-12-01')).toBe(true);
  });

  it('leaves an ended season out of the raid income', () => {
    const rewards: RaidSeasonRewards = { raid: { '95': [[1, { Currency_1: 100 }]] }, eraid: {} };
    expect(Object.keys(buildRaidIncome(rewards, [raid], '2026-12-01', title, { server: 'jp', now: at('2026-12-01T04:15:00+09:00') }))).toEqual([]);
    expect(Object.keys(buildRaidIncome(rewards, [raid], '2026-12-01', title, { server: 'jp', now: at('2026-12-01T03:00:00+09:00') }))).toEqual(['Currency_1']);
  });
});
