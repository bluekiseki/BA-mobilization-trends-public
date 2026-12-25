import { getLocalizeEtcName } from '~/utils/locale';
import { calcUwRequiredXp, equipmentBlueprintId, equipmentId } from '~/data/growthData';
import type { GrowthPlan } from '~/types/growthPlan';
import type { IconInfos, Student, StudentData } from '~/types/plannerData';
import type { SummaryPoolStat } from '~/features/inventory/types';
import { getBdNoteSchoolKey } from '~/features/inventory/logic/bdNoteSchool';
import { calcFungiblePoolData, withStandInNeeded, type FungiblePoolInput } from '~/features/inventory/logic/inventoryView';
import { calculatedGrowthNeeds } from '~/utils/calculatedGrowthNeeds';
import { computeSubPoolXp, FUNGIBLE_POOLS } from '~/utils/groupMaterialNeeds';
import type { Locale } from '~/utils/i18n/config';
import { getItemTypes, type ItemType } from '~/utils/itemType';
import { seriesForWeaponType, type UwGroup } from '~/utils/uwMaterialXp';

// equipmentBlueprintId ids are a separate crafting-recipe space already normalized into
// equipmentId before inventory tracking (see normalizeBluprintToEquipment), so they'd be
// duplicate-looking rows if not excluded. Tier-1 ids are shared between both, so they stay visible.
const BLUEPRINT_ONLY_IDS = (() => {
  const ids = new Set<number>();
  for (const list of Object.values(equipmentBlueprintId)) for (const id of list) ids.add(id);
  for (const list of Object.values(equipmentId)) for (const id of list) ids.delete(id);
  return ids;
})();

// Per-student eleph items (Item_{studentId}) use this ID range — same range groupMaterialNeeds.ts
// uses to bucket "eleph" needs.
const ELEPH_ID_MIN = 10000;
const ELEPH_ID_MAX = 29999;

export function isStudentElephKey(key: string): boolean {
  if (!key.startsWith('Item_')) return false;
  const id = Number(key.slice(5));
  return id >= ELEPH_ID_MIN && id <= ELEPH_ID_MAX;
}

export interface ResourceEntry {
  key: string; // e.g. 'Item_3000', 'Equipment_501000', 'Currency_1'
  category: string; // 'Item' | 'Equipment' | 'Currency' | 'Furniture'
  id: string;
  itemType: ItemType;
  /** Every type the item belongs to, `itemType` first (the gift selection box is a gift and a box); the type filter matches any. */
  itemTypes: ItemType[];
  rarity: number;
  owned: number;
  // Expected future income counted toward `needed` (0 unless the "include expected income" toggle is on).
  // Only diff/deficit numbers, the deficit sort and the status dot use it; `owned` stays the real count.
  incoming: number;
  needed: number;
  name: string; // resolved once here (same source as getItemName) so search doesn't re-derive it per keystroke
  // Extended fields, resolved once here rather than re-derived per filter call. null = not
  // applicable to this entry, so filters on these fields should let null entries pass through.
  school: string | null;
  tacticRole: Student['TacticRole'] | null;
  squadType: Student['SquadType'] | null;
  shopCategories: number[]; // raw ShopCategoryType enum values (see SHOP_CATEGORY_LABEL)
  tags: string[]; // raw TagsStr codes — meaning largely unknown, exposed as-is for now
}

const CATALOG_CATEGORIES = ['Item', 'Equipment', 'Currency', 'Furniture'] as const;

function resolveSchoolAndStudentFields(key: string, itemType: ItemType, id: string, students: StudentData): Pick<ResourceEntry, 'school' | 'tacticRole' | 'squadType'> {
  if (isStudentElephKey(key)) {
    const student = students[Number(id)];
    return { school: student?.School ?? null, tacticRole: student?.TacticRole ?? null, squadType: student?.SquadType ?? null };
  }
  if (itemType === 'TacticalBD') return { school: getBdNoteSchoolKey(Number(id), 3000), tacticRole: null, squadType: null };
  if (itemType === 'TechNote') return { school: getBdNoteSchoolKey(Number(id), 4000), tacticRole: null, squadType: null };
  return { school: null, tacticRole: null, squadType: null };
}

/* Enumerate all catalog resources (owned + unowned for input entry); use type filter to narrow */
export function buildResourceEntries(
  iconInfos: IconInfos,
  materialInventory: Record<string, number>,
  needed: Record<string, number>,
  students: StudentData,
  locale: Locale,
  incoming: Record<string, number> = {},
): ResourceEntry[] {
  const entries: ResourceEntry[] = [];

  for (const category of CATALOG_CATEGORIES) {
    const group = iconInfos[category];
    if (!group) continue;
    for (const [id, info] of Object.entries(group)) {
      if (category === 'Equipment' && BLUEPRINT_ONLY_IDS.has(Number(id))) continue;
      // Time-limited items (e.g. event dice tickets) disappear from the game inventory, so they are not tracked here.
      if (info.ExpirationDateTime) continue;
      const key = `${category}_${id}`;
      const itemTypes = getItemTypes(category, Number(id), info);
      const itemType = itemTypes[0];
      if (!itemType) continue;
      entries.push({
        key,
        category,
        id,
        itemType,
        itemTypes,
        rarity: info.Rarity ?? 0,
        owned: materialInventory[key] ?? 0,
        incoming: incoming[key] ?? 0,
        needed: needed[key] ?? 0,
        name: getLocalizeEtcName(info.LocalizeEtc, locale) || key,
        ...resolveSchoolAndStudentFields(key, itemType, id, students),
        shopCategories: info.ShopCategory ?? [],
        tags: info.TagsStr ?? [],
      });
    }
  }

  return entries;
}

export type SortKey = 'type' | 'rarity' | 'id' | 'owned' | 'deficit';

// Display order + Korean labels (hardcoded, not localized). Used by the
// type-tag filter (semantic classification) — NOT used for sorting, see CATEGORY_ORDER_INDEX below.
export const TYPE_DISPLAY_ORDER: ItemType[] = [
  'Gem',
  'Credit',
  'SecretStone',
  'Favor',
  'Opart',
  'ExpGrowth',
  'Equipment',
  'TechNote',
  'TacticalBD',
  'Material',
  'Coin',
  'Furniture',
  'Collectible',
  'Box',
  'AP',
];

// Sorts by raw catalog category (Item/Equipment/Currency/Furniture), not semantic ItemType, so
// ids stay in one ascending run per category (e.g. eleph stays with "Item" instead of jumping
// to the front via its SecretStone semantic type).
const CATEGORY_ORDER_INDEX: Record<string, number> = { Item: 0, Equipment: 1, Currency: 2, Furniture: 3 };

export function sortResourceEntries(entries: ResourceEntry[], sortBy: SortKey, fungibleDeficitByKey?: Record<string, number>): ResourceEntry[] {
  const sorted = [...entries];
  // Fungible-pool keys use the pool-corrected deficit (see ~/utils/groupMaterialNeeds
  // compactPoolDeficit) when available, so the deficit sort agrees with what the grid itself shows —
  // otherwise a fully-covered top-tier item would still sort as if badly short.
  const deficitOf = (e: ResourceEntry) => (fungibleDeficitByKey && e.key in fungibleDeficitByKey ? fungibleDeficitByKey[e.key] : Math.max(e.needed - e.owned - e.incoming, 0));
  switch (sortBy) {
    case 'type':
      sorted.sort((a, b) => (CATEGORY_ORDER_INDEX[a.category] ?? 99) - (CATEGORY_ORDER_INDEX[b.category] ?? 99) || Number(a.id) - Number(b.id));
      break;
    case 'rarity':
      sorted.sort((a, b) => b.rarity - a.rarity || Number(a.id) - Number(b.id));
      break;
    case 'id':
      sorted.sort((a, b) => Number(a.id) - Number(b.id));
      break;
    case 'owned':
      sorted.sort((a, b) => b.owned - a.owned);
      break;
    case 'deficit':
      sorted.sort((a, b) => deficitOf(b) - deficitOf(a));
      break;
  }
  return sorted;
}

// What number the icon badge shows — a pure display concern, independent of what the edit sheet
// actually edits (always `owned`).
export type DisplayMode = 'owned' | 'needed' | 'diff' | 'deficit';

// `incoming` (expected future income) counts toward the comparison modes only; 'owned' stays the real count.
export function getDisplayAmount(owned: number, needed: number, mode: DisplayMode, incoming = 0): number {
  switch (mode) {
    case 'owned':
      return owned;
    case 'needed':
      return needed;
    case 'diff':
      return owned + incoming - needed;
    case 'deficit':
      return Math.max(needed - owned - incoming, 0);
  }
}

export interface StudentResourceGroup {
  studentId: number;
  name: string;
  entries: ResourceEntry[];
  // Unique weapon growth XP demand, the student's total over the material series it lists.
  uwDemand: { requiredXp: number; series: UwGroup } | null;
  // Pool-corrected deficit/diff for this student's reports/equipment-stone needs against the
  // SHARED inventory — same shape and purpose as Inventory.tsx's page-level maps.
  fungibleDeficitByKey: Record<string, number>;
  fungibleDiffByKey: Record<string, number>;
  fungibleNeededByKey: Record<string, number>;
  /** This student's XP totals (reports, enhancement stones, unique weapon materials, affection), as the page's summary row. */
  summaryPools: SummaryPoolStat[];
}

/* Group filtered resources by student growth plan; `needed` per-student, `owned` shared. */
export function buildStudentResourceGroups(
  plans: GrowthPlan[],
  students: StudentData,
  filteredEntries: ResourceEntry[],
  sharedInventory: Record<string, number>,
  /** Gift data and rule for the affection goals. */
  gifts: Pick<FungiblePoolInput, 'eventData' | 'giftRule'> = {},
): StudentResourceGroup[] {
  const plansByStudent = new Map<number, GrowthPlan[]>();
  for (const plan of plans) {
    if (plan.studentId == null) continue;
    const list = plansByStudent.get(plan.studentId) ?? [];
    list.push(plan);
    plansByStudent.set(plan.studentId, list);
  }

  const groups: StudentResourceGroup[] = [];
  for (const [studentId, studentPlans] of plansByStudent) {
    const studentNeeds = calculatedGrowthNeeds(studentPlans, students);

    // The same pool accounting as the page's own (reports, enhancement stones, unique weapon materials, universal
    // blueprints, gifts), with this student's needs against the shared inventory.
    const {
      fungibleDeficitByKey,
      fungibleDiffByKey,
      fungibleNeededByKey,
      standInNeededByKey,
      goalSummaryPools: summaryPools,
    } = calcFungiblePoolData({
      showTarget: true,
      displayInventory: sharedInventory,
      needed: studentNeeds,
      growthPlans: studentPlans,
      students,
      ...gifts,
    });

    // A pool with any demand for this student keeps all its tiers, even ones with needed=0 —
    // otherwise the specific tier that would actually cover the shortfall (e.g. a cheap tier
    // fully covering an expensive one) never gets an icon to attach the deficit to.
    const poolDemandKeys = new Set<string>();
    for (const pool of [...FUNGIBLE_POOLS.xpReports, ...FUNGIBLE_POOLS.equipEnh]) {
      if (computeSubPoolXp(pool, studentNeeds) > 0) for (const k of pool.keys) poolDemandKeys.add(k);
    }

    // Unique weapon materials: the tiers of the student's own series it needs, and firing pins when they must close a gap.
    const entries = filteredEntries
      .map((e) => withStandInNeeded({ ...e, needed: studentNeeds[e.key] ?? 0 }, standInNeededByKey))
      .filter((e) => e.needed > 0 || poolDemandKeys.has(e.key) || (fungibleDeficitByKey[e.key] ?? 0) > 0);

    const requiredXp = studentPlans.reduce((sum, p) => sum + calcUwRequiredXp(p.current.uwLevel, p.target.uwLevel), 0);
    const weaponType = students[studentId]?.WeaponType;
    const uwDemand = requiredXp > 0 && weaponType ? { requiredXp, series: seriesForWeaponType(weaponType) } : null;

    if (entries.length === 0 && !summaryPools.some((pool) => pool.requiredXp > 0)) continue;
    groups.push({ studentId, name: students[studentId]?.Name ?? `#${studentId}`, entries, uwDemand, fungibleDeficitByKey, fungibleDiffByKey, fungibleNeededByKey, summaryPools });
  }

  return groups.sort((a, b) => a.name.localeCompare(b.name));
}

/** The student groups a search finds: a student whose name matches keeps every item, any other only the items whose name matches. */
export function searchStudentGroups(groups: StudentResourceGroup[], query: string, matcher: (target: string, query: string) => boolean): StudentResourceGroup[] {
  const q = query.trim();
  if (!q) return groups;
  return groups.flatMap((group) => {
    if (matcher(group.name, q)) return [group];
    const entries = group.entries.filter((entry) => matcher(entry.name, q));
    return entries.length > 0 ? [{ ...group, entries }] : [];
  });
}

// Types with a well-defined 2-axis structure that can also be viewed as a matrix.
const MATRIX_CAPABLE_TYPES: ReadonlySet<ItemType> = new Set<ItemType>(['Equipment', 'TacticalBD', 'TechNote', 'Opart', 'Material', 'ExpGrowth']);

/** The types the matrix view draws matrices for, in display order; no selected type means every type. */
export function matrixTypesOf(selectedTypes: ReadonlySet<ItemType>): ItemType[] {
  return TYPE_DISPLAY_ORDER.filter((type) => MATRIX_CAPABLE_TYPES.has(type) && (selectedTypes.size === 0 || selectedTypes.has(type)));
}

// ShopCategoryType enum (game master data). Raw names, untranslated — only values present in the catalog are ever shown.
export const SHOP_CATEGORY_LABEL: Record<number, string> = {
  0: 'General',
  1: 'SecretStone',
  2: 'Raid',
  3: 'Gold',
  4: 'Ap',
  5: 'PickupGacha',
  6: 'NormalGacha',
  7: 'PointGacha',
  8: 'EventGacha',
  9: 'ArenaTicket',
  10: 'Arena',
  11: 'TutoGacha',
  12: 'RecruitSellection',
  13: 'EventContent_0',
  14: 'EventContent_1',
  15: 'EventContent_2',
  16: 'EventContent_3',
  17: 'EventContent_4',
  18: '_Obsolete',
  19: 'LimitedGacha',
  20: 'MasterCoin',
  21: 'SecretStoneGrowth',
  22: 'TicketGacha',
  23: 'DirectPayGacha_DontUseGlobal',
  24: 'FesGacha',
  25: 'TimeAttack',
  26: 'Chaser',
  27: 'ChaserTicket',
  28: 'SchoolDungeonTicket',
  29: 'AcademyTicket',
  30: 'Special',
  31: 'Care',
  32: 'BeforehandGacha',
  33: 'EliminateRaid',
  34: 'GlobalSpecialGacha',
  35: 'SelectPickupGacha',
  36: 'GemDaily',
  37: 'GemWeekly',
  38: 'CafeSummonTicket',
  39: 'SelectPickupFesGacha',
  40: 'SelectPickupLimitedGacha',
};
