import type { GrowthPlan } from '~/store/planner/useGlobalStore';
import type { EventData, StudentData } from '~/types/plannerData';
import type { SummaryPoolStat } from '~/features/inventory/types';
import { getMaxPointsById, isGivenGift, SELECTION_BOX_ID, type GiftRule } from '~/utils/student/affectionCalc';
import { buildGiftToStudentsMap } from '~/utils/student/giftStudents';
import { getGiftAffectionList } from '~/utils/student/giftAffectionList';
import { affectionDeficit, allocateSharedGifts } from '~/utils/student/jointAffection';

export interface AffectionPoolInput {
  growthPlans: GrowthPlan[];
  students: StudentData;
  eventData: EventData | null;
  /** Owned gift counts keyed `Item_<id>`, selection boxes included (plus expected income when that is included). */
  inventory: Record<string, number>;
  giftRule?: GiftRule;
}

export { affectionDeficit };

export interface AffectionPool {
  pool: SummaryPoolStat;
  /** Gifts the allocation hands to the goals, keyed `Item_<id>`, plus the selection boxes the goals still lack: they stand in as the gifts' needed counts. */
  allocatedByKey: Record<string, number>;
}

/** Affection EXP the owned gifts can cover against the selected plans' goals, with the gifts shared between students. */
export function calcAffectionPool({ growthPlans, students, eventData, inventory, giftRule = 'all' }: AffectionPoolInput): AffectionPool | null {
  if (!eventData) return null;
  // One goal per student: the largest deficit among their selected plans.
  const deficitById = new Map<number, number>();
  for (const plan of growthPlans) {
    if (!plan.isSelected || plan.studentId == null || !students[plan.studentId]) continue;
    deficitById.set(plan.studentId, Math.max(deficitById.get(plan.studentId) ?? 0, affectionDeficit(plan)));
  }
  const ids = [...deficitById.keys()].filter((id) => (deficitById.get(id) ?? 0) > 0);
  if (ids.length === 0) return null;

  const lists = ids.map((id) => getGiftAffectionList(students[id], eventData));
  const deficits = ids.map((id) => deficitById.get(id) ?? 0);
  const boxKey = `Item_${SELECTION_BOX_ID}`;
  const selectionBoxes = inventory[boxKey] ?? 0;
  const maxPointsById = giftRule === 'maxOnly' ? getMaxPointsById(buildGiftToStudentsMap(students, eventData)) : {};
  const { giftIds, counts, filled, filledByStudent, boxValueByStudent } = allocateSharedGifts(lists, deficits, (giftId) => inventory[`Item_${giftId}`] ?? 0, selectionBoxes, {
    isGiven: (gift) => isGivenGift(gift, giftRule, maxPointsById),
  });
  const allocatedByKey: Record<string, number> = {};
  giftIds.forEach((giftId, g) => {
    const total = counts[g].reduce((a, b) => a + b, 0);
    if (total > 0) allocatedByKey[`Item_${giftId}`] = total;
  });
  // What the owned gifts leave short, as selection boxes: each opens into the student's best normal gift.
  const missingBoxes = deficits.reduce((sum, deficit, s) => sum + Math.ceil(Math.max(deficit - filledByStudent[s], 0) / boxValueByStudent[s]), 0);
  if (missingBoxes > 0) allocatedByKey[boxKey] = (allocatedByKey[boxKey] ?? 0) + missingBoxes;
  return {
    pool: {
      labelKey: 'game:affectionShort',
      ownedXp: filled,
      requiredXp: deficits.reduce((a, b) => a + b, 0),
      tooltipKey: 'planner:inventory.affectionSummaryTooltip',
      iconKey: boxKey,
      keys: giftIds.map((giftId) => `Item_${giftId}`),
    },
    allocatedByKey,
  };
}
