import { describe, it, expect } from 'vitest';
import { buildResourceEntries, buildStudentResourceGroups, getDisplayAmount, searchStudentGroups, sortResourceEntries, type ResourceEntry, type StudentResourceGroup } from './inventoryDashboard';
import { addToInventory, sumIncomeByKey } from './inventoryView';
import { calcLevelNeeds } from '../../../utils/calculatedGrowthNeeds';
import { compactPoolDeficit, FUNGIBLE_POOLS } from '../../../utils/groupMaterialNeeds';
import type { GrowthPlan } from '~/types/growthPlan';
import type { IconInfos, Student, StudentData } from '~/types/plannerData';

// Minimal growth-plan stat block. Only `level` differs from its target in these tests — every
// other field is held equal so calculatedGrowthNeeds' other cost branches (equipment/skill/gear/
// potential/star/uw) all short-circuit on their own current>=target checks and never touch
// student data we haven't bothered to fill in below.
const statBlock = (level: number) => ({
  level,
  star: 1,
  uw: 0,
  uwLevel: 0,
  ex: 1,
  normal: 1,
  passive: 1,
  sub: 1,
  affection: 1,
  equipment: [0, 0, 0] as [number, number, number],
  gear: 0,
  potential: { hp: 0, atk: 0, heal: 0 },
});

const makePlan = (studentId: number, fromLevel: number, toLevel: number): GrowthPlan => ({
  uuid: `plan-${studentId}`,
  studentId,
  current: { ...statBlock(fromLevel), eleph: 0, affectionExp: 0 },
  target: statBlock(toLevel),
  includedInEvents: [],
  useEligmaForStar: false,
  eligmaInfo: { price: 0, stock: 0 },
  isSelected: true,
});

// Only the fields calculatedGrowthNeeds' current===target-gated branches would otherwise need are
// filled in with real values; the rest are irrelevant here since those branches never run (see
// statBlock above), so this is deliberately not a full Student fixture.
const makeStudent = (id: number, name: string): Student =>
  ({
    Id: id,
    Name: name,
    Equipment: ['Hat', 'Hairpin', 'Watch'],
    SkillExMaterial: [],
    SkillExMaterialAmount: [],
    SkillMaterial: [],
    SkillMaterialAmount: [],
    PotentialMaterial: 0,
    Gear: {},
  }) as unknown as Student;

const makeEntry = (key: string, owned: number): ResourceEntry => ({
  key,
  category: key.split('_')[0],
  id: key.split('_')[1],
  itemType: 'ExpGrowth',
  itemTypes: ['ExpGrowth'],
  rarity: 0,
  owned,
  incoming: 0,
  needed: 0,
  name: key,
  school: null,
  tacticRole: null,
  squadType: null,
  shopCategories: [],
  tags: [],
});

describe('buildStudentResourceGroups', () => {
  it('keeps a fungible-pool tier in the group even when this student needs none of that specific tier', () => {
    // A big enough level jump that calcLevelNeeds allocates from the top report tier down —
    // in practice this means studentNeeds ends up wanting Item_13/Item_12/etc., not Item_10.
    const TARGET_LEVEL = 60;
    const studentNeeds = calcLevelNeeds(0, TARGET_LEVEL);
    expect(studentNeeds['Item_13']).toBeGreaterThan(0); // sanity check: this scenario needs the top tier

    // Shared inventory holds only low-tier reports, deliberately not enough to fully cover the need.
    const pool = FUNGIBLE_POOLS.xpReports[0];
    const requiredXp = pool.keys.reduce((sum, key, i) => sum + (studentNeeds[key] ?? 0) * pool.xpPer[i], 0);
    const ownedItem10 = Math.floor(requiredXp / pool.xpPer[0] / 2); // roughly half covered, in the bottom tier only
    const sharedInventory = { Item_10: ownedItem10 };

    const students: StudentData = { 10001: makeStudent(10001, 'Test Student') };
    const plans = [makePlan(10001, 0, TARGET_LEVEL)];
    // Full catalog the page would normally pass in — every report tier, regardless of whether
    // this specific student's own `needed` for that tier happens to be 0.
    const filteredEntries = ['Item_10', 'Item_11', 'Item_12', 'Item_13'].map((k) => makeEntry(k, k === 'Item_10' ? ownedItem10 : 0));

    const groups = buildStudentResourceGroups(plans, students, filteredEntries, sharedInventory);
    expect(groups).toHaveLength(1);
    const group = groups[0];

    // Item_13 (needed>0 for this student) obviously survives the filter; the regression this
    // guards against is Item_10 (needed=0 for this student) being dropped even though the shared
    // pool has active demand and could actually cover part of it.
    const keys = group.entries.map((e) => e.key);
    expect(keys).toContain('Item_13');
    expect(keys).toContain('Item_10');

    // The pool-corrected deficit matches compactPoolDeficit applied to the same (shared inventory,
    // studentNeeds) pair directly — buildStudentResourceGroups should just be wiring that
    // already-tested calculation to per-student data, not reimplementing it differently.
    const expectedDeficit = compactPoolDeficit(pool, sharedInventory, studentNeeds);
    const expectedByKey = Object.fromEntries(expectedDeficit.map(({ key, amount }) => [key, amount]));
    for (const key of pool.keys) {
      expect(group.fungibleDeficitByKey[key]).toBe(expectedByKey[key] ?? 0);
    }
  });

  it("lists the unique weapon materials of the student's own series", () => {
    const students: StudentData = { 10001: { ...makeStudent(10001, 'Test Student'), WeaponType: 'SR' } };
    const plan = makePlan(10001, 5, 5);
    plan.current.uwLevel = 1;
    plan.target.uwLevel = 30;
    const uwKeys = FUNGIBLE_POOLS.uwGrowth.flatMap((pool) => pool.keys);
    const groups = buildStudentResourceGroups(
      [plan],
      students,
      uwKeys.map((key) => makeEntry(key, 0)),
      {},
    );
    expect(groups).toHaveLength(1);
    const listed = groups[0].entries.filter((entry) => entry.needed > 0).map((entry) => entry.key);
    expect(listed.length).toBeGreaterThan(0);
    // Every listed tier with a need belongs to one series (the student's own), and the shortfall shows on some tier.
    expect(FUNGIBLE_POOLS.uwGrowth.some((pool) => listed.every((key) => pool.keys.includes(key)))).toBe(true);
    expect(groups[0].entries.some((entry) => (groups[0].fungibleDeficitByKey[entry.key] ?? 0) > 0)).toBe(true);
  });

  it('omits a fungible pool entirely when this student has no demand from it at all', () => {
    const students: StudentData = { 10001: makeStudent(10001, 'Test Student') };
    const plans = [makePlan(10001, 5, 5)]; // no level change -> no report demand at all
    const sharedInventory = { Item_10: 190 };
    const filteredEntries = [makeEntry('Item_10', 190), makeEntry('Item_11', 0)];

    const groups = buildStudentResourceGroups(plans, students, filteredEntries, sharedInventory);
    // No uwDemand (uwLevel unchanged) and no report demand -> this student contributes no group at all.
    expect(groups).toHaveLength(0);
  });
});

describe('expected income in goal comparison', () => {
  it('counts incoming toward diff and deficit but not owned', () => {
    expect(getDisplayAmount(10, 50, 'owned', 30)).toBe(10);
    expect(getDisplayAmount(10, 50, 'diff', 30)).toBe(-10);
    expect(getDisplayAmount(10, 50, 'deficit', 30)).toBe(10);
    expect(getDisplayAmount(10, 50, 'deficit', 45)).toBe(0);
    expect(getDisplayAmount(10, 50, 'deficit')).toBe(40);
  });

  it('sorts by the deficit left after expected income', () => {
    const covered = { ...makeEntry('Item_1', 0), needed: 100, incoming: 100 };
    const short = { ...makeEntry('Item_2', 0), needed: 10 };
    expect(sortResourceEntries([covered, short], 'deficit').map((e) => e.key)).toEqual(['Item_2', 'Item_1']);
  });

  it('sums income per key and adds it to the inventory', () => {
    const income = {
      Item_100: [
        { id: 'a', kind: 'event' as const, name: 'A', date: '2027-01-01', amount: 3, prediction: false },
        { id: 'b', kind: 'raid' as const, name: 'B', date: '2027-02-01', amount: 4, prediction: true },
      ],
      Item_101: [],
    };
    const totals = sumIncomeByKey(income);
    expect(totals).toEqual({ Item_100: 7 });
    expect(addToInventory({ Item_100: 1, Item_5: 2 }, totals)).toEqual({ Item_100: 8, Item_5: 2 });
  });
});

describe('buildResourceEntries time-limited items', () => {
  const icons = {
    Item: {
      '7': { ItemCategory: 0, Rarity: 0, TagsStr: [] },
      '80267': { ItemCategory: 0, Rarity: 0, TagsStr: [], ExpirationDateTime: '2025-09-10 11:00:00' },
      '85447': { ItemCategory: 0, Rarity: 0, TagsStr: [], ExpirationDateTime: '2027-01-10 11:00:00' },
    },
  } as unknown as IconInfos;

  it('leaves time-limited items out of the catalog, whatever their date', () => {
    expect(buildResourceEntries(icons, {}, {}, {}, 'ko', {}).map((entry) => entry.key)).toEqual(['Item_7']);
  });
});

describe('searchStudentGroups', () => {
  const group = (name: string, keys: string[]): StudentResourceGroup => ({
    studentId: 1,
    name,
    entries: keys.map((key) => ({ ...makeEntry(key, 0), name: key })),
    uwDemand: null,
    fungibleDeficitByKey: {},
    fungibleDiffByKey: {},
    fungibleNeededByKey: {},
    summaryPools: [],
  });
  const includes = (target: string, query: string) => target.includes(query);

  it('keeps every item of a student found by name, and only the matching items of the others', () => {
    const groups = [group('Aris', ['Item_10', 'Item_11']), group('Yuzu', ['Item_10', 'Item_12'])];
    expect(searchStudentGroups(groups, 'Aris', includes).map((g) => [g.name, g.entries.length])).toEqual([['Aris', 2]]);
    expect(searchStudentGroups(groups, 'Item_12', includes).map((g) => [g.name, g.entries.map((e) => e.key)])).toEqual([['Yuzu', ['Item_12']]]);
    expect(searchStudentGroups(groups, ' ', includes)).toBe(groups);
  });
});
