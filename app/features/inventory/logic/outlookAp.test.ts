import { expect, it } from 'vitest';
import { allocateAutoEventAp, buildOutlookApDays, eventRefillRange, plannedEventApRemaining, remainingEventDays, savedPlanAp } from './outlookAp';
import type { ScheduleItemV2 } from '~/utils/calender.data.v2';
import { contentTodayGmt9Date, scheduleMs } from './plannerDate';
import { DEFAULT_AUTO_INCOME_AP } from '~/store/planner/useAutoEventIncomeStore';
import { computeAutoIncome } from '~/features/event-planner/logic/eventAutoIncome';
import type { EventData } from '~/types/plannerData';
import { runApLedger } from './supplyOutlook';

it('gives overlapping estimates only the daily AP left after saved plans, using each week’s refills', () => {
  const first = '2026-12-07';
  const second = '2026-12-08';
  const daily = buildOutlookApDays(first, second, 'kr', DEFAULT_AUTO_INCOME_AP, { [second]: { gemRefills: 0 } });
  const withoutOverride = buildOutlookApDays(first, second, 'kr', DEFAULT_AUTO_INCOME_AP, {});
  expect(daily[second].supply).toBe(withoutOverride[second].supply - 360);
  const [a, b] = allocateAutoEventAp([{ days: [first, second] }, { days: [second] }], daily, [{ days: [second], ap: 100 }]);
  expect(a[first]).toBe(daily[first].supply);
  expect(a[second] + b[second] + 100).toBe(daily[second].supply);
});

it('takes an event’s refills from the outlook weeks it runs in', () => {
  // KR weeks start on Tuesday: 12-07 (Mon) ends one week, 12-08 starts the next.
  const item: ScheduleItemV2 = { id: 'e', type: 'event', startTime: '2026-12-06T11:00', endTime: '2026-12-09T11:00' };
  const range = eventRefillRange(item, '2026-12-06', 'kr', DEFAULT_AUTO_INCOME_AP, { '2026-12-08': { gemRefills: 0, pvpRefills: 2 } });
  expect(range).toEqual({ gemRefills: [0, 3], pvpRefills: [0, 2] });
  expect(eventRefillRange(item, '2026-12-06', 'kr', DEFAULT_AUTO_INCOME_AP, {})).toEqual({ gemRefills: [3, 3], pvpRefills: [0, 0] });
});

it('keeps saved-plan shortages visible', () => {
  const date = '2026-12-08';
  const daily = buildOutlookApDays(date, date, 'kr', DEFAULT_AUTO_INCOME_AP, {});
  const { supply } = daily[date];
  const plannedAp = supply + 977;
  const [allocation] = allocateAutoEventAp([{ days: [date] }], daily, [{ days: [date], ap: plannedAp }]);
  expect(allocation[date]).toBe(0);
  const [ledger] = runApLedger([{ supply, eventAp: plannedAp, dest: 'normal' }]);
  expect(ledger.balance).toBe(-977);
});

it('counts only the AP after the current time, and stops spending on an event when it closes', () => {
  const now = scheduleMs('2026-12-08T23:00');
  const today = contentTodayGmt9Date(now);
  const tomorrow = '2026-12-09';
  const whole = buildOutlookApDays(today, tomorrow, 'kr', DEFAULT_AUTO_INCOME_AP, {});
  const remaining = buildOutlookApDays(today, tomorrow, 'kr', DEFAULT_AUTO_INCOME_AP, {}, now);
  expect(remaining[today].supply).toBe(whole[today].supply / 2);
  expect(remaining[tomorrow].supply).toBe(whole[tomorrow].supply);

  const item: ScheduleItemV2 = { id: 'event-1', type: 'event', startTime: '2026-12-08T11:00', endTime: '2026-12-09T03:00' };
  const [early, full] = allocateAutoEventAp([{ days: remainingEventDays(item, today), closes: scheduleMs(item.endTime) }, { days: [today] }], remaining);
  expect(early[today]).toBeCloseTo(remaining[today].supply / 6);
  expect(early[today] + full[today]).toBeCloseTo(remaining[today].supply);
  expect(plannedEventApRemaining(item, today, 160, now)).toBe(40);
});

it('buys only the shop rewards the shared AP can fund in either strategy', () => {
  const event: EventData = {
    season: { Name: '', EventContentOpenTime: '', EventContentCloseTime: '', ExtensionTime: '', EventContentTypeStr: [] },
    icons: { Item: {}, Equipment: {}, Currency: {} },
    stage: {
      stage: [
        {
          Id: 1,
          Name: 'EVENT_999_Normal_MainGround_Stage01',
          StageEnterCostAmount: 10,
          EventContentStageReward: [{ RewardId: 999, RewardAmount: 1, RewardTagStr: 'Event', RewardParcelTypeStr: 'Item', RewardProb: 10000 }],
          RecommandLevel: 1,
          BattleDuration: 1,
        },
      ],
    },
    shop: {
      '1': [
        {
          Id: 1,
          PurchaseCountLimit: 20,
          LocalizeEtc: { NameEn: '', NameKr: '', NameJp: '', NameTw: '', DescriptionEn: '', DescriptionKr: '', DescriptionJp: '', DescriptionTw: '' },
          Goods: [{ ConsumeParcelId: [999], ConsumeParcelAmount: [1], ConsumeParcelTypeStr: ['Item'], ParcelId: [3012], ParcelAmount: [1], ParcelTypeStr: ['Item'] }],
        },
      ],
    },
  };
  for (const strategy of ['fixedOnly', 'repeat'] as const) {
    const result = computeAutoIncome(event, null, {
      eventId: 999,
      window: { open: '2026-12-08 11:00', close: '2026-12-09 10:59' },
      settings: { strategy, targetKey: 'Item_3012', shopTypes: null, highAreaFirst: false },
      bonusStudentIds: [],
      ap: DEFAULT_AUTO_INCOME_AP,
      apBudget: 50,
    });
    expect(result.apUsed).toBeCloseTo(50);
    expect(result.totals.Item_3012).toBeCloseTo(5);
  }
});

it('takes the scrimmage runs out of the outlook AP supply', () => {
  const day = '2026-12-09';
  const base = buildOutlookApDays(day, day, 'kr', DEFAULT_AUTO_INCOME_AP, {});
  const withRuns = buildOutlookApDays(day, day, 'kr', { ...DEFAULT_AUTO_INCOME_AP, exchangeRuns: 6, exchangeCost: 15 }, {});
  expect(base[day].supply - withRuns[day].supply).toBe(90);
});

it('leaves today’s scrimmage AP alone once its content day has begun, as they run at 11:00 KST', () => {
  const [today, tomorrow] = ['2026-12-09', '2026-12-10'];
  // 2026-12-09 15:00 KST: today's runs are done; tomorrow's still take their AP.
  const now = Date.parse('2026-12-09T06:00:00Z');
  const runs = { ...DEFAULT_AUTO_INCOME_AP, exchangeRuns: 6, exchangeCost: 15 };
  const base = buildOutlookApDays(today, tomorrow, 'kr', DEFAULT_AUTO_INCOME_AP, {}, now);
  const withRuns = buildOutlookApDays(today, tomorrow, 'kr', runs, {}, now);
  expect(base[today].supply - withRuns[today].supply).toBeCloseTo(0);
  expect(base[tomorrow].supply - withRuns[tomorrow].supply).toBe(90);
});

it('reads a saved plan’s AP from apUsed, falling back to older totals and then to zero', () => {
  const spent = { Currency_5: { amount: 80 } };
  expect(savedPlanAp({ apUsed: 120, spent })).toBe(120);
  expect(savedPlanAp({ apUsed: 0, spent })).toBe(0);
  expect(savedPlanAp({ spent })).toBe(80);
  expect(savedPlanAp({ spent: {} })).toBe(0);
  expect(savedPlanAp(undefined)).toBe(0);
});

it('takes a saved plan’s AP out of the weeks it runs in before farming', () => {
  const item: ScheduleItemV2 = { id: 'e', type: 'event', startTime: '2026-12-07T11:00', endTime: '2026-12-09T11:00' };
  const today = '2026-12-07';
  const days = remainingEventDays(item, today);
  const supply = Object.fromEntries(Object.entries(buildOutlookApDays(today, days[days.length - 1], 'kr', DEFAULT_AUTO_INCOME_AP, {})).map(([day, { supply }]) => [day, supply]));
  const total = days.reduce((sum, day) => sum + supply[day], 0);
  const withoutPlan = runApLedger([{ supply: total, eventAp: 0, dest: 'hard' }]);
  const plannedAp = plannedEventApRemaining(item, today, savedPlanAp({ apUsed: 300, spent: {} }));
  const withPlan = runApLedger([{ supply: total, eventAp: plannedAp, dest: 'hard' }]);
  expect(plannedAp).toBeGreaterThan(0);
  expect(withoutPlan[0].farmAp).toBe(total);
  expect(withPlan[0].farmAp).toBe(total - plannedAp);
});
