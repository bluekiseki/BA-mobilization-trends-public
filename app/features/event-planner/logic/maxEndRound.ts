/** What one round of a minigame pays out, keyed like `Item_123`. */
export type RoundRewards = Record<string, number>;

// Shortfalls this small are rounding noise from taking fractional averages out and adding them back.
const EPS = 1e-6;

interface MaxEndRoundInput {
  /** Balance per item id after everything planned, including the rounds `start..plannedEnd`. */
  remaining: Record<number, number>;
  /** First round of the planned range. */
  start: number;
  /** Last round of the currently planned range (below `start` when the range is empty). */
  plannedEnd: number;
  /** The round that repeats; every round from here on pays the same. */
  loopRound: number;
  /** Rewards of a round no greater than `loopRound`. */
  rewardsAt: (round: number) => RoundRewards;
}

/**
 * End round for a round-based minigame's "max" button.
 *
 * The planned rounds are taken back out of `remaining` first, so the answer does not depend on the end round set
 * before pressing the button. From `start`, every one-time round (below `loopRound`) is played, then just enough
 * repeat rounds to cover every shortfall the repeat round pays for. Returns `start - 1` (an empty range) when nothing
 * past `start` is needed.
 */
export function maxEndRound({ remaining, start, plannedEnd, loopRound, rewardsAt }: MaxEndRoundInput): number {
  const balance: Record<string, number> = {};
  for (const [id, amount] of Object.entries(remaining)) balance[`Item_${id}`] = amount;
  // `times` rounds paying like `round`; a multiplier rather than a loop, so a huge planned range cannot stall the page.
  const add = (round: number, times: number) => {
    for (const [key, amount] of Object.entries(rewardsAt(Math.min(round, loopRound)))) if (key in balance) balance[key] += times * amount;
  };
  // Take the planned rounds back out: the one-time ones individually, the repeat ones all at once.
  for (let round = start; round <= Math.min(plannedEnd, loopRound - 1); round++) add(round, -1);
  const plannedRepeats = plannedEnd - Math.max(start, loopRound) + 1;
  if (plannedRepeats > 0) add(loopRound, -plannedRepeats);

  const lastOneTime = Math.max(start, loopRound) - 1;
  for (let round = start; round <= lastOneTime; round++) add(round, 1);

  // Counted directly rather than one round at a time, so a huge shortfall cannot stall the page.
  const repeat = rewardsAt(loopRound);
  let repeats = 0;
  for (const [key, amount] of Object.entries(balance)) {
    const perRound = repeat[key] ?? 0;
    if (perRound > 0 && amount < -EPS && Number.isFinite(amount)) repeats = Math.max(repeats, Math.ceil(-amount / perRound - EPS));
  }
  return lastOneTime + repeats;
}
