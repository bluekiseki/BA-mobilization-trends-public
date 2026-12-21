import type { GrowthPlan } from '~/types/growthPlan';

/** A fresh growth plan of a student: level 1 everywhere, selected, with the given star range. */
export function buildGrowthPlanForStudent(studentId: number, currentStar: number, targetStar: number, recruited: boolean, uuid: string): GrowthPlan {
  return {
    uuid,
    studentId,
    current: {
      level: 1,
      star: currentStar,
      uw: 0,
      uwLevel: 1,
      ex: 1,
      normal: 1,
      passive: 1,
      sub: 1,
      eleph: 0,
      affection: 1,
      affectionExp: 0,
      equipment: [0, 0, 0],
      gear: 0,
      potential: { hp: 0, atk: 0, heal: 0 },
    },
    target: { level: 1, star: targetStar, uw: 0, uwLevel: 1, ex: 1, normal: 1, passive: 1, sub: 1, affection: 1, equipment: [0, 0, 0], gear: 0, potential: { hp: 0, atk: 0, heal: 0 } },
    includedInEvents: [],
    useEligmaForStar: false,
    eligmaInfo: { price: 1, stock: 20 },
    isSelected: true,
    ...(recruited ? {} : { recruited: false }),
  };
}
