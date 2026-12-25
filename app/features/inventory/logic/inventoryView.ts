import type { GrowthPlan } from '~/store/planner/useGlobalStore';
import type { EventData, IconInfos, StudentData } from '~/types/plannerData';
import type { GiftRule } from '~/utils/student/affectionCalc';
import type { SheetPoolTotal, SummaryPoolStat } from '~/features/inventory/types';
import { calculatedGrowthNeeds } from '~/utils/calculatedGrowthNeeds';
import { compactPoolNet, compactPoolOwned, compactSubPool, computeSubPoolXp, FUNGIBLE_POOLS, UW_GROWTH_KEYS, type FungibleSubPool } from '~/utils/groupMaterialNeeds';
import { applyUniversalBlueprints } from '~/utils/blueprintUtils';
import { SELECTION_BOX_ID } from '~/utils/student/affectionCalc';
import { calcAffectionPool } from '~/features/inventory/logic/affectionPool';
import { buildUwDemandFromPlans, calcUwMaterialXp } from '~/utils/uwMaterialXp';
import type { IncomeByKey } from '~/utils/itemOutlook';

export interface DisplayInventoryInput {
  materialInventory: Record<string, number>;
  ownedGifts: Record<string, number>;
  draftInventory: Record<string, number>;
  iconInfos: IconInfos | null;
}

/** The stored inventory with owned gifts and not-yet-committed edits overlaid on top. */
export function buildDisplayInventory({ materialInventory, ownedGifts, draftInventory, iconInfos }: DisplayInventoryInput): Record<string, number> {
  const base = { ...materialInventory };
  if (iconInfos?.Item) {
    for (const [id, info] of Object.entries(iconInfos.Item)) {
      if (info.ItemCategory === 6) base[`Item_${id}`] = ownedGifts[id] ?? 0;
    }
  }
  // The gift selection box is kept with the gifts too.
  base[`Item_${SELECTION_BOX_ID}`] ??= ownedGifts[SELECTION_BOX_ID] ?? 0;
  return { ...base, ...draftInventory };
}

/** Total expected income per item key (every dated source summed). */
export function sumIncomeByKey(incomeByKey: IncomeByKey): Record<string, number> {
  const totals: Record<string, number> = {};
  for (const [key, list] of Object.entries(incomeByKey)) {
    const total = list.reduce((sum, income) => sum + income.amount, 0);
    if (total > 0) totals[key] = total;
  }
  return totals;
}

/** `inventory` with `extra` added per key — owned plus expected income, for goal comparison. */
export function addToInventory(inventory: Record<string, number>, extra: Record<string, number>): Record<string, number> {
  const keys = Object.keys(extra);
  if (keys.length === 0) return inventory;
  const result = { ...inventory };
  for (const key of keys) result[key] = (result[key] ?? 0) + extra[key];
  return result;
}

export interface NeededInput {
  showTarget: boolean;
  growthPlans: GrowthPlan[];
  students: StudentData;
}

/** Materials the selected growth plans still require (empty while goal comparison is off). */
export function calcNeeded({ showTarget, growthPlans, students }: NeededInput): Record<string, number> {
  if (!showTarget) return {};
  const activePlans = growthPlans.filter((p) => p.isSelected);
  return calculatedGrowthNeeds(activePlans, students);
}

export interface FungiblePoolInput {
  showTarget: boolean;
  displayInventory: Record<string, number>;
  needed: Record<string, number>;
  growthPlans: GrowthPlan[];
  students: StudentData;
  /** Gift data for the affection goals; without it gifts are left out. */
  eventData?: EventData | null;
  giftRule?: GiftRule;
}

/** Fungible-pool accounting shared by the goal summary row, the item grid deficits and the pool-visibility filter. */
export function calcFungiblePoolData({ showTarget, displayInventory, needed, growthPlans, students, eventData = null, giftRule }: FungiblePoolInput) {
  const deficitByKey: Record<string, number> = {};
  const diffByKey: Record<string, number> = {};
  // Goal counts of the reports and enhancement stones, as the fewest highest-denomination items (carry-up).
  const neededByKey: Record<string, number> = {};
  const poolVisibleKeys = new Set<string>();
  const summaryPools: SummaryPoolStat[] = [];

  if (!showTarget)
    return { fungibleDeficitByKey: deficitByKey, fungibleDiffByKey: diffByKey, fungibleNeededByKey: neededByKey, poolVisibleKeys, goalSummaryPools: summaryPools, standInNeededByKey: {} };

  // Nets one sub-pool's owned XP against its needed XP, keeps all its tiers together in
  // poolVisibleKeys ("Show with 1+ Items"), and records the pool-corrected
  // deficit/diff. Shared by reports/equipment stones AND each unique-weapon material series
  // below, so none of them drop a 0-owned tier out of an otherwise-relevant set.
  const applyPoolVisibility = (pool: FungibleSubPool) => {
    const ownedXp = computeSubPoolXp(pool, displayInventory);
    const requiredXp = computeSubPoolXp(pool, needed);
    if (requiredXp <= 0 && ownedXp <= 0) return { ownedXp, requiredXp, included: false };
    for (const k of pool.keys) poolVisibleKeys.add(k);

    const net = compactPoolNet(pool, displayInventory, needed);
    for (const k of pool.keys) {
      deficitByKey[k] = 0;
      diffByKey[k] = 0;
    }
    if (net) {
      for (const { key, amount } of net.breakdown) {
        if (net.sign < 0) deficitByKey[key] = amount;
        diffByKey[key] = net.sign < 0 ? -amount : amount;
      }
    }
    return { ownedXp, requiredXp, included: true };
  };

  // Reports / equipment enhancement stones: simple 1:1 fungible pools, no weapon-type bonus.
  const REPORT_POOL = FUNGIBLE_POOLS.xpReports[0];
  const EQUIP_POOL = FUNGIBLE_POOLS.equipEnh[0];
  for (const [labelKey, pool] of [
    ['game:report', REPORT_POOL],
    ['game:equipEnh', EQUIP_POOL],
  ] as const) {
    const { ownedXp, requiredXp, included } = applyPoolVisibility(pool);
    if (!included) continue;
    Object.assign(neededByKey, compactPoolOwned(pool, needed));
    summaryPools.push({ labelKey, ownedXp, requiredXp, iconKey: pool.keys[pool.keys.length - 1], keys: pool.keys });
  }

  // Unique weapon growth materials summary row: bonus-aware cross-series aggregate. Computed
  // first so the firing-pin pool's individual-tile numbers below can reuse it.
  const activePlans = growthPlans.filter((p) => p.isSelected);
  const uwDemand = buildUwDemandFromPlans(activePlans, students);
  const uw = calcUwMaterialXp(displayInventory, uwDemand);

  // Spring/hammer/barrel: `needed` (via calculatedGrowthNeeds -> calcUWLevelNeeds) now
  // attributes each student's UW XP demand to their own weapon-type's matching series instead
  // of always firing pins, so applyPoolVisibility's per-tier netting is exact for these three —
  // no cross-series competition, since each series only ever answers its own weapon types.
  for (const pool of FUNGIBLE_POOLS.uwGrowth.slice(0, 3)) {
    applyPoolVisibility(pool);
    // A series short on its own is still covered when leftovers of other series and firing pins fill the gap, so no tile may read as short.
    if (uw.required > 0 && uw.deficit <= 0) {
      for (const k of pool.keys) {
        if (k in deficitByKey) deficitByKey[k] = 0;
        if ((diffByKey[k] ?? 0) < 0) diffByKey[k] = 0;
      }
    }
  }

  // Firing pins have no demand of their own (any series' leftover can fall back to them), so
  // `needed` never attributes anything to their keys and applyPoolVisibility always leaves
  // their deficit/diff at 0. Their one well-defined number is the aggregate deficit above —
  // "buy this many firing pins to close the remaining gap across every series" — so fill that
  // in specifically, on top of applyPoolVisibility's own visibility gating.
  const FIRING_PIN_POOL = FUNGIBLE_POOLS.uwGrowth[3];
  applyPoolVisibility(FIRING_PIN_POOL);
  if (uw.deficit > 0) {
    for (const k of FIRING_PIN_POOL.keys) {
      poolVisibleKeys.add(k);
      deficitByKey[k] = 0;
      diffByKey[k] = 0;
    }
    const breakdown = compactSubPool(FIRING_PIN_POOL, [{ key: FIRING_PIN_POOL.keys[0], amount: uw.deficit / FIRING_PIN_POOL.xpPer[0] }]);
    for (const { key, amount } of breakdown) {
      deficitByKey[key] = amount;
      diffByKey[key] = -amount;
    }
  }

  if (uw.required > 0) {
    summaryPools.push({
      labelKey: 'planner:label.uwEnh',
      ownedXp: uw.effectiveOwned + uw.surplus,
      requiredXp: uw.required,
      tooltipKey: 'planner:inventory.uwSummaryTooltip',
      iconKey: FIRING_PIN_POOL.keys[FIRING_PIN_POOL.keys.length - 1],
      keys: [...UW_GROWTH_KEYS],
    });
  }

  const blueprintSpentByKey = applyUniversalBlueprints(displayInventory, needed, deficitByKey, diffByKey);

  // Gifts: shared between students and worth different EXP to each, so their coverage is an allocation against the affection goals.
  const affection = calcAffectionPool({ growthPlans: activePlans, students, eventData, inventory: displayInventory, giftRule });
  if (affection) summaryPools.push(affection.pool);

  // Items with no goal of their own whose share of the goals stands in as their needed count: universal blueprints
  // (what the gear goals take of them) and gifts (what the allocation hands to the affection goals).
  const standInNeededByKey: Record<string, number> = { ...blueprintSpentByKey, ...affection?.allocatedByKey };

  return { fungibleDeficitByKey: deficitByKey, fungibleDiffByKey: diffByKey, fungibleNeededByKey: neededByKey, poolVisibleKeys, goalSummaryPools: summaryPools, standInNeededByKey };
}

/** `pools` with what expected income adds: `withIncome` is the same accounting with all expected income owned. */
export function addPoolIncome(pools: SummaryPoolStat[], withIncome: SummaryPoolStat[]): SheetPoolTotal[] {
  return pools.map((pool) => {
    const next = withIncome.find((other) => other.labelKey === pool.labelKey) ?? pool;
    return { ...pool, incomeXp: Math.max(next.ownedXp - pool.ownedXp, 0), incomeDeficitXp: Math.max(next.requiredXp - next.ownedXp, 0) };
  });
}

/** `entry` with its stand-in needed count (from calcFungiblePoolData) in place of its own, where it has one. */
export function withStandInNeeded<T extends { key: string; needed: number }>(entry: T, standInNeededByKey: Record<string, number>): T {
  const standIn = standInNeededByKey[entry.key];
  return standIn ? { ...entry, needed: standIn } : entry;
}

/** Every fungible pool's owned count re-expressed as the fewest highest-denomination items. */
export function calcFungibleOwnedByKey(displayInventory: Record<string, number>): Record<string, number> {
  const byKey: Record<string, number> = {};
  for (const pools of Object.values(FUNGIBLE_POOLS)) {
    for (const pool of pools) Object.assign(byKey, compactPoolOwned(pool, displayInventory));
  }
  return byKey;
}
