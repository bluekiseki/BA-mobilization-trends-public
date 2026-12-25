import { ENGRAVE_ITEM_BASE_ID } from '~/data/engraveData';
import type { DungeonStages } from '~/utils/dungeonFarming';

/** AP of one Virtual Aptitude Test run, every difficulty alike. Sweeps cost the same and have no daily limit. */
export const TACTICAL_RELAY_RUN_AP = 20;
export const TACTICAL_RELAY_MAX_DIFFICULTY = 3;
/** The KR patch (patch.csv titleEn) that opens the version with these drops; the beta before it paid coins only. */
export const TACTICAL_RELAY_PATCH = 'Virtual Aptitude Test (Official Update)';

// Expected drops of a run that reaches the last wave (6 / 9 / 12): the deep consultation materials by grade, then the
// universal blueprint boxes. The stage of an attack type drops the materials of its color; the amounts are the same.
const DROPS_BY_DIFFICULTY: readonly { materials: readonly number[]; boxes: number }[] = [
  { materials: [6.54, 3.32], boxes: 5.53 },
  { materials: [9.23, 4.69, 3.2], boxes: 18.53 },
  { materials: [10.97, 5.57, 3.76, 1.26], boxes: 104.65 },
];
const COLORS = [1, 2, 3, 4];
// A box opens into one of the nine universal blueprints with equal chance.
const BLUEPRINT_KEYS = Array.from({ length: 9 }, (_, index) => `Equipment_${501000 + index * 1000}`);

/** Stages by material color, lowest difficulty first, in the shape of the bounty and scrimmage stages. */
export const TACTICAL_RELAY_STAGES: DungeonStages = Object.fromEntries(
  COLORS.map((color) => [
    String(color),
    DROPS_BY_DIFFICULTY.map(({ materials, boxes }, index) => ({
      difficulty: index + 1,
      stageId: index + 1,
      drops: {
        ...Object.fromEntries(materials.map((amount, grade) => [`Item_${ENGRAVE_ITEM_BASE_ID + grade * 100 + color}`, amount])),
        ...Object.fromEntries(BLUEPRINT_KEYS.map((key) => [key, boxes / BLUEPRINT_KEYS.length])),
      },
    })),
  ]),
);
