export const ICON_DISCARD_THRESHOLD = 0.7;
/** A reading between these floors and the discard threshold is still kept when the runner-up is far behind. */
export const ICON_RESCUE_MIN_SCORE = 0.5;
export const ICON_RESCUE_MIN_MARGIN = 0.5;
/** A reading that is not rescued but has at least this margin (and score >= ICON_RESCUE_MIN_SCORE) is kept as uncertain for manual review. */
export const ICON_REVIEW_MIN_MARGIN = 0.4;

/** True when a low-scored reading is rescued by its margin to the runner-up (score >= 0.5 and margin >= 0.5). */
export function isMarginRescued(score: number | undefined, margin: number | undefined): boolean {
  return score !== undefined && margin !== undefined && Number.isFinite(score) && Number.isFinite(margin) && score >= ICON_RESCUE_MIN_SCORE && margin >= ICON_RESCUE_MIN_MARGIN;
}

/** True when a reading with a score of 0.5 to 0.7 and a margin of 0.4 to 0.5 is kept, but only as an uncertain item for review. */
export function needsIconReview(score: number | undefined, margin: number | undefined): boolean {
  return (
    score !== undefined &&
    margin !== undefined &&
    Number.isFinite(score) &&
    Number.isFinite(margin) &&
    score >= ICON_RESCUE_MIN_SCORE &&
    score <= ICON_DISCARD_THRESHOLD &&
    margin >= ICON_REVIEW_MIN_MARGIN &&
    !isMarginRescued(score, margin)
  );
}

/** Keep a reading when its score is above 0.7, when it is rescued by its margin, or when it is a review candidate (see needsIconReview). */
export function passesIconDiscardThreshold(score: number | undefined, margin?: number): boolean {
  if (score === undefined || !Number.isFinite(score)) return false;
  return score > ICON_DISCARD_THRESHOLD || isMarginRescued(score, margin) || needsIconReview(score, margin);
}
