import type { DisplayMode, ResourceEntry, SortKey } from '~/features/inventory/logic/inventoryDashboard';
import { getDisplayAmount, SHOP_CATEGORY_LABEL, sortResourceEntries } from '~/features/inventory/logic/inventoryDashboard';
import type { ItemType } from '~/utils/itemType';
import { NONE_SELECTED } from '~/components/ui/ScrollableCheckboxGroup';

export type FilterKey = 'types' | 'schools' | 'roles' | 'squads' | 'shopCategories' | 'tags' | 'rarities';

export interface EntryFilterState {
  selectedTypes: ReadonlySet<ItemType>;
  selectedSchools: ReadonlySet<string>;
  selectedRoles: ReadonlySet<string>;
  selectedSquads: ReadonlySet<string>;
  selectedShopCategories: ReadonlySet<string>;
  selectedTags: ReadonlySet<string>;
  selectedRarities: ReadonlySet<string>;
  onlyNonZero: boolean;
  displayMode: DisplayMode;
  searchQuery: string;
  matcher: (target: string, query: string) => boolean;
  poolVisibleKeys: ReadonlySet<string>;
}

interface Facet {
  selected: (state: EntryFilterState) => ReadonlySet<string>;
  values: (entry: ResourceEntry) => readonly string[];
  /** Entries without the attribute pass the filter; otherwise having no value simply fails to match. */
  passesWithoutValue: boolean;
}

const FACETS: Record<FilterKey, Facet> = {
  types: { selected: (s) => s.selectedTypes, values: (e) => e.itemTypes, passesWithoutValue: false },
  schools: { selected: (s) => s.selectedSchools, values: (e) => (e.school === null ? [] : [e.school]), passesWithoutValue: true },
  roles: { selected: (s) => s.selectedRoles, values: (e) => (e.tacticRole === null ? [] : [e.tacticRole]), passesWithoutValue: true },
  squads: { selected: (s) => s.selectedSquads, values: (e) => (e.squadType === null ? [] : [e.squadType]), passesWithoutValue: true },
  shopCategories: { selected: (s) => s.selectedShopCategories, values: (e) => e.shopCategories.map(String), passesWithoutValue: false },
  tags: { selected: (s) => s.selectedTags, values: (e) => e.tags, passesWithoutValue: false },
  rarities: { selected: (s) => s.selectedRarities, values: (e) => [String(e.rarity)], passesWithoutValue: false },
};
const FILTER_KEYS = Object.keys(FACETS) as FilterKey[];

function passesFacet(entry: ResourceEntry, key: FilterKey, state: EntryFilterState): boolean {
  const { selected, values, passesWithoutValue } = FACETS[key];
  const picked = selected(state);
  if (picked.size === 0) return true;
  const own = values(entry);
  return own.length === 0 ? passesWithoutValue : own.some((value) => picked.has(value));
}

/** The owned-only toggle and the search, which no option list ignores. */
function passesCommon(entry: ResourceEntry, state: EntryFilterState, query: string): boolean {
  // Fungible-pool keys (reports/equipment stones) stay visible as a set whenever the pool has
  // any demand or supply at all — otherwise a single 0-owned tier would drop out of an
  // otherwise-relevant set of 4 rarity icons. Non-pool items keep the plain per-key check.
  if (state.onlyNonZero && !state.poolVisibleKeys.has(entry.key) && getDisplayAmount(entry.owned, entry.needed, state.displayMode, entry.incoming) === 0) return false;
  return !query || state.matcher(entry.name, query);
}

/** Entries that pass every active filter. */
export function applyEntryFilters(entries: ResourceEntry[], state: EntryFilterState): ResourceEntry[] {
  const query = state.searchQuery.trim();
  return entries.filter((entry) => FILTER_KEYS.every((key) => passesFacet(entry, key, state)) && passesCommon(entry, state, query));
}

export interface FacetSummary {
  /** Entries each option matches under the other active filters (the option's own filter ignored). */
  counts: Record<FilterKey, Record<string, number>>;
  /** The option's representative item: its highest rarity, then lowest id. */
  icons: Record<FilterKey, Record<string, string>>;
}

const outranks = (a: ResourceEntry, b: ResourceEntry) => a.rarity > b.rarity || (a.rarity === b.rarity && Number(a.id) < Number(b.id));

const perFilter = <T>(create: (key: FilterKey) => T) => Object.fromEntries(FILTER_KEYS.map((key) => [key, create(key)])) as Record<FilterKey, T>;

/** One pass over the entries: an entry counts for every filter when it passes all, or only for the single filter it fails. */
export function summarizeFacets(entries: ResourceEntry[], state: EntryFilterState): FacetSummary {
  const query = state.searchQuery.trim();
  const counts = perFilter((): Record<string, number> => ({}));
  const best = perFilter((): Record<string, ResourceEntry> => ({}));
  for (const entry of entries) {
    const failed = FILTER_KEYS.filter((key) => !passesFacet(entry, key, state));
    // The search match is the slow part, so it runs last.
    if (failed.length > 1 || !passesCommon(entry, state, query)) continue;
    for (const key of failed.length === 1 ? failed : FILTER_KEYS) {
      for (const value of FACETS[key].values(entry)) {
        counts[key][value] = (counts[key][value] ?? 0) + 1;
        if (!best[key][value] || outranks(entry, best[key][value])) best[key][value] = entry;
      }
    }
  }
  return { counts, icons: perFilter((key) => Object.fromEntries(Object.entries(best[key]).map(([value, entry]) => [value, entry.key]))) };
}

/** Option values that still match under the other active filters, plus the current selection. */
const optionValues = (counts: Record<string, number>, selected: ReadonlySet<string>) =>
  // The "nothing checked" marker is no real option.
  [...new Set([...Object.keys(counts), ...selected])].filter((value) => value !== NONE_SELECTED);

/** Options of the filters whose values depend on the catalog: only values that can still match are listed. */
export function buildFilterOptions({ counts }: FacetSummary, state: EntryFilterState, schoolLabel: (school: string, fallback: string) => string) {
  // Sorted by the shown name (the keys are English), with the catch-all school last.
  const isOther = (school: string) => school === 'ETC' || school === 'Other';
  const numeric = (a: string, b: string) => Number(a) - Number(b);
  return {
    schools: optionValues(counts.schools, state.selectedSchools)
      .map((value) => ({ value, label: schoolLabel(value, value) }))
      .sort((a, b) => Number(isOther(a.value)) - Number(isOther(b.value)) || a.label.localeCompare(b.label)),
    shopCategories: optionValues(counts.shopCategories, state.selectedShopCategories)
      .sort(numeric)
      .map((value) => ({ value, label: SHOP_CATEGORY_LABEL[Number(value)] ?? value })),
    tags: optionValues(counts.tags, state.selectedTags)
      .sort()
      .map((value) => ({ value, label: value })),
    // 0-based item tier, distinct from the 1-5 student star scale.
    rarities: optionValues(counts.rarities, state.selectedRarities)
      .sort(numeric)
      .map((value) => ({ value, label: value })),
  };
}

/** The filtered entries in the chosen sort order. */
export function listFilteredEntries(entries: ResourceEntry[], state: EntryFilterState, sortBy: SortKey, fungibleDeficitByKey: Record<string, number>) {
  return sortResourceEntries(applyEntryFilters(entries, state), sortBy, fungibleDeficitByKey);
}
