import { describe, expect, it } from 'vitest';
import type { ResourceEntry } from './inventoryDashboard';
import { applyEntryFilters, buildFilterOptions, summarizeFacets, type EntryFilterState } from './entryFilters';

const entry = (id: string, patch: Partial<ResourceEntry>): ResourceEntry => ({
  key: `Item_${id}`,
  category: 'Item',
  id,
  itemType: 'Material',
  itemTypes: ['Material'],
  rarity: 0,
  owned: 1,
  incoming: 0,
  needed: 0,
  name: `item ${id}`,
  school: null,
  tacticRole: null,
  squadType: null,
  shopCategories: [],
  tags: [],
  ...patch,
});

const state = (patch: Partial<EntryFilterState> = {}): EntryFilterState => ({
  selectedTypes: new Set(),
  selectedSchools: new Set(),
  selectedRoles: new Set(),
  selectedSquads: new Set(),
  selectedShopCategories: new Set(),
  selectedTags: new Set(),
  selectedRarities: new Set(),
  onlyNonZero: false,
  displayMode: 'owned',
  searchQuery: '',
  matcher: (target, query) => target.includes(query),
  poolVisibleKeys: new Set(),
  ...patch,
});

const entries = [
  entry('1', { itemTypes: ['TechNote'], school: 'Gehenna', rarity: 1 }),
  entry('2', { itemTypes: ['TechNote'], school: 'Trinity', rarity: 3 }),
  entry('3', { itemTypes: ['Coin'], rarity: 3, shopCategories: [10] }),
  entry('4', { itemTypes: ['Coin'], owned: 0 }),
];
const ids = (list: ResourceEntry[]) => list.map((e) => e.id);

describe('entry filters', () => {
  it('lets entries without a school through the school filter, but not entries without a shop category', () => {
    expect(ids(applyEntryFilters(entries, state({ selectedSchools: new Set(['Gehenna']) })))).toEqual(['1', '3', '4']);
    expect(ids(applyEntryFilters(entries, state({ selectedShopCategories: new Set(['10']) })))).toEqual(['3']);
  });

  it('combines the search and the owned-only toggle', () => {
    expect(ids(applyEntryFilters(entries, state({ onlyNonZero: true })))).toEqual(['1', '2', '3']);
    expect(ids(applyEntryFilters(entries, state({ onlyNonZero: true, poolVisibleKeys: new Set(['Item_4']) })))).toEqual(['1', '2', '3', '4']);
    expect(ids(applyEntryFilters(entries, state({ searchQuery: ' item 2 ' })))).toEqual(['2']);
  });

  it('counts each option under the other filters only', () => {
    const { counts, icons } = summarizeFacets(entries, state({ selectedTypes: new Set(['TechNote']), selectedRarities: new Set(['3']) }));
    expect(counts.types).toEqual({ TechNote: 1, Coin: 1 });
    expect(counts.rarities).toEqual({ 1: 1, 3: 1 });
    expect(counts.schools).toEqual({ Trinity: 1 });
    expect(icons.types).toEqual({ TechNote: 'Item_2', Coin: 'Item_3' });
  });

  it('keeps a selected option listed when nothing matches it', () => {
    const filter = state({ selectedTypes: new Set(['Coin']), selectedSchools: new Set(['Gehenna']) });
    expect(buildFilterOptions(summarizeFacets(entries, filter), filter, (school) => school).schools).toEqual([{ value: 'Gehenna', label: 'Gehenna' }]);
  });
});
