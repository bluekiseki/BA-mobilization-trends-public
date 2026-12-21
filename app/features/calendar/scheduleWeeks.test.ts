import { describe, expect, it } from 'vitest';
import { groupByWeek, weekOffsetOf, weekStartMs } from './scheduleWeeks';

const kst = (time: string) => Date.parse(`${time}+09:00`);

describe('weekStartMs', () => {
  // 2026-12-01 is a Tuesday, 2026-12-02 a Wednesday
  it('starts KR weeks on Tuesday 04:00 KST', () => {
    expect(weekStartMs(kst('2026-12-04T12:00:00'), 'kr')).toBe(kst('2026-12-01T04:00:00'));
    expect(weekStartMs(kst('2026-12-01T04:00:00'), 'kr')).toBe(kst('2026-12-01T04:00:00'));
    expect(weekStartMs(kst('2026-12-01T03:59:00'), 'kr')).toBe(kst('2026-11-24T04:00:00'));
  });

  it('starts JP weeks on Wednesday 04:00 KST', () => {
    expect(weekStartMs(kst('2026-12-04T12:00:00'), 'jp')).toBe(kst('2026-12-02T04:00:00'));
    expect(weekStartMs(kst('2026-12-01T23:00:00'), 'jp')).toBe(kst('2026-11-25T04:00:00'));
  });
});

describe('weekOffsetOf', () => {
  it('counts weeks from the current one, across a year boundary', () => {
    const now = kst('2026-12-04T12:00:00');
    expect(weekOffsetOf(now, now, 'kr')).toBe(0);
    expect(weekOffsetOf(kst('2027-01-01T12:00:00'), now, 'kr')).toBe(4);
    expect(weekOffsetOf(kst('2026-11-01T12:00:00'), now, 'kr')).toBe(-5);
  });
});

describe('groupByWeek', () => {
  const now = kst('2026-12-04T12:00:00');
  const item = (id: string, start: string, end: string) => ({ id, start: kst(start), end: kst(end) });
  const range = (x: { start: number; end: number }) => x;

  it('puts ended items in their start week, running ones in the current week and counts later weeks', () => {
    const items = [
      item('next', '2026-12-08T11:00:00', '2026-12-15T04:00:00'),
      item('ended', '2026-11-20T11:00:00', '2026-12-01T04:00:00'),
      item('running', '2026-11-24T11:00:00', '2026-12-08T04:00:00'),
      item('thisWeek', '2026-12-03T11:00:00', '2026-12-05T04:00:00'),
      item('plusTwo', '2026-12-15T04:00:00', '2026-12-16T04:00:00'),
    ];
    const groups = groupByWeek(items, now, 'kr', range);
    expect(groups.map((g) => [g.offset, g.items.map((i) => i.id)])).toEqual([
      [-2, ['ended']],
      [0, ['running', 'thisWeek']],
      [1, ['next']],
      [2, ['plusTwo']],
    ]);
    expect(groups[0].startMs).toBe(kst('2026-11-17T04:00:00'));
    expect(groups[2].startMs).toBe(kst('2026-12-08T04:00:00'));
  });
});
