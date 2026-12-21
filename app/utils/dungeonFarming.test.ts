import { expect, it } from 'vitest';
import { dailyTickets, DEFAULT_DUNGEON_SETTINGS, difficultyLetter, scrimmageApSpend, scrimmageRunAp } from './dungeonTickets';
import { krPatchDay } from './serverLag';
import { dungeonTimeline, goalShortage, runDungeonDays, stagesOn, type DungeonData } from './dungeonFarming';

const passes = (monthlyPass: boolean, halfPass: boolean) => ({ ...DEFAULT_DUNGEON_SETTINGS, monthlyPass, halfPass });

it('adds the passes’ daily tickets and cuts the scrimmage AP, both passes together', () => {
  expect(dailyTickets(passes(false, false))).toBe(6);
  expect(dailyTickets(passes(true, false))).toBe(12);
  expect(dailyTickets(passes(false, true))).toBe(9);
  expect(dailyTickets(passes(true, true))).toBe(15);
  expect(scrimmageRunAp(passes(false, false))).toBe(15);
  expect(scrimmageRunAp(passes(true, false))).toBe(5);
  expect(scrimmageRunAp(passes(false, true))).toBe(10);
  expect(scrimmageRunAp(passes(true, true))).toBe(0);
  expect(scrimmageApSpend({ ...passes(false, true), scrimmage: 'off' })).toEqual({ exchangeRuns: 0, exchangeCost: 10 });
  expect(scrimmageApSpend({ ...passes(false, true), scrimmage: 'even' })).toEqual({ exchangeRuns: 9, exchangeCost: 10 });
  // The lowest difficulty costs 10 AP, so the monthly pass makes it free.
  expect(scrimmageRunAp({ ...passes(false, false), scrimmageDifficulty: 1 })).toBe(10);
  expect(scrimmageRunAp({ ...passes(true, false), scrimmageDifficulty: 1 })).toBe(0);
});

const stages = {
  a: { difficulty: 10, stageId: 1, drops: { Item_3030: 1, Item_4030: 2, Currency_1: 100, Item_61: 9 } },
  b: { difficulty: 10, stageId: 2, drops: { Item_3020: 1, Item_4020: 2, Currency_1: 100, Item_61: 9 } },
};
const days = (count: number, tickets = 6, multiplier = 1) => Array.from({ length: count }, (_, i) => ({ day: `2026-12-${String(10 + i).padStart(2, '0')}`, tickets, stages, multiplier }));

it.each([1, 2, 3])('keeps bounty coins fixed at campaign multiplier %i', (multiplier) => {
  const result = runDungeonDays(days(1, 6, multiplier), 'even', {});
  expect(result['2026-12-10'].tickets).toEqual({ a: 3, b: 3 });
  expect(result['2026-12-10'].drops).toEqual({ Item_3030: 3 * multiplier, Item_4030: 6 * multiplier, Item_3020: 3 * multiplier, Item_4020: 6 * multiplier, Currency_1: 600 * multiplier, Item_61: 54 });
});

it('gives each day’s tickets to the type the goals lack most, then moves on once it is covered', () => {
  const shortage = goalShortage({ Item_3030: 10, Item_3020: 2 }, { Item_3030: 1 });
  expect(shortage).toEqual({ Item_3030: 9, Item_3020: 2 });
  const result = runDungeonDays(days(3), 'shortage', shortage);
  expect(result['2026-12-10'].tickets).toEqual({ a: 6 });
  // 6 of the 9 came on the first day; the 3 left still score higher than the 2 of type b.
  expect(result['2026-12-11'].tickets).toEqual({ a: 6 });
  expect(result['2026-12-12'].tickets).toEqual({ b: 6 });
  expect(shortage).toEqual({ Item_3030: 0, Item_3020: 0 });
});

it('falls back to the even split when the goals lack nothing', () => {
  expect(runDungeonDays(days(1), 'shortage', {})['2026-12-10'].tickets).toEqual({ a: 3, b: 3 });
});

it('pools unique weapon materials of a series in XP', () => {
  // Needs two Titanium Springs, owns plenty of lower tiers of the same series: covered.
  expect(goalShortage({ Equipment_13: 2 }, { Equipment_11: 1000 })).toEqual({});
  expect(Object.keys(goalShortage({ Equipment_13: 2 }, {}))).toEqual(['uw0']);
});

it('runs KR on its own data, then JP’s from the KR day of the patch that brings it', () => {
  const data: { jp: DungeonData; kr: DungeonData } = {
    jp: { bounty: { a: [stages.a], b: [stages.b] }, scrimmage: {} },
    kr: { bounty: { a: [stages.a] }, scrimmage: { a: [stages.a] } },
  };
  const krPatchDayOf = (title: string) => (title === 'Bounty Improvements' ? '2027-01-05' : null);
  const kr = dungeonTimeline('bounty', 'kr', data, krPatchDayOf);
  expect(stagesOn(kr, '2027-01-04', 10)).toEqual({ a: stages.a });
  expect(stagesOn(kr, '2027-01-05', 10)).toEqual({ a: stages.a, b: stages.b });
  expect(stagesOn(dungeonTimeline('bounty', 'jp', data, krPatchDayOf), '2026-12-07', 10)).toEqual({ a: stages.a, b: stages.b });
  // No patch brings JP's scrimmages, so KR keeps its own.
  expect(stagesOn(dungeonTimeline('scrimmage', 'kr', data, krPatchDayOf), '2027-02-01', 10)).toEqual({ a: stages.a });
});

it('runs the chosen difficulty, or the highest one below it', () => {
  const low = { difficulty: 1, stageId: 11, drops: { Item_3030: 0.5 } };
  const mid = { difficulty: 5, stageId: 15, drops: { Item_3030: 0.8 } };
  const timeline = [{ from: '', stages: { a: [low, mid, stages.a] } }];
  expect(stagesOn(timeline, '2026-12-10', 10).a).toBe(stages.a);
  expect(stagesOn(timeline, '2026-12-10', 7).a).toBe(mid);
  expect(stagesOn(timeline, '2026-12-10', 1).a).toBe(low);
});

it('reads the KR day of a patch from the KR schedule', () => {
  expect(krPatchDay('Bounty Improvements')).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(krPatchDay('No Such Patch')).toBeNull();
});

it('names the difficulties A, B, C, … from the lowest', () => {
  expect([1, 2, 4, 10].map(difficultyLetter)).toEqual(['A', 'B', 'D', 'J']);
});
