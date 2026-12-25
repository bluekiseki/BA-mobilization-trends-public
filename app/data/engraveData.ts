/** Deep consultation ("engrave" in the game data): 45 levels in order, then one extra step that raises the EX skill cap. */
export const ENGRAVE_MAX_LEVEL = 45;
/** The step after the last level, open only to the students listed under `exLimitBreak`. */
export const ENGRAVE_EX_LIMIT_BREAK = ENGRAVE_MAX_LEVEL + 1;
/** Levels at which each counseling topic ends. */
export const ENGRAVE_TOPIC_ENDS = [15, 30, 45] as const;

export const ENGRAVE_LIMIT_BREAK_COST = { credits: 5000000, eleph: 120 } as const;

/** Item ids are `10010000 + grade * 100 + color`: grade 0-3, color 1-4 by the student's attack type. */
export const ENGRAVE_ITEM_BASE_ID = 10010000;
export const ENGRAVE_COLOR_BY_BULLET_TYPE: Partial<Record<string, 1 | 2 | 3 | 4>> = { Explosion: 1, Mystic: 2, Pierce: 3, Sonic: 4 };

/** Cost of levels 1-45, the same for every student: [credits, grade 0, grade 1, grade 2, grade 3]. */
export const engraveLevelCost: readonly (readonly [number, number, number, number, number])[] = [
  [47000, 86, 0, 0, 0],
  [51000, 107, 0, 0, 0],
  [56000, 86, 0, 0, 0],
  [62000, 129, 0, 0, 0],
  [68000, 86, 0, 0, 0],
  [75000, 107, 0, 0, 0],
  [82000, 86, 0, 0, 0],
  [90000, 86, 0, 0, 0],
  [99000, 129, 0, 0, 0],
  [108000, 115, 37, 0, 0],
  [119000, 115, 37, 0, 0],
  [130000, 144, 46, 0, 0],
  [143000, 115, 37, 0, 0],
  [157000, 115, 37, 0, 0],
  [172000, 230, 74, 0, 0],
  [189000, 115, 37, 0, 0],
  [208000, 144, 46, 0, 0],
  [228000, 115, 37, 0, 0],
  [250000, 172, 56, 0, 0],
  [274000, 115, 37, 0, 0],
  [301000, 144, 46, 0, 0],
  [331000, 115, 37, 0, 0],
  [363000, 115, 37, 0, 0],
  [398000, 172, 56, 0, 0],
  [437000, 0, 73, 30, 0],
  [480000, 0, 73, 30, 0],
  [526000, 0, 91, 37, 0],
  [578000, 0, 73, 30, 0],
  [634000, 0, 73, 30, 0],
  [696000, 0, 145, 59, 0],
  [764000, 0, 73, 30, 0],
  [838000, 0, 91, 37, 0],
  [920000, 0, 73, 30, 0],
  [1010000, 0, 109, 44, 0],
  [1108000, 0, 73, 30, 0],
  [1216000, 0, 91, 37, 0],
  [1335000, 0, 73, 30, 0],
  [1465000, 0, 73, 30, 0],
  [1608000, 0, 109, 44, 0],
  [1765000, 0, 0, 109, 61],
  [1937000, 0, 0, 109, 61],
  [2126000, 0, 0, 136, 76],
  [2333000, 0, 0, 109, 61],
  [2561000, 0, 0, 109, 61],
  [2810000, 0, 0, 217, 122],
];
