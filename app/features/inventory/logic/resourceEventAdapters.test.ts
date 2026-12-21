import { describe, it, expect } from 'vitest';
import { eventsFromRaidRewards } from '~/features/inventory/logic/resourceEventAdapters';
import { DEFAULT_RAID_CONFIG, type RaidModeSettings } from '~/data/raidCoinData';
import type { ScheduleItemV2 } from '~/utils/calender.data.v2';

const settings: RaidModeSettings = {
  raidGlobalConfig: { ...DEFAULT_RAID_CONFIG, killDifficulty: 'Insane' },
  eraidGlobalConfig: null,
  raidDetailConfigs: {},
  jfdDefaultDailyCoins: 80,
  jfdPerPeriodCoins: { 'jfd-31': 140 },
};
const jfd = (season: number): ScheduleItemV2 => ({ id: `jfd-${season}`, type: 'jointFiringDrill', season, startTime: '2026-12-08T11:00:00+09:00', endTime: '2026-12-15T03:59:00+09:00' });
const raid: ScheduleItemV2 = { id: 'raid-95', type: 'raid', season: 95, startTime: '2026-12-01T11:00:00+09:00', endTime: '2026-12-08T03:59:00+09:00' };

describe('eventsFromRaidRewards', () => {
  it('pays a Joint Firing Drill season once on its last day, 21 runs of the chosen coins', () => {
    const events = eventsFromRaidRewards([jfd(30), jfd(31)], settings, '2026-12-01', (item) => item.id);
    expect(events.map((event) => [event.itemKey, event.delta, event.date])).toEqual([
      ['Item_60', 1680, '2026-12-15'],
      ['Item_60', 2940, '2026-12-15'],
    ]);
  });

  it('pays raid coins at the season end and skips modes left unplanned', () => {
    const events = eventsFromRaidRewards([raid, { ...raid, id: 'eraid-20', type: 'eraid' }], settings, '2026-12-01', (item) => item.id);
    expect(events.map((event) => [event.itemKey, event.delta])).toEqual([
      // Insane clears reach about 504M, past the 360M and 400M coin milestones (+500).
      ['Item_7', 3815],
      ['Item_9', 1010],
      ['Item_23', 135],
    ]);
  });

  it('leaves out seasons that ended before the start date', () => {
    expect(eventsFromRaidRewards([raid], settings, '2026-12-09', (item) => item.id)).toEqual([]);
  });
});

describe('eventsFromRaidRewards with the current moment', () => {
  it('skips a season that ended earlier today', () => {
    const ended: ScheduleItemV2 = { id: 'raid-94', type: 'raid', season: 94, startTime: '2026-11-24T11:00:00+09:00', endTime: '2026-12-01T03:59:00+09:00' };
    expect(eventsFromRaidRewards([ended], settings, '2026-12-01', (item) => item.id, Date.parse('2026-12-01T04:15:00+09:00'))).toEqual([]);
    expect(eventsFromRaidRewards([ended], settings, '2026-12-01', (item) => item.id, Date.parse('2026-12-01T03:00:00+09:00'))).toHaveLength(3);
  });
});
