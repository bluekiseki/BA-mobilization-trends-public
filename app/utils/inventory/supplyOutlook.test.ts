// Weekly supply outlook on the real campaign data and item catalog, fetched from the CDN once.
import { describe, it, expect, vi } from 'vitest';
import { cdn } from '~/utils/cdn';
import type { CampaignData, IconInfos } from '~/types/plannerData';
import { buildWeeks, campaignMultiplierByDate, farmLeftoverAp, hardStageOffers, pvpRefillCoins, runApLedger, spreadEventAp, type FarmContext, type RelayFarm } from './supplyOutlook';
import { TACTICAL_RELAY_STAGES } from '~/data/tacticalRelayDrops';
import { stagesOn } from '~/utils/dungeonFarming';

vi.hoisted(() => vi.stubEnv('VITE_USE_CDN', 'true'));

const [campaigns, icons] = (await Promise.all([fetch(cdn('/w/kr/campaigns.json')).then((r) => r.json()), fetch(cdn('/ew/icon_info.json')).then((r) => r.json())])) as [CampaignData, IconInfos];
const ctx = (multipliers: Partial<FarmContext['multipliers']> = {}): FarmContext => ({ campaigns, icons, multipliers: { Normal: {}, Hard: {}, Commission: {}, ...multipliers } });
const day = { '2026-12-01': 1000 };

describe('buildWeeks', () => {
  it('starts every week on the maintenance weekday and covers both ends', () => {
    // 2026-11-28 is a Saturday; KR weeks start on Tuesday.
    const weeks = buildWeeks('2026-11-28', '2026-12-08', 2);
    expect(weeks.map((week) => week.start)).toEqual(['2026-11-24', '2026-12-01', '2026-12-08']);
    expect(weeks[0].days).toHaveLength(7);
    expect(weeks[0].end).toBe('2026-11-30');
  });
});

describe('runApLedger', () => {
  it('carries an event shortfall into the next week before farming again', () => {
    const ledger = runApLedger([
      { supply: 10000, eventAp: 14000, dest: 'normal' },
      { supply: 10000, eventAp: 0, dest: 'normal' },
      { supply: 10000, eventAp: 0, dest: 'none' },
    ]);
    expect(ledger.map((week) => week.farmAp)).toEqual([0, 6000, 0]);
    expect(ledger.map((week) => week.balance)).toEqual([-4000, 0, 0]);
  });

  it("drops a 'none' week's surplus instead of carrying it", () => {
    const ledger = runApLedger([
      { supply: 10000, eventAp: 0, dest: 'none' },
      { supply: 10000, eventAp: 0, dest: 'normal' },
    ]);
    expect(ledger.map((week) => week.unused)).toEqual([10000, 0]);
    expect(ledger.map((week) => week.farmAp)).toEqual([0, 10000]);
  });
});

describe('farmLeftoverAp', () => {
  it('farms the chosen Normal chapters and doubles the drops on 2x days', () => {
    const single = farmLeftoverAp('normal', day, ctx());
    const doubled = farmLeftoverAp('normal', day, ctx({ Normal: { '2026-12-01': 2 } }));
    expect(single.apUsed).toBe(1000);
    const keys = Object.keys(single.drops);
    expect(keys.some((key) => key.startsWith('Equipment_'))).toBe(true);
    for (const key of keys) expect(doubled.drops[key]).toBeCloseTo(single.drops[key] * 2);
  });

  it('clears every Hard stage three times a day and sends the rest to Normal', () => {
    const result = farmLeftoverAp('hard', { '2026-12-01': 100000 }, ctx());
    const hardStages = Object.values(campaigns).filter((stage) => stage.Type === 'Hard');
    const hardCap = hardStages.reduce((sum, stage) => sum + stage.AP * 3, 0);
    expect(result.apByDest).toEqual({ hard: hardCap, normal: 100000 - hardCap });
    expect(result.apUsed).toBe(100000);
    const small = farmLeftoverAp('hard', { '2026-12-01': 60 }, ctx());
    expect(small.apByDest).toEqual({ hard: 60 });
  });

  it('leaves the Hard clears the daily AP settings already spend', () => {
    const hardStages = Object.values(campaigns).filter((stage) => stage.Type === 'Hard');
    const hardCap = hardStages.reduce((sum, stage) => sum + stage.AP * 3, 0);
    const result = farmLeftoverAp('hard', { '2026-12-01': 100000 }, { ...ctx(), routineHardAp: 180 });
    expect(result.apByDest?.hard).toBe(hardCap - 180);
  });

  it('leaves the clears a stage farming plan takes, and the optional Hard range leaves out what it farms', () => {
    const date = '2026-12-01';
    const [stageId, stage] = Object.entries(campaigns).find(([, candidate]) => candidate.Type === 'Hard') ?? [];
    if (!stageId || !stage) throw new Error('no Hard stage');
    const plans = { [`kr:${stageId}`]: { dailyRuns: { [date]: 2 } } };
    const plannedRuns = (id: string, day: string) => (id === stageId ? (plans[`kr:${id}`].dailyRuns[day as typeof date] ?? 0) : 0);
    const farmed = farmLeftoverAp('hard', { [date]: 100000 }, { ...ctx(), plannedHardRuns: plannedRuns });
    expect(farmed.hardRuns?.[date]?.[stageId]).toBe(1);
    const free = farmLeftoverAp('hard', { [date]: 100000 }, ctx());
    expect(free.apByDest?.hard).toBe((farmed.apByDest?.hard ?? 0) + 2 * stage.AP);
    // Every clear of the day is now counted (2 planned + 1 farmed), so no Hard stage offers more that day.
    expect(hardStageOffers(campaigns, plans, 'kr', date, date, () => true, farmed.hardRuns)).toEqual([]);
    expect(hardStageOffers(campaigns, plans, 'kr', date, date, () => true).length).toBeGreaterThan(0);
  });

  it('turns Commission AP into credits or reports', () => {
    expect(farmLeftoverAp('credit', day, ctx()).drops.Currency_1).toBeGreaterThan(0);
    const reports = farmLeftoverAp('report', day, ctx({ Commission: { '2026-12-01': 2 } })).drops;
    expect(Object.keys(reports).sort()).toEqual(['Item_11', 'Item_12', 'Item_13']);
  });

  it("'auto' sends a day's AP to the boosted campaign first and the rest to Normal", () => {
    const day = { '2026-12-01': 1000 };
    const boosted = farmLeftoverAp('auto', day, ctx({ Commission: { '2026-12-01': 2 } }));
    expect(boosted.apByDest).toEqual({ report: 1000 });
    expect(boosted.drops.Item_13).toBeGreaterThan(0);
    expect(farmLeftoverAp('auto', day, ctx()).apByDest).toEqual({ normal: 1000 });
    // Hard takes three clears a stage; the AP beyond that falls through to Normal.
    const hard = farmLeftoverAp('auto', { '2026-12-01': 100000 }, ctx({ Hard: { '2026-12-01': 2 } }));
    expect(hard.apByDest?.hard).toBeGreaterThan(0);
    expect((hard.apByDest?.hard ?? 0) + (hard.apByDest?.normal ?? 0)).toBe(100000);
  });
});

describe('campaignMultiplierByDate', () => {
  it('covers the game days of a period that ends at 03:59', () => {
    const items = [{ id: 'c', type: 'campaign', startTime: '2026-12-01T04:00:00+09:00', endTime: '2026-12-08T03:59:59+09:00', details: { campaignType: 'Normal', multiplier: 2 } }];
    const byDate = campaignMultiplierByDate(items, 'Normal');
    expect(Object.keys(byDate)).toHaveLength(7);
    expect(campaignMultiplierByDate(items, 'Hard')).toEqual({});
  });

  it('reads times without an offset as KST', () => {
    const items = [{ id: 'c', type: 'campaign', startTime: '2026-12-01 04:00:00', endTime: '2026-12-08 03:59:59', details: { campaignType: 'Normal', multiplier: 2 } }];
    expect(Object.keys(campaignMultiplierByDate(items, 'Normal'))).toEqual(Array.from({ length: 7 }, (_, i) => `2026-12-0${i + 1}`));
  });
});

describe('pvpRefillCoins', () => {
  it('charges 45 for the first pack and 65 for each after', () => {
    expect([0, 1, 2, 4].map(pvpRefillCoins)).toEqual([0, 45, 110, 240]);
  });
});

describe('spreadEventAp', () => {
  it("draws an event spanning two weeks in step with each day's supply, so neither week runs short alone", () => {
    // 4 days at 1,000 AP and 3 at 400: an even split would ask 800 a day and leave the lean days short.
    const supplyByDay = { '2026-12-26': 1000, '2026-12-27': 1000, '2026-12-28': 1000, '2026-12-29': 1000, '2026-12-30': 400, '2026-12-31': 400, '2027-01-01': 400 };
    const days = Object.keys(supplyByDay);
    const spread = spreadEventAp(5200, days, supplyByDay);
    for (const day of days) expect(spread[day]).toBeLessThanOrEqual(supplyByDay[day as keyof typeof supplyByDay]);
    expect(Object.values(spread).reduce((sum, value) => sum + value, 0)).toBeCloseTo(5200, 6);
    const ledger = runApLedger([
      { supply: 3000, eventAp: spread['2026-12-26'] + spread['2026-12-27'] + spread['2026-12-28'], dest: 'normal' },
      { supply: 2200, eventAp: spread['2026-12-29'] + spread['2026-12-30'] + spread['2026-12-31'] + spread['2027-01-01'], dest: 'normal' },
    ]);
    expect(ledger.every((week) => week.available >= -1e-6)).toBe(true);
  });

  it('splits evenly when the days give no AP', () => {
    expect(spreadEventAp(300, ['2026-12-01', '2026-12-02', '2026-12-03'], {})).toEqual({ '2026-12-01': 100, '2026-12-02': 100, '2026-12-03': 100 });
  });
});

describe('Virtual Aptitude Test farming', () => {
  const relay = (patch: Partial<RelayFarm> = {}): RelayFarm => ({
    from: '',
    stages: stagesOn([{ from: '', stages: TACTICAL_RELAY_STAGES }], '2026-12-01', 3),
    mode: 'even',
    first: true,
    shortage: {},
    ...patch,
  });
  const both = { Normal: { '2026-12-01': 2 }, TacticalRelay: { '2026-12-01': 2 } };

  it('goes before or after a Normal boost of the same size as set', () => {
    expect(farmLeftoverAp('auto', day, { ...ctx(both), relay: relay() }).apByDest).toEqual({ relay: 1000 });
    expect(farmLeftoverAp('auto', day, { ...ctx(both), relay: relay({ first: false }) }).apByDest).toEqual({ normal: 1000 });
    expect(farmLeftoverAp('auto', day, { ...ctx(both), relay: relay({ mode: 'off' }) }).apByDest).toEqual({ normal: 1000 });
  });

  it('runs the color the goals lack and doubles its drops', () => {
    const { drops, relayDrops } = farmLeftoverAp('auto', day, { ...ctx(both), relay: relay({ mode: 'shortage', shortage: { Item_10010002: 5000 } }) });
    expect(relayDrops?.Item_10010002).toBeCloseTo((1000 / 20) * 10.97 * 2);
    expect(relayDrops?.Item_10010001).toBeUndefined();
    expect(drops).toEqual({});
  });

  it('leaves the days before it opens to Normal', () => {
    expect(farmLeftoverAp('relay', day, { ...ctx(), relay: relay({ from: '2027-04-06' }) }).apByDest).toEqual({ relay: 0, normal: 1000 });
  });
});
