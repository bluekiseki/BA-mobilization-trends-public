import { describe, expect, it } from 'vitest';
import type { GrowthPlan } from '~/types/growthPlan';
import { matchesProgressFilter, progressValue } from './progressFilter';

const state = (level: number, star: number, uw: number, affection: number) => ({ level, star, uw, affection });
const plan = { current: state(85, 5, 0, 20), target: state(90, 5, 2, 50) } as unknown as GrowthPlan;

describe('progressFilter', () => {
  it('reads current and target separately', () => {
    expect(progressValue(plan, 'current', 'level')).toBe('80-89');
    expect(progressValue(plan, 'target', 'level')).toBe('90');
    expect(progressValue(plan, 'target', 'star')).toBe('8');
    expect(progressValue(plan, 'current', 'affection')).toBe('20-11');
  });
  it('puts a round bond rank at the top of the range below it', () => {
    const at = (affection: number) => progressValue({ current: state(1, 1, 0, affection) } as unknown as GrowthPlan, 'current', 'affection');
    expect([100, 99, 51, 50, 31, 30, 21, 20, 11, 10, 1].map(at)).toEqual(['100', '99-51', '99-51', '50-31', '50-31', '30-21', '30-21', '20-11', '20-11', '10-1', '10-1']);
  });
  it('requires every chosen field and a plan', () => {
    expect(matchesProgressFilter(plan, { tlevel: ['90'], taff: ['50-31', '99-51'] })).toBe(true);
    expect(matchesProgressFilter(plan, { clevel: ['90'] })).toBe(false);
    expect(matchesProgressFilter(undefined, { clevel: ['90'] })).toBe(false);
    expect(matchesProgressFilter(undefined, {})).toBe(true);
  });
});
