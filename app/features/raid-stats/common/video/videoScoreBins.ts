import { MAX_HISTOGRAM_BINS, visibleBinIndices } from '../../dashboard/histogramGrid';

interface ScoredVideo {
  score: number;
  difficulty: string;
}

export interface VideoScoreBin {
  x0: number;
  x1: number;
  count: number;
  difficulty?: string;
}

export function videoScoreBins(scores: ScoredVideo[], viewportWidth: number, requestedScale: number) {
  let min = Infinity;
  let max = -Infinity;
  for (const { score } of scores) {
    min = Math.min(min, score);
    max = Math.max(max, score);
  }
  if (min >= max) return { bins: [], canHalve: false, scale: 1 };

  // Compress gaps only on the automatic grid. Reapplying the gap threshold after
  // each split would remove empty children and change the visible score ranges.
  const keepGap = Math.max(2, Math.round(viewportWidth / 400));
  let baseWidth = Math.max(Math.round((max - min) / (viewportWidth * 4) / 500) * 500, 500);
  const baseIndices = () => visibleBinIndices(new Set(scores.map(({ score }) => Math.floor(score / baseWidth))), keepGap);
  let indices = baseIndices();
  while (indices.length > MAX_HISTOGRAM_BINS) {
    baseWidth *= 2;
    indices = baseIndices();
  }

  // A filter change can increase the number of visible bins at the current scale.
  let scale = requestedScale;
  while (baseWidth * scale < 1 || indices.length / scale > MAX_HISTOGRAM_BINS) scale *= 2;
  const width = baseWidth * scale;
  const canHalve = width >= 2 && (indices.length * 2) / scale <= MAX_HISTOGRAM_BINS;
  if (scale < 1) {
    indices = indices.flatMap((index) => Array.from({ length: 1 / scale }, (_, offset) => index / scale + offset));
  } else if (scale > 1) {
    indices = [...new Set(indices.map((index) => Math.floor(index / scale)))];
  }

  const filled = new Map<number, Map<string, number>>();
  for (const { score, difficulty } of scores) {
    const index = Math.floor(score / width);
    const counts = filled.get(index) ?? new Map<string, number>();
    counts.set(difficulty, (counts.get(difficulty) ?? 0) + 1);
    filled.set(index, counts);
  }

  const bins: VideoScoreBin[] = indices.map((index) => {
    let count = 0;
    let best = 0;
    let difficulty: string | undefined;
    for (const [name, n] of filled.get(index) ?? []) {
      count += n;
      if (n > best) {
        difficulty = name;
        best = n;
      }
    }
    // Keep half-point boundaries exact until converting to integer score labels.
    return { x0: Math.ceil(index * width), x1: Math.ceil((index + 1) * width), count, difficulty };
  });
  return { bins, canHalve, scale };
}
