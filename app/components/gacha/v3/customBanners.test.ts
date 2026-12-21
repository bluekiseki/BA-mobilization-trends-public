import { expect, it } from 'vitest';
import { customPeriod, customStrategy, overlaps } from './customBanners';
import { customBannerSchema } from '~/schemas/customBanners';
import { parseAndGroupBanners } from '~/utils/gachaData';

const scheduled = parseAndGroupBanners('KR', null);
const roster = new Map(scheduled.flatMap((b) => b.pickupStudents.map((student) => [student.id, student] as const)));
const def = customBannerSchema.parse({
  id: 'd6094360-b2ba-45df-8cb2-dfc480d37425',
  name: 'Mixed pickup',
  startDate: '2028-02-28',
  durationDays: 2,
  isFes: false,
  freePulls: 100,
  pickups: [
    { kind: 'existing', id: 10010 },
    { kind: 'virtual', id: 900001, name: 'Future', recruitType: 'limited' },
  ],
});
const banner = customPeriod(def, 'GL', roster, scheduled);
it('separates the custom key from CSV keys and routes mixed charge counters by student', () => {
  expect(banner.id).toBe('custom:GL:' + def.id);
  expect(banner).toMatchObject({ useChargeSystem: true, isLimitedBanner: true, freePulls: 100, endTime: '2028-03-01 10:59' });
  expect(banner.pickupStudents.map((s) => [s.isRerun, s.isLimited])).toEqual([
    [true, false],
    [false, true],
  ]);
  expect(customPeriod(def, 'JP', roster, scheduled).id).toBe('custom:JP:' + def.id);
  expect(overlaps(banner, [{ ...banner, id: 'other', startTime: '2028-03-01 11:00' }])).toBe(false);
  expect(overlaps(banner, [{ ...banner, id: 'other' }])).toBe(true);
});
it('retains strategies for unchanged students and drops removed targets', () => {
  const saved = customStrategy(banner, 'KR');
  saved.studentConfigs[10010].mode = 'must';
  const updated = customPeriod({ ...def, startDate: '2028-03-05', pickups: [def.pickups[0], { kind: 'virtual', id: 900002, name: 'New', recruitType: 'normal' }] }, 'GL', roster, scheduled);
  const next = customStrategy(updated, 'KR', saved);
  expect(next.bannerId).toBe(banner.id);
  expect(next.studentConfigs[10010].mode).toBe('must');
  expect(next.studentConfigs[900001]).toBeUndefined();
  expect(next.studentConfigs[900002].mode).toBe('skip');
  expect(customBannerSchema.safeParse({ ...def, freePulls: 15 }).success).toBe(false);
});

it('derives virtual pickup eligibility from the banner type for existing saved data', () => {
  const fest = customPeriod({ ...def, isFes: true }, 'GL', roster, scheduled);
  expect(fest.pickupStudents[1]).toMatchObject({ isLimited: true, isFes: true });
  const regular = customPeriod({ ...def, pickups: [{ kind: 'virtual', id: 900001, name: 'Future', recruitType: 'fes' }] }, 'GL', roster, scheduled);
  expect(regular.pickupStudents[0]).toMatchObject({ isLimited: true, isFes: false });
});
