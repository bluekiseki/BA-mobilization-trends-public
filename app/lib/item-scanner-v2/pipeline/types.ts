// Types of the browser-portable recognition pipeline (no Node APIs anywhere under src/pipeline).
import type { Match, Placement, Ref } from '../iconMatcher.ts';
import type { Card } from '../rarityBand.ts';

/** Everything the matcher needs that is learned or prepared offline. */
export interface Models {
  refs: Ref[];
  placements: { item: Placement; equipment: Placement };
  /** Mean band colour (R, G, B) of the cards of rarity 0..3. */
  rarityCentroids: number[][];
  /** Inverse of the pooled class covariance of the band colour (Mahalanobis distance); plain Euclidean distance when absent. */
  raritySigmaInv?: number[][];
  /** Rarity (0..3) of every reference key. */
  rarityOfKey: Record<string, number>;
  /** Median card geometry over the training cells (mask of the cached prefilter reference features). */
  /** Optional synthetic cell image (CROP_W x CROP_H RGB: card art + icon) per reference key; when present the prefilter takes its reference features from it. */
  synth?: Map<string, Uint8Array>;
  /** Precomputed prefilter reference features per key (from the synthetic cells); takes precedence over `synth`. Shipped instead of the images. */
  refFeatures?: Map<string, { n: number; hist: Float32Array; mean: Float32Array } | null>;
  typicalCard: { aL: number; aR: number; top: number; bottom: number; slope: number };
}

/** One grid cell of a frame, already cut to the matcher crop (CROP_W x CROP_H RGB). */
export interface CellInput {
  px: Uint8Array;
  card: Card | null;
  /** Cell centre in frame coordinates: the position-shift calibration is a line over these. */
  cx: number;
  cy: number;
}

export interface CellResult {
  matches: Match[];
  /** True when the image had no usable position calibration and the cell was searched blind. */
  fallback: boolean;
  /** Candidate counts: after the rarity filter and after the prefilter. */
  pool: number;
  kept: number;
  /** Keys of the candidates that were actually searched (for diagnostics). */
  candidates: string[];
  /** Predicted card rarity (0..3 = N, R, SR, SSR) that selected the candidate pool. */
  rarity: number;
  /** Prefilter score of every candidate of the pool (only with the `trace` option). */
  scores?: Record<string, number>;
  /** Position shift (crop px) the matches were scored at. */
  shift?: { dx: number; dy: number };
  /** Score terms of the `explainKeys` that are among the candidates. */
  parts?: Record<string, { ncc: number; dist: number; penalty: number; iconPixels: number; fgPixels: number; total: number; dx: number; dy: number }>;
}

export interface PipelineOptions {
  colorWeight: number;
  calibrationCells: number;
  /** Each calibration search starts from the shift found for the previous calibration cell instead of the nominal placement. */
  seedCalibration: boolean;
  /** Frames of one sequence: keep the last fitted shift line and only verify it on a few cells (0 = always calibrate in full). */
  verifyCells: number;
  /** A verification cell must land within this many px of the line's prediction. */
  verifyTolerance: number;
  keep: number;
  spiralThreshold: number;
  /** Weight of the observed-foreground term (0 = off). */
  foregroundWeight: number;
  foregroundDistance: number;
  foregroundBottom: number;
  /** Card art per rarity in crop coordinates: when given, the whole card interior (not only foreground-like pixels) is compared, uncovered pixels against the card art. */
  bgImages?: Uint8Array[];
  /** Cell background as a fitted vertical profile (true) or the mean colour of the band (false). */
  gradientBackground: boolean;
  /** Keep the per-candidate prefilter scores in the results (diagnostics, a little slower). */
  trace: boolean;
  /** ECC-style refinement of the best `topK` matches (position and icon scale from the used shift) with the real score; off when absent. */
  refine?: {
    topK: number;
    /** References that are never re-aligned. */ skip?: (key: string) => boolean;
    /** Largest move (crop px) and scale change from the start pose; unlimited when absent. */ maxShift?: number;
    maxScale?: number;
    /** Look-alike groups (null = none): when the top 3 matches hold a group, its further matches up to `similarK` are scored at the pose already found for that group, without a new alignment. */ similar?: {
      group: (key: string) => string | null;
      similarK: number;
    };
  };
  /** Diagnostics: for these reference keys the score terms at the used position are put in `parts` of every result. */
  explainKeys?: string[];
  /** Diagnostics: called for every cell after matching with a scorer for any candidate at a pose (icon scale multiplier and extra offset from the used shift). */
  probe?: (
    cell: import('./types.ts').CellInput,
    list: import('../iconMatcher.ts').Ref[],
    shift: { dx: number; dy: number },
    scoreAt: (ref: import('../iconMatcher.ts').Ref, scale: number, dx: number, dy: number) => number,
  ) => void;
  prefilter: {
    enabled: boolean;
    /** Threshold on the normalised sq(hist + t16) score before the multiplier; undefined = the value fitted for the reference kind (synthetic or analytic). */ maxScore?: number;
    multiplier: number;
    minKeep: number;
  };
}

function process_seed(): boolean {
  return typeof process === 'undefined' ? true : process.env.SEED !== '0';
}
export const defaultOptions: PipelineOptions = {
  colorWeight: 2,
  calibrationCells: 8,
  seedCalibration: process_seed(),
  verifyCells: typeof process === 'undefined' ? 2 : Number(process.env.VERIFY ?? 2),
  verifyTolerance: typeof process === 'undefined' ? 1.5 : Number(process.env.VTOL ?? 1.5),
  keep: 20,
  spiralThreshold: 0.65,
  foregroundWeight: 0.5,
  foregroundDistance: 45,
  foregroundBottom: 0.25,
  gradientBackground: true,
  trace: false,
  prefilter: { enabled: true, multiplier: 1.1, minKeep: 10 },
};
/** T = smallest threshold that keeps the true icon of every labelled cell (3482 + 3376 stills, 8307 video frames cells; one outlier cell sets the video value). */
export const FITTED_T = { synthetic: 0.552, analytic: 1.041 };
