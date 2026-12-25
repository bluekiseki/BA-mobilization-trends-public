import { useMemo } from 'react';
import { SheetIcon } from '~/components/common/SheetIcon';
import { buildStudentResourceGroups, type ResourceEntry, type StudentResourceGroup } from '~/features/inventory/logic/inventoryDashboard';
import { addPoolIncome, addToInventory, calcFungiblePoolData, withStandInNeeded, type FungiblePoolInput } from '~/features/inventory/logic/inventoryView';
import type { GrowthPlan } from '~/types/growthPlan';
import type { StudentData } from '~/types/plannerData';
import type { SheetSection } from './ResourceSheetTable';

interface UseSheetSectionsOptions {
  /** False while another view is shown. */
  enabled: boolean;
  groupByStudent: boolean;
  studentGroups: StudentResourceGroup[];
  filteredEntries: ResourceEntry[];
  /** The filtered entries "needed only" keeps. */
  shownEntries: ResourceEntry[];
  neededKeys: ReadonlySet<string>;
  onShowAll: () => void;
  needed: Record<string, number>;
  inventory: Record<string, number>;
  openedIncomeTotals: () => Record<string, number>;
  /** The page's own pool accounting, without the expected income. */
  poolData: ReturnType<typeof calcFungiblePoolData>;
  neededPlans: GrowthPlan[];
  students: StudentData;
  gifts: Pick<FungiblePoolInput, 'eventData' | 'giftRule'>;
}

/** The material sheet's sections: one per student, or all items, whichever items the page lists. */
export function useSheetSections({
  enabled,
  groupByStudent,
  studentGroups,
  filteredEntries,
  shownEntries,
  neededKeys,
  onShowAll,
  needed,
  inventory,
  openedIncomeTotals,
  poolData,
  neededPlans,
  students,
  gifts,
}: UseSheetSectionsOptions): SheetSection[] {
  const { fungibleDeficitByKey, goalSummaryPools, standInNeededByKey } = poolData;
  return useMemo((): SheetSection[] => {
    if (!enabled) return [];
    const selectedPlans = neededPlans.filter((plan) => plan.isSelected);
    // Shortages again with all expected income owned, so gear the incoming universal blueprints (or other pool tiers)
    // make up reads as covered by income.
    const withIncome = addToInventory(inventory, openedIncomeTotals());
    const incomePoolData = calcFungiblePoolData({ showTarget: true, displayInventory: withIncome, needed, growthPlans: neededPlans, students, ...gifts });
    const incomeDeficitByKey = incomePoolData.fungibleDeficitByKey;
    if (groupByStudent) {
      // Every selected student's needs together, pool-corrected as the type view counts them.
      const combinedDeficitByKey: Record<string, number> = {};
      for (const key of new Set([...Object.keys(needed), ...Object.keys(fungibleDeficitByKey)])) {
        const deficit = key in fungibleDeficitByKey ? fungibleDeficitByKey[key] : Math.max((needed[key] ?? 0) - (inventory[key] ?? 0), 0);
        if (deficit > 0) combinedDeficitByKey[key] = deficit;
      }
      const combined = { deficitByKey: combinedDeficitByKey, incomeDeficitByKey };
      const incomeGroups = new Map(buildStudentResourceGroups(selectedPlans, students, filteredEntries, withIncome, gifts).map((group) => [group.studentId, group]));
      return studentGroups.map((group) => ({
        key: String(group.studentId),
        title: (
          <>
            <SheetIcon sheet="student" id={group.studentId} alt={group.name} className="h-7 w-7 shrink-0 rounded" />
            {group.name}
          </>
        ),
        entries: group.entries,
        deficitByKey: group.fungibleDeficitByKey,
        incomeDeficitByKey: incomeGroups.get(group.studentId)?.fungibleDeficitByKey,
        combined,
        totals: addPoolIncome(group.summaryPools, incomeGroups.get(group.studentId)?.summaryPools ?? []),
      }));
    }
    const totals = addPoolIncome(goalSummaryPools, incomePoolData.goalSummaryPools);
    const hidden = shownEntries.length < filteredEntries.length ? { entries: filteredEntries.filter((entry) => !neededKeys.has(entry.key)), onShowAll } : undefined;
    return [{ key: 'all', entries: shownEntries.map((entry) => withStandInNeeded(entry, standInNeededByKey)), deficitByKey: fungibleDeficitByKey, incomeDeficitByKey, totals, hidden }];
  }, [
    enabled,
    groupByStudent,
    studentGroups,
    filteredEntries,
    shownEntries,
    neededKeys,
    onShowAll,
    needed,
    inventory,
    openedIncomeTotals,
    fungibleDeficitByKey,
    goalSummaryPools,
    standInNeededByKey,
    neededPlans,
    students,
    gifts,
  ]);
}
