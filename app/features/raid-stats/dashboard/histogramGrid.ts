function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}

export function scoreGrid(size: number, zero: number | undefined, perSecond: number, scores: readonly number[], timeLimit?: number) {
  if (zero === undefined || perSecond <= 0 || size * 2 > perSecond) {
    return { origin: 0, numerator: size, denominator: 1 };
  }

  // Keep the width rational so frame boundaries never drift across successive bins.
  const frames = (size * 30) / perSecond;
  if (frames >= 1) return { origin: zero, numerator: perSecond * Math.round(frames), denominator: 30 };
  const parts = Math.floor(1 / frames);
  const nearest = 1 / parts - frames <= frames - 1 / (parts + 1) ? parts : parts + 1;
  // The largest valid multiplier divides both the frame subdivision and every occupied bin index.
  const denominator = 30 * nearest;
  let multiplier = nearest;
  for (const score of scores) {
    if (multiplier === 1) break;
    const delta = timeLimit === undefined ? score - zero : zero - score;
    if (timeLimit !== undefined && delta >= timeLimit * perSecond) continue;
    const index = Math.floor((delta * denominator) / perSecond);
    multiplier = gcd(multiplier, Math.abs(index));
  }
  return { origin: zero, numerator: perSecond, denominator: denominator / multiplier };
}

export function formatHistogramTime(seconds: number) {
  const ms = Math.round(seconds * 1000);
  const minutes = String(Math.floor(ms / 60000)).padStart(2, '0');
  const rest = String(Math.floor(ms / 1000) % 60).padStart(2, '0');
  return `${minutes}:${rest}.${String(ms % 1000).padStart(3, '0')}`;
}

// Keep short gaps without allocating every empty bin between distant clusters.
export function visibleBinIndices(indices: Iterable<number>, maxGap: number) {
  const sorted = Array.from(indices).sort((a, b) => a - b);
  const result: number[] = [];
  for (const index of sorted) {
    const previous = result.at(-1);
    if (previous !== undefined && index - previous - 1 <= maxGap) {
      for (let gap = previous + 1; gap < index; gap++) result.push(gap);
    }
    result.push(index);
  }
  return result;
}

export const MAX_HISTOGRAM_BINS = 800;

export function integerBinWidth(base: number, scale: number) {
  return Math.max(1, Math.round(base * scale));
}
