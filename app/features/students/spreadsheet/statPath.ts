import type { GrowthPlan } from '~/types/growthPlan';

export const POTENTIAL_STATS = ['hp', 'atk', 'heal'] as const;
export const MAX_POTENTIAL = 25;

/** A number on one side of a plan by its path ("level", "potential.hp"); a value the plan does not have yet counts as 0. */
export function readStat(side: GrowthPlan['current'] | GrowthPlan['target'], path: string): number {
  const value = path.split('.').reduce<unknown>((parent, key) => (typeof parent === 'object' && parent !== null ? (parent as Record<string, unknown>)[key] : undefined), side);
  return typeof value === 'number' ? value : 0;
}

/** Column fields of the potential and deep consultation groups: a side and a stat path, also used as sort keys. */
export const GROWTH_PATH_FIELDS: readonly string[] = (['current', 'target'] as const).flatMap((side) => [...POTENTIAL_STATS.map((stat) => `${side}.potential.${stat}`), `${side}.engrave`]);
