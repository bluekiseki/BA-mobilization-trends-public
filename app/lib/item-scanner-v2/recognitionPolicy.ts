export const ICON_DISCARD_THRESHOLD = 0.7;

export function passesIconDiscardThreshold(score: number | undefined): boolean {
  return score !== undefined && Number.isFinite(score) && score > ICON_DISCARD_THRESHOLD;
}
