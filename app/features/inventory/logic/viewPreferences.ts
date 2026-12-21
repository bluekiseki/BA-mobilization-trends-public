import { z } from 'zod';
import { MATRIX_CAPABLE_TYPES, TYPE_DISPLAY_ORDER, type DisplayMode, type SortKey } from './inventoryDashboard';
import type { Student } from '~/types/plannerData';
import type { ItemType } from '~/utils/itemType';

export type InventoryView = 'grid' | 'table' | 'matrix' | 'outlook';
export const INVENTORY_HORIZONS = [31, 92, 122, 183, 365] as const;

const defaults = {
  view: 'grid' as InventoryView,
  sortBy: 'type' as SortKey,
  displayMode: 'owned' as DisplayMode,
  planDays: 183,
  showTarget: true,
  onlyNonZero: false,
  carryUp: true,
  groupByStudent: false,
  neededOnly: true,
  includeIncome: false,
  filters: {
    types: [] as ItemType[],
    schools: [] as string[],
    roles: [] as Student['TacticRole'][],
    squads: [] as Student['SquadType'][],
    shopCategories: [] as string[],
    tags: [] as string[],
    rarities: [] as string[],
  },
};

export type InventoryPreferences = typeof defaults;
export type InventoryPreferenceFilter = keyof InventoryPreferences['filters'];
const record = z.record(z.string(), z.unknown());
const strings = (value: unknown) => (Array.isArray(value) ? [...new Set(value.filter((entry): entry is string => typeof entry === 'string' && entry.length > 0))] : []);
const choices = <T extends string>(value: unknown, allowed: ReadonlyArray<T>) => {
  const saved = strings(value);
  return allowed.filter((entry) => saved.includes(entry));
};
const parsed = <T>(schema: z.ZodType<T>, value: unknown, fallback: T) => {
  const result = schema.safeParse(value);
  return result.success ? result.data : fallback;
};

export function readInventoryPreferences(value: unknown): InventoryPreferences {
  const data = parsed(record, value, {});
  const filters = parsed(record, data.filters, {});
  const types = choices(filters.types, TYPE_DISPLAY_ORDER);
  const savedView = parsed(z.enum(['grid', 'table', 'matrix', 'outlook']), data.view, defaults.view);
  const view = savedView === 'matrix' && (types.length !== 1 || !MATRIX_CAPABLE_TYPES.has(types[0])) ? 'grid' : savedView;
  const bool = (key: keyof InventoryPreferences, fallback: boolean) => parsed(z.boolean(), data[key], fallback);
  const showTarget = bool('showTarget', defaults.showTarget);
  return {
    view,
    sortBy: parsed(z.enum(['type', 'rarity', 'id', 'owned', 'deficit']), data.sortBy, defaults.sortBy),
    displayMode: showTarget ? parsed(z.enum(['owned', 'needed', 'diff', 'deficit']), data.displayMode, defaults.displayMode) : 'owned',
    planDays: INVENTORY_HORIZONS.find((days) => days === data.planDays) ?? defaults.planDays,
    showTarget,
    onlyNonZero: bool('onlyNonZero', defaults.onlyNonZero),
    carryUp: bool('carryUp', defaults.carryUp),
    groupByStudent: showTarget && view !== 'matrix' && bool('groupByStudent', defaults.groupByStudent),
    neededOnly: bool('neededOnly', defaults.neededOnly),
    includeIncome: bool('includeIncome', defaults.includeIncome),
    filters: {
      types,
      schools: strings(filters.schools),
      roles: choices(filters.roles, ['DamageDealer', 'Tanker', 'Supporter', 'Healer', 'Vehicle']),
      squads: choices(filters.squads, ['Main', 'Support']),
      shopCategories: strings(filters.shopCategories),
      tags: strings(filters.tags),
      rarities: strings(filters.rarities),
    },
  };
}
