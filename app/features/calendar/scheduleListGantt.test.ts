import { describe, expect, it } from 'vitest';
import { endTimeToY, layoutGanttLines, timeToY } from './scheduleListGantt';

const minute = 60_000;
// Ends in the data are inclusive: an item ending just before `at` (03:59 or 03:59:59 before 04:00)
const endingBefore = (at: number) => at - minute;

const anchors = [
  { time: 0, y: 0 },
  { time: 100 * minute, y: 50 },
  { time: 100 * minute, y: 80, isRow: true },
  { time: 200 * minute, y: 100 },
];

describe('timeToY', () => {
  it('interpolates between anchors and clamps outside them', () => {
    expect(timeToY(anchors, -10)).toBe(0);
    expect(timeToY(anchors, 50 * minute)).toBe(25);
    expect(timeToY(anchors, 150 * minute)).toBe(90);
    expect(timeToY(anchors, 500 * minute)).toBe(100);
    expect(timeToY([], 5)).toBeNull();
  });
});

describe('endTimeToY', () => {
  it('reads an end as the next whole minute and runs it to the first row starting then, across a week boundary', () => {
    const week = [
      { time: 0, y: 0 },
      { time: 10 * minute, y: 100 },
      // Next week: header bottom, then two rows starting at its start
      { time: 10 * minute, y: 140 },
      { time: 10 * minute, y: 160, isRow: true },
      { time: 10 * minute, y: 200, isRow: true },
    ];
    expect(endTimeToY(week, endingBefore(10 * minute))).toBe(160);
    expect(endTimeToY(week, 10 * minute - 1000)).toBe(160);
    expect(endTimeToY(anchors, endingBefore(50 * minute))).toBe(25);
  });
});

describe('layoutGanttLines', () => {
  it('prefers continuing a lane of the same kind when several end where the next starts', () => {
    const { lines } = layoutGanttLines(
      [
        { id: 'raid', y: 0, end: endingBefore(100 * minute), isPoint: false, kind: 'raid' },
        { id: 'campaign', y: 5, end: endingBefore(100 * minute), isPoint: false, kind: 'campaign' },
        { id: 'nextCampaign', y: 80, end: endingBefore(200 * minute), isPoint: false, kind: 'campaign' },
      ],
      anchors,
    );
    expect(lines.find((line) => line.id === 'nextCampaign')?.lane).toBe(1);
  });

  it('continues the lane of a line ending exactly where the next starts', () => {
    const { lines } = layoutGanttLines(
      [
        { id: 'first', y: 0, end: endingBefore(100 * minute), isPoint: false },
        { id: 'other', y: 10, end: endingBefore(200 * minute), isPoint: false },
        { id: 'free', y: 20, end: endingBefore(60 * minute), isPoint: false },
        { id: 'next', y: 80, end: endingBefore(200 * minute), isPoint: false },
      ],
      anchors,
    );
    // 'free' ended at 30, but 'next' continues 'first', which ends at 80
    expect(lines.find((line) => line.id === 'next')?.lane).toBe(0);
  });

  it('runs lines to their end and reuses lanes that are free again', () => {
    const { lines, laneCount } = layoutGanttLines(
      [
        { id: 'a', y: 0, end: endingBefore(150 * minute), isPoint: false },
        { id: 'b', y: 10, end: endingBefore(60 * minute), isPoint: false },
        { id: 'c', y: 50, end: 0, isPoint: true },
      ],
      anchors,
    );
    expect(lines).toEqual([
      { id: 'a', y1: 0, y2: 90, lane: 0 },
      { id: 'b', y1: 10, y2: 30, lane: 1 },
      { id: 'c', y1: 50, y2: 54, lane: 1 },
    ]);
    expect(laneCount).toBe(2);
  });
});
