// The column groups of the growth table that the reader can hide, in table order, with the number of columns each spans
export const COLUMN_GROUPS = [
  'basicCurrent',
  'basicTarget',
  'skillsCurrent',
  'skillsTarget',
  'equipmentCurrent',
  'equipmentTarget',
  'potentialCurrent',
  'potentialTarget',
  'engraveCurrent',
  'engraveTarget',
  'etc',
] as const;
export type ColumnGroup = (typeof COLUMN_GROUPS)[number];

export const COLUMN_GROUP_SPANS: Record<ColumnGroup, number> = {
  // The recruit checkbox leads the current stats: whether the student is owned is part of the current state
  basicCurrent: 6,
  basicTarget: 4,
  skillsCurrent: 4,
  skillsTarget: 4,
  equipmentCurrent: 4,
  equipmentTarget: 4,
  potentialCurrent: 3,
  potentialTarget: 3,
  engraveCurrent: 1,
  engraveTarget: 1,
  etc: 5,
};

/** The known groups of a saved value, in table order; anything else shows every group. */
export const cleanColumnGroups = (value: unknown): ColumnGroup[] => (Array.isArray(value) ? COLUMN_GROUPS.filter((group) => value.includes(group)) : []);

/** The hidden groups after showing or hiding one, in table order. */
export const toggleColumnGroup = (hidden: readonly ColumnGroup[], group: ColumnGroup): ColumnGroup[] => COLUMN_GROUPS.filter((candidate) => (candidate === group) !== hidden.includes(candidate));

// Hiding is done in CSS (app.css): the table carries `hide-<group>` and every cell of a group `cg-<group>`
export const columnGroupCellClasses = (td: string) => Object.fromEntries(COLUMN_GROUPS.map((group) => [group, `${td} cg-${group}`])) as Record<ColumnGroup, string>;
export const hiddenColumnGroupsClass = (hidden: readonly ColumnGroup[]) => hidden.map((group) => `hide-${group}`).join(' ');

/** The columns the shown groups span together, for the row that stands in for a student without a plan. */
export const shownColumnSpan = (hidden: readonly ColumnGroup[]) => COLUMN_GROUPS.reduce((sum, group) => sum + (hidden.includes(group) ? 0 : COLUMN_GROUP_SPANS[group]), 0);
