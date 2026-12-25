/** Star value on one line: 1-5 for ★, then 7-10 for UE1-UE4 (6 is skipped, as there is no game state for it). */
export const toStarValue = (star: number, uw: number): number => (uw === 0 ? star : uw + 6);
