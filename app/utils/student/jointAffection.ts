import { calculateAffectionExp } from '~/utils/calculatedGrowthNeeds';
import { cumulativeAffectionExp, isFodderGift, normalGiftUnitValue, rankForTotalExp, SELECTION_BOX_ID } from '~/utils/student/affectionCalc';
import { allocateGifts } from '~/utils/student/giftAllocation';

type AffectionPlan = { current: { affection: number; affectionExp: number }; target: { affection: number } };
type GiftValue = { id: string; rarity: number; affectionPoints: number };

/** EXP from the current rank (and EXP into it) up to the target rank. */
export function affectionDeficit(plan: AffectionPlan): number {
  const { affection: from, affectionExp } = plan.current;
  return Math.max(0, calculateAffectionExp(from, plan.target.affection) - affectionExp);
}

/** Bond rank reached from `rank` (with `exp` into it) after `gained` more EXP, capped at `cap`. */
export function rankAfterExp(rank: number, exp: number, gained: number, cap: number): number {
  return Math.max(rank, rankForTotalExp((cumulativeAffectionExp[rank - 1] ?? 0) + exp + gained, cap));
}

export interface SharedGiftAllocation {
  /** Gift ids in allocation order; the selection box comes last. */
  giftIds: string[];
  /** Whole gifts handed to each student: counts[gift][student]. */
  counts: number[][];
  /** EXP counted toward each student's goal. */
  filledByStudent: number[];
  filled: number;
  /** EXP one selection box gives each student: their best normal gift. */
  boxValueByStudent: number[];
}

/** The gift options of the affection tab, applied to every student of a shared allocation. */
export interface SharedGiftOptions {
  /** Whether a student is given this gift (from that student's own list); a gift not given is worth nothing to that student. */
  isGiven?: (gift: GiftValue) => boolean;
  /** Crafts pairs of gifts worth less than half a best normal gift to every student into gifts that are worth one (like a selection box). */
  convert?: boolean;
  /** Owned conversion stones (one per craft); null means unlimited. */
  stoneLimit?: number | null;
}

/**
 * Shares the owned gifts between students with their own gift lists and EXP goals, so the EXP counted toward the goals is as large as possible.
 * A selection box opens into any normal gift, so it is worth the student's best one (as in the affection tab).
 * With conversion on, every craftable pair is crafted: the result only counts EXP up to the goals, so crafting more never lowers it.
 */
export function allocateSharedGifts(
  lists: readonly (readonly GiftValue[])[],
  deficits: readonly number[],
  ownedOf: (giftId: string) => number,
  selectionBoxes: number,
  options: SharedGiftOptions = {},
): SharedGiftAllocation {
  const { isGiven = () => true, convert = false, stoneLimit = null } = options;
  const giftLists = lists.map((list) => list.filter((gift) => Number(gift.id) !== SELECTION_BOX_ID));
  const giftIds = [...new Set(giftLists.flatMap((list) => list.map((gift) => gift.id)))];
  const entries = giftIds.map((giftId) => giftLists.map((list) => list.find((gift) => gift.id === giftId)));
  const value = entries.map((row) => row.map((gift) => (gift && isGiven(gift) ? gift.affectionPoints : 0)));
  const owned = giftIds.map(ownedOf);
  const unit = giftLists.map(normalGiftUnitValue);
  let boxes = selectionBoxes;
  if (convert) {
    // Same fodder rule as the affection tab, required for every student: a given gift worth less than half a best normal gift,
    // or a normal gift that is not given (flower bouquets excepted)
    const fodder = [...giftIds.keys()]
      .filter((g) => entries[g].every((gift, s) => isFodderGift({ id: giftIds[g], rarity: gift?.rarity, given: value[g][s] > 0, points: value[g][s] }, unit[s])))
      .sort((a, b) => Math.max(...value[a]) - Math.max(...value[b]));
    let stones = stoneLimit ?? Infinity;
    for (const g of fodder) {
      const crafts = Math.min(Math.floor(owned[g] / 2), stones);
      owned[g] -= crafts * 2;
      boxes += crafts;
      stones -= crafts;
    }
  }
  value.push(unit);
  owned.push(boxes);
  const { counts, filled } = allocateGifts({ deficits: [...deficits], owned, value });
  const filledByStudent = deficits.map((deficit, s) =>
    Math.min(
      deficit,
      counts.reduce((sum, row, g) => sum + row[s] * value[g][s], 0),
    ),
  );
  return { giftIds: [...giftIds, String(SELECTION_BOX_ID)], counts, filledByStudent, filled, boxValueByStudent: unit };
}
