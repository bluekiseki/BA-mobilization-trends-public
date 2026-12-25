import { describe, expect, it } from 'vitest';
import { buildPastTimeline, sumTimelineIncome, type ResourceSnapshot } from './resourceTimeline';

const snapshots: ResourceSnapshot[] = [
  { date: '2026-01-01', inventory: { Item_2: 1 } },
  { date: '2026-01-02', inventory: { Item_1: 10, Item_2: 1 } },
  { date: '2026-01-03', inventory: { Item_1: 10, Item_2: 5 } },
  { date: '2026-01-04', inventory: { Item_1: 25, Item_2: 5 } },
  { date: '2026-01-04', inventory: { Item_1: 30, Item_2: 5 } },
];

describe('buildPastTimeline', () => {
  it('joins the entered days with straight lines, from the first entry to the owned amount', () => {
    expect(buildPastTimeline(snapshots, 'Item_1', '2026-01-06', 30, 10)).toEqual([
      { date: '2026-01-02', amount: 10, entered: true },
      { date: '2026-01-03', amount: 20, entered: false },
      { date: '2026-01-04', amount: 30, entered: true },
      { date: '2026-01-05', amount: 20, entered: false },
      { date: '2026-01-06', amount: 10, entered: true },
    ]);
  });

  it('starts a window between two entries on the line', () => {
    expect(buildPastTimeline(snapshots, 'Item_1', '2026-01-06', 1, 10)).toEqual([
      { date: '2026-01-05', amount: 20, entered: false },
      { date: '2026-01-06', amount: 10, entered: true },
    ]);
  });

  it('is empty without an entry before today', () => {
    expect(buildPastTimeline(snapshots, 'Item_1', '2026-01-02', 30, 10)).toEqual([]);
    expect(buildPastTimeline(snapshots, 'Item_3', '2026-01-06', 30, 0)).toEqual([]);
  });
});

describe('sumTimelineIncome', () => {
  it('adds up the gains through the last date, without what is spent', () => {
    const annotations = {
      '2026-01-02': [
        { label: 'event', delta: 10 },
        { label: 'growth', delta: -30 },
      ],
      '2026-01-05': [{ label: 'shop', delta: 2.5 }],
      '2026-01-06': [{ label: 'event', delta: 100 }],
    };
    expect(sumTimelineIncome(annotations, '2026-01-05')).toBe(12.5);
  });
});
