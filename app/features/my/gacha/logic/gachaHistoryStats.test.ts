import { describe, expect, it } from 'vitest';
import {
  calculateGachaHistoryStats,
  calculateGachaHistoryStatsByBanner,
  calculateTopRecruitedStudentGroups,
  isValidGachaHistorySimulationCount,
  shouldAutoRunGachaHistorySimulation,
} from './gachaHistoryStats';
import type { BannerPeriod } from '../../../../utils/gachaData';
import type { GachaHistoryEntry } from '~/types/gachaHistory';

const banner: BannerPeriod = {
  id: 'test',
  startTime: '2026-01-01 11:00',
  endTime: '2026-01-15 10:59',
  bannerType: '',
  isFes: false,
  isLimitedBanner: true,
  isRerunBanner: false,
  isRecall: false,
  freePulls: 0,
  useChargeSystem: true,
  pickupStudents: [{ id: 1, name: 'Test', isLimited: true, isFes: false, isRerun: false, isRecall: false }],
};

function makeEntry(): GachaHistoryEntry {
  return {
    id: 'entry',
    bannerId: 'GL:test',
    server: 'GL',
    date: '2026-01-01',
    pullCount: 100,
    initialCharge: 0,
    results: [
      { id: 'normal', studentId: 2, isFirstAcquisition: false, isPickup: false, countTowardGoal: false, source: 'normal' },
      { id: 'half', studentId: 1, isFirstAcquisition: true, isPickup: true, countTowardGoal: true, source: 'half_pity' },
      { id: 'exchange', studentId: 1, isFirstAcquisition: false, isPickup: true, countTowardGoal: true, source: 'point_exchange' },
    ],
  };
}

describe('calculateGachaHistoryStats', () => {
  it('excludes guaranteed and exchange results from normal three-star statistics', () => {
    const stats = calculateGachaHistoryStats([makeEntry()], new Map([['GL:test', banner]]));
    expect(stats.eligiblePulls).toBe(99);
    expect(stats.normalThreeStars).toBe(1);
    expect(stats.halfPityCount).toBe(1);
    expect(stats.halfPityPickupCount).toBe(1);
  });

  it('measures the goal by the pull it was met at, not the pulls made afterwards', () => {
    const entry = { ...makeEntry(), goalPullCount: 40 };
    const stats = calculateGachaHistoryStats([entry], new Map([['GL:test', banner]]));
    const whole = calculateGachaHistoryStats([makeEntry()], new Map([['GL:test', banner]]));
    expect(stats.goals?.actual).toBe(40);
    expect(whole.goals?.actual).toBe(100);
  });

  it('uses the exact binomial distribution for a single half-pity result', () => {
    const stats = calculateGachaHistoryStats([makeEntry()], new Map([['GL:test', banner]]));

    expect(stats.halfPity?.points).toEqual([
      { value: 0, probability: 0.5 },
      { value: 1, probability: 0.5 },
    ]);
    expect(stats.halfPity?.topPercentMin).toBe(0.1);
    expect(stats.halfPity?.topPercentMax).toBe(50);
  });

  it('counts selected target students once for the cumulative goal comparison', () => {
    const stats = calculateGachaHistoryStats([makeEntry()], new Map([['GL:test', banner]]));
    expect(stats.goalCount).toBe(1);
    expect(stats.goals?.actual).toBe(100);
    expect(stats.goals?.actualPointValue).toBe(100);
    expect(stats.goals?.pointWidth).toBe(10);
    expect(stats.goals?.median).toBeTypeOf('number');
  });

  it('simulates the normal and limited pickups on independent charge counters for a concurrent banner', () => {
    // Banner runs a limited pickup (id 1) and a normal pickup (id 2) at once; both counters start at 199,
    // so each pity is one pull away. A shared single counter would reset after the first and need ~199
    // more for the second — this asserts the two are independent.
    const mixedBanner: BannerPeriod = {
      ...banner,
      isLimitedBanner: true,
      pickupStudents: [
        { id: 1, name: 'Limited', isLimited: true, isFes: false, isRerun: false, isRecall: false },
        { id: 2, name: 'Standard', isLimited: false, isFes: false, isRerun: false, isRecall: false },
      ],
    };
    const entry: GachaHistoryEntry = {
      id: 'entry',
      bannerId: 'GL:test',
      server: 'GL',
      date: '2026-01-01',
      pullCount: 20,
      initialCharge: 199, // normal counter
      initialChargeLimited: 199, // limited counter
      results: [
        { id: 'n', studentId: 2, isFirstAcquisition: true, isPickup: true, countTowardGoal: true, source: 'hard_pity' },
        { id: 'l', studentId: 1, isFirstAcquisition: true, isPickup: true, countTowardGoal: true, source: 'hard_pity' },
      ],
    };
    const stats = calculateGachaHistoryStats([entry], new Map([['GL:test', mixedBanner]]));
    expect(stats.goalCount).toBe(2);
    // Both pities are 1 pull away on their own counter → one 10-pull batch each, far below the ~200 a
    // shared counter would produce.
    expect(stats.goals?.expected).toBe(20);
  });

  it('simulates in 10-pull batches when the recorded count is a multiple of 10', () => {
    // Starting charge 25 → hard pity lands on pull 175, which is recorded as 180 in 10-pull batches.
    const entry: GachaHistoryEntry = {
      id: 'batch',
      bannerId: 'GL:test',
      server: 'GL',
      date: '2026-01-01',
      pullCount: 180,
      initialCharge: 25,
      results: [{ id: 'g', studentId: 1, isFirstAcquisition: true, isPickup: true, countTowardGoal: true, source: 'hard_pity' }],
    };
    // Typing the same 180 into the goal pull count must not change the result.
    for (const record of [entry, { ...entry, pullCount: 200, goalPullCount: 180 }]) {
      const goals = calculateGachaHistoryStats([record], new Map([['GL:test', banner]]), 10_000).goals;
      // Some runs also end at hard pity, so 180 is not worse than every simulated run.
      expect(goals?.topPercentMin).toBeGreaterThan(75);
      expect(goals?.topPercentMin).toBeLessThan(95);
      expect(goals?.topPercentMax).toBeGreaterThan(99);
    }
  });

  it('meets every goal by point exchange at the latest on a legacy banner', () => {
    const entry: GachaHistoryEntry = {
      ...makeEntry(),
      pullCount: 200,
      results: [{ id: 'g', studentId: 1, isFirstAcquisition: true, isPickup: true, countTowardGoal: true, source: 'point_exchange' }],
    };
    const goals = calculateGachaHistoryStats([entry], new Map([['GL:test', { ...banner, useChargeSystem: false }]]), 10_000).goals;
    expect(goals?.points.at(-1)?.value).toBe(200);
    // 0.993^190 of the runs reach the exchange.
    expect(goals?.topPercentMin).toBeGreaterThan(71);
    expect(goals?.topPercentMin).toBeLessThan(76);
    expect(goals?.topPercentMax).toBe(99.9);
  });

  it('ends only the last target on the exact pull', () => {
    // Both counters are one pull away from hard pity: a full batch for the first target, one pull for the second.
    const mixedBanner: BannerPeriod = { ...banner, pickupStudents: [banner.pickupStudents[0], { ...banner.pickupStudents[0], id: 2, isLimited: false }] };
    const entry: GachaHistoryEntry = {
      ...makeEntry(),
      pullCount: 20,
      goalPullCount: 11,
      initialCharge: 199,
      initialChargeLimited: 199,
      results: [1, 2].map((studentId) => ({ id: `r${studentId}`, studentId, isFirstAcquisition: true, isPickup: true, countTowardGoal: true, source: 'hard_pity' as const })),
    };
    expect(calculateGachaHistoryStats([entry], new Map([['GL:test', mixedBanner]]), 1_000).goals?.expected).toBe(11);
  });

  describe('charge carried between records', () => {
    // Both records are one pull away from hard pity as recorded, so starting from the recorded charge takes one batch.
    const record = (id: string, date: string, extra: Partial<GachaHistoryEntry> = {}): GachaHistoryEntry => ({
      id,
      bannerId: 'GL:test',
      server: 'GL',
      date,
      pullCount: 10,
      initialCharge: 199,
      results: [{ id: 'g', studentId: 1, isFirstAcquisition: true, isPickup: true, countTowardGoal: true, source: 'hard_pity' }],
      ...extra,
    });
    const expectedPulls = (entries: GachaHistoryEntry[]) =>
      calculateGachaHistoryStats(
        entries,
        new Map([
          ['GL:test', banner],
          ['JP:test', banner],
          ['GL:normal', { ...banner, pickupStudents: [{ ...banner.pickupStudents[0], isLimited: false }] }],
        ]),
        10_000,
      ).goals?.expected;

    it('uses the recorded charge for the first record only and carries on from the simulated charge', () => {
      // Listed newest first: the date decides which record is the first. The second one starts from the 9 pulls
      // left in the first batch (or fewer), not from 199, and takes about 90 pulls.
      const expected = expectedPulls([record('b', '2026-01-02', { initialCharge: 199 }), record('a', '2026-01-01')]);
      expect(expected).toBeGreaterThan(95);
      expect(expected).toBeLessThan(105);
    });

    it('keeps normal, limited and each server on their own counters', () => {
      expect(expectedPulls([record('a', '2026-01-01'), record('b', '2026-01-02', { bannerId: 'JP:test', server: 'JP' }), record('c', '2026-01-03', { bannerId: 'GL:normal' })])).toBe(30);
    });

    it('starts from the recorded charge again after pulls the statistics leave out', () => {
      const failed = record('failed', '2026-01-02', { pullCount: 190, results: [] });
      expect(expectedPulls([record('a', '2026-01-01'), failed, record('b', '2026-01-03')])).toBe(20);
      expect(expectedPulls([record('a', '2026-01-01', { pullCount: 200, goalPullCount: 10 }), record('b', '2026-01-03')])).toBe(20);
    });
  });

  it('simulates pull by pull when the recorded count is an exact pull number', () => {
    const entry: GachaHistoryEntry = {
      id: 'exact',
      bannerId: 'GL:test',
      server: 'GL',
      date: '2026-01-01',
      pullCount: 180,
      goalPullCount: 175,
      initialCharge: 25,
      results: [{ id: 'g', studentId: 1, isFirstAcquisition: true, isPickup: true, countTowardGoal: true, source: 'hard_pity' }],
    };
    const goals = calculateGachaHistoryStats([entry], new Map([['GL:test', banner]]), 10_000).goals;
    expect(goals?.actual).toBe(175);
    expect(goals?.topPercentMin).toBeGreaterThan(75);
  });
});

describe('calculateGachaHistoryStatsByBanner', () => {
  it('combines multiple records from the same banner', () => {
    const first = makeEntry();
    const second = { ...makeEntry(), id: 'entry-2', date: '2026-01-02' };
    const result = calculateGachaHistoryStatsByBanner([first, second], new Map([['GL:test', banner]]), 100);

    expect(result).toHaveLength(1);
    expect(result[0]?.bannerId).toBe('GL:test');
    expect(result[0]?.stats.eligiblePulls).toBe(198);
    expect(result[0]?.stats.normalThreeStars).toBe(2);
    expect(result[0]?.stats.halfPityCount).toBe(2);
    expect(result[0]?.stats.goalCount).toBe(2);
  });

  it('keeps banners separate, sorts them chronologically, and skips unknown banners', () => {
    const earlierBanner = { ...banner, id: 'earlier', startTime: '2025-12-01 11:00' };
    const entries = [makeEntry(), { ...makeEntry(), id: 'earlier-entry', bannerId: 'JP:earlier', server: 'JP' as const }, { ...makeEntry(), id: 'unknown-entry', bannerId: 'GL:unknown' }];
    const result = calculateGachaHistoryStatsByBanner(
      entries,
      new Map([
        ['GL:test', banner],
        ['JP:earlier', earlierBanner],
      ]),
      100,
    );

    expect(result.map((item) => item.bannerId)).toEqual(['JP:earlier', 'GL:test']);
  });
});

describe('gacha history simulation count', () => {
  it('auto-runs only valid counts below the default', () => {
    expect(shouldAutoRunGachaHistorySimulation(9_999)).toBe(true);
    expect(shouldAutoRunGachaHistorySimulation(10_000)).toBe(false);
    expect(shouldAutoRunGachaHistorySimulation(500_000)).toBe(false);
    expect(shouldAutoRunGachaHistorySimulation(99)).toBe(false);
  });

  it('accepts integer simulation counts from 100 to 10,000,000', () => {
    expect(isValidGachaHistorySimulationCount(100)).toBe(true);
    expect(isValidGachaHistorySimulationCount(10_000_000)).toBe(true);
    expect(isValidGachaHistorySimulationCount(10_000_001)).toBe(false);
    expect(isValidGachaHistorySimulationCount(100.5)).toBe(false);
  });
});

describe('calculateTopRecruitedStudentGroups', () => {
  it('counts every recorded acquisition in all mode', () => {
    expect(calculateTopRecruitedStudentGroups([makeEntry()], 'all')).toEqual([{ studentIds: [1], count: 2 }]);
  });

  it('excludes students recruited only once', () => {
    expect(calculateTopRecruitedStudentGroups([makeEntry()], 'normal')).toEqual([]);
  });

  it('returns every student in the top three distinct count groups', () => {
    const tiedEntry = makeEntry();
    tiedEntry.results = [
      ...Array.from({ length: 4 }, (_, index) => ({ id: `a-${index}`, studentId: 4, isFirstAcquisition: false, isPickup: false, countTowardGoal: false, source: 'normal' as const })),
      ...Array.from({ length: 4 }, (_, index) => ({ id: `b-${index}`, studentId: 2, isFirstAcquisition: false, isPickup: false, countTowardGoal: false, source: 'normal' as const })),
      ...Array.from({ length: 3 }, (_, index) => ({ id: `c-${index}`, studentId: 6, isFirstAcquisition: false, isPickup: false, countTowardGoal: false, source: 'normal' as const })),
      ...Array.from({ length: 2 }, (_, index) => ({ id: `d-${index}`, studentId: 8, isFirstAcquisition: false, isPickup: false, countTowardGoal: false, source: 'normal' as const })),
      ...Array.from({ length: 2 }, (_, index) => ({ id: `e-${index}`, studentId: 7, isFirstAcquisition: false, isPickup: false, countTowardGoal: false, source: 'normal' as const })),
      { id: 'single', studentId: 1, isFirstAcquisition: false, isPickup: false, countTowardGoal: false, source: 'normal' },
    ];

    expect(calculateTopRecruitedStudentGroups([tiedEntry], 'all')).toEqual([
      { studentIds: [2, 4], count: 4 },
      { studentIds: [6], count: 3 },
      { studentIds: [7, 8], count: 2 },
    ]);
    expect(calculateTopRecruitedStudentGroups([], 'all')).toEqual([]);
  });
});
