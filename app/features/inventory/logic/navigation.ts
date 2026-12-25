export interface NavigableKeysInput {
  groupByStudent: boolean;
  studentGroups: { entries: { key: string }[] }[];
  /** Keys of the matrices shown, one after another; empty in every other view. */
  matrixKeys: string[];
  /** The flat list shown: below the matrices, only what they leave out. */
  listedEntries: { key: string }[];
}

/** The item keys Tab / Shift-Tab can step through, in the order the current view shows them. */
export function buildNavigableKeys({ groupByStudent, studentGroups, matrixKeys, listedEntries }: NavigableKeysInput): string[] {
  if (groupByStudent) return Array.from(new Set(studentGroups.flatMap((g) => g.entries.map((e) => e.key))));
  return [...matrixKeys, ...listedEntries.map((e) => e.key)];
}
