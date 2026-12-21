// Pure-JS inventory grid detector: panel background color + gap periodicity, no ML model.

export interface RgbaImage {
  data: Uint8ClampedArray | Uint8Array;
  width: number;
  height: number;
}

/**
 * Card sides found from the panel-colour mask around one cell. The card leans right ("/"): its sides follow
 * x(y) = a - y * CARD_SLOPE (tan(theta) = 5.6 from the horizontal). A null side means the card runs past the visible area there.
 * Positions are in source pixels (image coordinates); `slopeL`/`slopeR` are the slopes least squares gives, to check the 1/5.6.
 */
export interface CardEdges {
  aL: number | null;
  aR: number | null;
  top: number | null;
  bottom: number | null;
  /** Estimated top/bottom rows of the whole card, outside the visible part when the cell is cut by the panel edge. */
  topFull: number | null;
  bottomFull: number | null;
  slopeL: number | null;
  slopeR: number | null;
}
export const CARD_SLOPE = 1 / 5.6;
/** Set `enabled` to false to skip the card side detection (scan, full-resolution refinement and consensus), e.g. to time it. */
export const cardEdgeConfig = { enabled: true };
/** Card width and height as a fraction of the grid pitch (v1 YOLO box convention is 1.078 / 0.957 of the pitch). */
const CARD_W_PER_PITCH = 0.917;
const CARD_H_PER_PITCH = 0.924;

export interface GridResult {
  /** List panel bounds in source pixels. */
  roi: { x: number; y: number; w: number; h: number };
  /** Distance between neighbouring card gaps, in source pixels. */
  pitchX: number;
  pitchY: number;
  /** Source-pixel position of the first gap line inside the ROI along each axis. */
  originX: number;
  originY: number;
  /** Gap line width in source pixels. */
  gapX: number;
  gapY: number;
  /** RMS deviation of measured gap centers from the fitted grid, in source pixels. Large means an unreliable fit. */
  residualX: number;
  residualY: number;
  /** Card rectangles in source pixels; `partial` marks rows cut by the top/bottom of the list panel. */
  cells: Array<{
    x: number;
    y: number;
    w: number;
    h: number;
    partial: boolean;
    empty: boolean;
    cutTop: number;
    cutBottom: number;
    card: CardEdges;
    cutSide: 'top' | 'bottom' | null;
    cardFinal: CardEdges;
  }>;
}

const WORK_SIZE = 800;
const MASK_DIST = 9;
const BLUR_RADIUS = 15;
const DENSITY_MIN = 0.08;
const DENSITY_MIN_COUNT = new Uint16Array((BLUR_RADIUS * 2 + 1) ** 2 + 1);
for (let area = 1; area < DENSITY_MIN_COUNT.length; area++) DENSITY_MIN_COUNT[area] = Math.floor(area * DENSITY_MIN) + 1;

interface Work {
  w: number;
  h: number;
  rgb: Uint8Array;
  scale: number;
}

type DiagnosticJson = string | number | boolean | null | DiagnosticJson[] | { [key: string]: DiagnosticJson };

export interface VideoGridDiagnostic {
  frameIndex: number;
  kind: 'initial' | 'reacquire' | 'full' | 'reuse' | 'x-only' | 'y-only';
  reason: string;
  image: { width: number; height: number };
  anchorBefore: {
    bounds: { x: number; y: number; w: number; h: number };
    work: { width: number; height: number };
    scaleToSource: number;
    pitchX: number;
    phaseX: number;
    seedPitchX: number;
    gapX: number;
    rmsX: number;
    validGapIndices: number[];
    pitchY: number;
    seedPitchY: number;
    phaseY: null;
    gapY: number;
    rmsY: number;
    cellCount: number;
    columnCount: number;
    columnGapCount: number;
    columnScore: number;
    rowScore: number;
    wideRow: boolean;
    axes: { x: { lines: Array<{ index: number; roiPosition: number; workPosition: number; sourcePosition: number }> }; y: { phase: null; lines: null } };
  } | null;
  events: Array<{ stage: string; [key: string]: DiagnosticJson }>;
  final: { detected: boolean; cellCount: number | null; anchorUpdated: boolean; anchorReset: boolean; grid: DiagnosticJson | null };
  stats: {
    full: number;
    initialFull: number;
    reused: number;
    scheduledFull: number;
    failureFull: number;
    xOnly: number;
    yOnly: number;
    commonFailure: number;
    bothAxisFailure: number;
    partialRecoveryFailure: number;
  };
}

export type VideoGridDiagnosticCallback = (diagnostic: VideoGridDiagnostic) => void;

/** Accept up to one candidate row of cell-count drift, using the measured candidate width. */
export function cellCountWithinOneRow(anchorCellCount: number, currentCellCount: number, currentColumnCount: number): boolean {
  return (
    Number.isInteger(currentColumnCount) &&
    currentColumnCount > 0 &&
    Number.isFinite(anchorCellCount) &&
    Number.isFinite(currentCellCount) &&
    Math.abs(currentCellCount - anchorCellCount) <= currentColumnCount
  );
}

interface GridDetectionTrace {
  failedAt: string | null;
  bounds: { x: number; y: number; w: number; h: number } | null;
  xCandidate: { pitch: number; phase: number; score: number; count: number } | null;
  yCandidate: { pitch: number; phase: number; score: number; wideRow: boolean } | null;
  refineX: boolean | null;
  refineY: boolean | null;
  geometry: DiagnosticJson | null;
  sourceOutput: DiagnosticJson | null;
}

interface DownscaleCache {
  sourceWidth: number;
  sourceHeight: number;
  w: number;
  h: number;
  xOffsets: Int32Array;
  xn: Uint8Array;
  yOffsets: Int32Array;
  yn: Uint8Array;
  rgb: Uint8Array;
}

// detectGrid is synchronous and Work never escapes it, so one last-size cache safely reuses
// coordinate maps and scratch pixels across consecutive video frames without retaining frames.
let downscaleCache: DownscaleCache | null = null;

/** Downscale to a working size so every later step is resolution independent; samples at most 3x3 source pixels per output pixel. */
function downscale(img: RgbaImage, region?: { x: number; y: number; w: number; h: number }): Work {
  const scale = Math.min(1, WORK_SIZE / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  let cache = downscaleCache;
  if (!cache || cache.sourceWidth !== img.width || cache.sourceHeight !== img.height || cache.w !== w || cache.h !== h) {
    const xOffsets = new Int32Array(w * 3);
    const xn = new Uint8Array(w);
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor((x * img.width) / w);
      const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * img.width) / w));
      const n = Math.min(3, x1 - x0);
      xn[x] = n;
      for (let i = 0; i < n; i++) xOffsets[x * 3 + i] = (x0 + Math.floor(((i + 0.5) * (x1 - x0)) / n)) * 4;
    }
    const yOffsets = new Int32Array(h * 3);
    const yn = new Uint8Array(h);
    for (let y = 0; y < h; y++) {
      const y0 = Math.floor((y * img.height) / h);
      const y1 = Math.max(y0 + 1, Math.floor(((y + 1) * img.height) / h));
      const n = Math.min(3, y1 - y0);
      yn[y] = n;
      for (let j = 0; j < n; j++) yOffsets[y * 3 + j] = (y0 + Math.floor(((j + 0.5) * (y1 - y0)) / n)) * img.width * 4;
    }
    cache = { sourceWidth: img.width, sourceHeight: img.height, w, h, xOffsets, xn, yOffsets, yn, rgb: new Uint8Array(w * h * 3) };
    downscaleCache = cache;
  }
  const { rgb, xOffsets, xn, yOffsets, yn } = cache;
  const yStart = region?.y ?? 0;
  const yEnd = region ? Math.min(h, region.y + region.h) : h;
  const xStart = region?.x ?? 0;
  const xEnd = region ? Math.min(w, region.x + region.w) : w;
  for (let y = yStart; y < yEnd; y++) {
    const ny = yn[y];
    const yBase = y * 3;
    for (let x = xStart; x < xEnd; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      const nx = xn[x];
      const xBase = x * 3;
      for (let j = 0; j < ny; j++) {
        const row = yOffsets[yBase + j];
        let k = row + xOffsets[xBase];
        r += img.data[k];
        g += img.data[k + 1];
        b += img.data[k + 2];
        k = row + xOffsets[xBase + 1];
        if (nx > 1) {
          r += img.data[k];
          g += img.data[k + 1];
          b += img.data[k + 2];
        }
        k = row + xOffsets[xBase + 2];
        if (nx > 2) {
          r += img.data[k];
          g += img.data[k + 1];
          b += img.data[k + 2];
        }
      }
      const n = nx * ny;
      const o = (y * w + x) * 3;
      rgb[o] = r / n;
      rgb[o + 1] = g / n;
      rgb[o + 2] = b / n;
    }
  }
  return { w, h, rgb, scale: w / img.width };
}

const srgbToLinear = (c: number): number => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const labF = (t: number): number => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);

/** OpenCV-style 8-bit Lab: L scaled to 0..255, a/b offset by 128. */
function toLab(r: number, g: number, b: number, out: Float32Array, o: number): void {
  const lr = LINEAR[r];
  const lg = LINEAR[g];
  const lb = LINEAR[b];
  const x = (0.412453 * lr + 0.35758 * lg + 0.180423 * lb) / 0.950456;
  const y = 0.212671 * lr + 0.71516 * lg + 0.072169 * lb;
  const z = (0.019334 * lr + 0.119193 * lg + 0.950227 * lb) / 1.088754;
  const fy = labF(y);
  out[o] = (y > 0.008856 ? 116 * fy - 16 : 903.3 * y) * (255 / 100);
  out[o + 1] = 500 * (labF(x) - fy) + 128;
  out[o + 2] = 200 * (fy - labF(z)) + 128;
}

const LAB_CACHE_SIZE = 1 << 16;
const LAB_CACHE_MASK = LAB_CACHE_SIZE - 1;
const labCacheKeys = new Uint32Array(LAB_CACHE_SIZE);
const labCacheL = new Float32Array(LAB_CACHE_SIZE);
const labCacheA = new Float32Array(LAB_CACHE_SIZE);
const labCacheB = new Float32Array(LAB_CACHE_SIZE);

function toLabCached(r: number, g: number, b: number, out: Float32Array, o: number): void {
  const key = (r << 16) | (g << 8) | b;
  const storedKey = key + 1;
  const slot = Math.imul(key, 0x9e3779b1) & LAB_CACHE_MASK;
  if (labCacheKeys[slot] === storedKey) {
    out[o] = labCacheL[slot];
    out[o + 1] = labCacheA[slot];
    out[o + 2] = labCacheB[slot];
    return;
  }
  toLab(r, g, b, out, o);
  labCacheKeys[slot] = storedKey;
  labCacheL[slot] = out[o];
  labCacheA[slot] = out[o + 1];
  labCacheB[slot] = out[o + 2];
}

/** OpenCV-style hue component (H in 0..180); panel filtering does not need saturation or value. */
function toHue(r: number, g: number, b: number): number {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d > 0) {
    if (max === r) h = (60 * (g - b)) / d;
    else if (max === g) h = 120 + (60 * (b - r)) / d;
    else h = 240 + (60 * (r - g)) / d;
    if (h < 0) h += 360;
  }
  return h / 2;
}

const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};

const LINEAR = new Float32Array(256).map((_, i) => srgbToLinear(i));
// Pixels whose channels all lie within this distance of the panel color are the only ones worth a Lab conversion.
const PREFILTER = 32;

interface PanelMaskScratch {
  n: number;
  winIdx: Uint32Array;
  winLab: [Float32Array, Float32Array, Float32Array];
  winRgb: [Uint8Array, Uint8Array, Uint8Array];
  capacity: number;
  mask: Uint8Array;
  lab: Float32Array;
}

let panelMaskScratch: PanelMaskScratch | null = null;
interface PanelColor {
  rgb: [number, number, number];
  lab: [number, number, number];
}

function getPanelMaskScratch(n: number): PanelMaskScratch {
  let scratch = panelMaskScratch;
  if (!scratch || scratch.n !== n) {
    scratch = {
      n,
      winIdx: new Uint32Array(n),
      winLab: [new Float32Array(0), new Float32Array(0), new Float32Array(0)],
      winRgb: [new Uint8Array(0), new Uint8Array(0), new Uint8Array(0)],
      capacity: 0,
      mask: new Uint8Array(n),
      lab: new Float32Array(3),
    };
    panelMaskScratch = scratch;
  }
  return scratch;
}

/** Mask of pixels close to the list-panel color (the gaps between cards). Null when no panel-like color exists. */
function panelMask(work: Work, onColor?: (color: PanelColor) => void): Uint8Array | null {
  const n = work.w * work.h;
  const rgb = work.rgb;
  const scratch = getPanelMaskScratch(n);
  // Pass 1: collect pixels inside the HSV window (cheap early rejects first) to find the panel color.
  const winIdx = scratch.winIdx;
  let winCount = 0;
  for (let i = 0; i < n; i++) {
    const r = rgb[i * 3];
    const g = rgb[i * 3 + 1];
    const b = rgb[i * 3 + 2];
    const max = r > g ? (r > b ? r : b) : g > b ? g : b;
    if (max < 165 || max > 225) continue;
    const min = r < g ? (r < b ? r : b) : g < b ? g : b;
    if ((255 * (max - min)) / max > 40) continue;
    const h = toHue(r, g, b);
    if (h >= 90 && h <= 108) winIdx[winCount++] = i;
  }
  if (winCount < n * 0.005) return null;
  if (winCount > scratch.capacity) {
    const capacity = Math.min(n, Math.max(winCount, scratch.capacity * 2, 16));
    scratch.winLab = [new Float32Array(capacity), new Float32Array(capacity), new Float32Array(capacity)];
    scratch.winRgb = [new Uint8Array(capacity), new Uint8Array(capacity), new Uint8Array(capacity)];
    scratch.capacity = capacity;
  }
  const lab = scratch.lab;
  const winLab = scratch.winLab;
  const winRgb = scratch.winRgb;
  for (let k = 0; k < winCount; k++) {
    const i = winIdx[k];
    toLabCached(rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2], lab, 0);
    for (let c = 0; c < 3; c++) {
      winLab[c][k] = lab[c];
      winRgb[c][k] = rgb[i * 3 + c];
    }
  }
  const mid = Math.floor(winCount / 2);
  const ref: number[] = [];
  const refRgb: number[] = [];
  for (let c = 0; c < 3; c++) {
    ref.push(winLab[c].subarray(0, winCount).sort()[mid]);
    refRgb.push(winRgb[c].subarray(0, winCount).sort()[mid]);
  }
  onColor?.({ rgb: [refRgb[0], refRgb[1], refRgb[2]], lab: [ref[0], ref[1], ref[2]] });
  // Pass 2: Lab distance, but only for pixels that survive a cheap RGB prefilter.
  const mask = scratch.mask;
  mask.fill(0);
  for (let i = 0; i < n; i++) {
    const r = rgb[i * 3];
    const g = rgb[i * 3 + 1];
    const b = rgb[i * 3 + 2];
    if (Math.abs(r - refRgb[0]) > PREFILTER || Math.abs(g - refRgb[1]) > PREFILTER || Math.abs(b - refRgb[2]) > PREFILTER) continue;
    toLabCached(r, g, b, lab, 0);
    if (Math.hypot(lab[0] - ref[0], lab[1] - ref[1], lab[2] - ref[2]) < MASK_DIST) mask[i] = 1;
  }
  return mask;
}

function panelMaskForColor(work: Work, color: PanelColor, region?: { x: number; y: number; w: number; h: number }): Uint8Array {
  const n = work.w * work.h;
  const scratch = getPanelMaskScratch(n);
  const mask = scratch.mask;
  const lab = scratch.lab;
  const rgb = work.rgb;
  mask.fill(0);
  const x0 = region?.x ?? 0;
  const x1 = region ? Math.min(work.w, region.x + region.w) : work.w;
  const y0 = region?.y ?? 0;
  const y1 = region ? Math.min(work.h, region.y + region.h) : work.h;
  for (let y = y0; y < y1; y++) {
    let i = y * work.w + x0;
    for (let x = x0; x < x1; x++, i++) {
      const r = rgb[i * 3];
      const g = rgb[i * 3 + 1];
      const b = rgb[i * 3 + 2];
      if (Math.abs(r - color.rgb[0]) > PREFILTER || Math.abs(g - color.rgb[1]) > PREFILTER || Math.abs(b - color.rgb[2]) > PREFILTER) continue;
      toLabCached(r, g, b, lab, 0);
      if (Math.hypot(lab[0] - color.lab[0], lab[1] - color.lab[1], lab[2] - color.lab[2]) < MASK_DIST) mask[i] = 1;
    }
  }
  return mask;
}

/** Bounding box of the largest dense blob of the box-blurred mask. */
interface BoundsScratch {
  w: number;
  h: number;
  integral: Float64Array;
  dense: Uint8Array;
  seen: Uint8Array;
  stack: number[];
  x0: Uint16Array;
  x1: Uint16Array;
  xWidth: Uint8Array;
  y0: Uint16Array;
  y1: Uint16Array;
  yHeight: Uint8Array;
}
let boundsScratch: BoundsScratch | null = null;

function panelBounds(mask: Uint8Array, w: number, h: number): { x: number; y: number; w: number; h: number } | null {
  const n = w * h;
  let scratch = boundsScratch;
  if (!scratch || scratch.w !== w || scratch.h !== h) {
    const x0 = new Uint16Array(w);
    const x1 = new Uint16Array(w);
    const xWidth = new Uint8Array(w);
    const y0 = new Uint16Array(h);
    const y1 = new Uint16Array(h);
    const yHeight = new Uint8Array(h);
    for (let x = 0; x < w; x++) {
      x0[x] = Math.max(0, x - BLUR_RADIUS);
      x1[x] = Math.min(w, x + BLUR_RADIUS + 1);
      xWidth[x] = x1[x] - x0[x];
    }
    for (let y = 0; y < h; y++) {
      y0[y] = Math.max(0, y - BLUR_RADIUS);
      y1[y] = Math.min(h, y + BLUR_RADIUS + 1);
      yHeight[y] = y1[y] - y0[y];
    }
    scratch = { w, h, integral: new Float64Array((w + 1) * (h + 1)), dense: new Uint8Array(n), seen: new Uint8Array(n), stack: [], x0, x1, xWidth, y0, y1, yHeight };
    boundsScratch = scratch;
  }
  const { integral, dense, seen, stack, x0, x1, xWidth, y0, y1, yHeight } = scratch;
  const stride = w + 1;
  integral.fill(0, 0, stride);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    const integralRow = (y + 1) * stride;
    const previousRow = y * stride;
    let rowSum = 0;
    integral[integralRow] = 0;
    for (let x = 0; x < w; x++) {
      rowSum += mask[row + x];
      integral[integralRow + x + 1] = integral[previousRow + x + 1] + rowSum;
    }
  }
  for (let y = 0; y < h; y++) {
    const top = y0[y];
    const bottom = y1[y];
    const height = yHeight[y];
    for (let x = 0; x < w; x++) {
      const left = x0[x];
      const right = x1[x];
      const sum = integral[bottom * stride + right] - integral[top * stride + right] - integral[bottom * stride + left] + integral[top * stride + left];
      dense[y * w + x] = sum >= DENSITY_MIN_COUNT[height * xWidth[x]] ? 1 : 0;
    }
  }
  seen.fill(0);
  let best: { x: number; y: number; w: number; h: number; area: number } | null = null;
  stack.length = 0;
  for (let start = 0; start < dense.length; start++) {
    if (!dense[start] || seen[start]) continue;
    let minX = w;
    let minY = h;
    let maxX = 0;
    let maxY = 0;
    let area = 0;
    seen[start] = 1;
    stack.push(start);
    while (stack.length) {
      const p = stack.pop() as number;
      const px = p % w;
      const py = (p - px) / w;
      area++;
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
      // 8-connectivity: thin gap lines touch diagonally, and 4-connectivity would split the panel into fragments.
      for (let dy = -1; dy <= 1; dy++) {
        const ny = py + dy;
        if (ny < 0 || ny >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = px + dx;
          if (nx < 0 || nx >= w || (dx === 0 && dy === 0)) continue;
          const q = ny * w + nx;
          if (dense[q] && !seen[q]) {
            seen[q] = 1;
            stack.push(q);
          }
        }
      }
    }
    if (!best || area > best.area) best = { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1, area };
  }
  return best;
}

/** Lowest row pitch tried, as a fraction of the first column pitch estimate. */
// Tuning knobs come from the environment in Node only; the browser build uses the defaults.
const ENV: Record<string, string | undefined> = typeof process === 'undefined' ? {} : process.env;
const ROW_FIT = ENV.ROW_FIT !== '0';
const COL_FIT = ENV.COL_FIT !== '0';
/** Largest drift (position change per pixel) the regular-spacing fit may correct: the first pitch estimate can be a few percent off. */
/** Largest relative change the gap-centre fit may make to the comb pitch (0 = unclamped). */
const REFINE_CLAMP = Number(ENV.REFINE_CLAMP ?? 0.01);
const MAX_DRIFT = Number(ENV.MAX_DRIFT ?? 0.06);
const ROW_PITCH_MIN = Number(ENV.ROW_MIN ?? 0.8);
/** The wide row search replaces the usual one only when its comb score is higher by this much. */
const ROW_WIDE_MARGIN = Number(ENV.ROW_MARGIN ?? 0.15);

/** Comb search: the (pitch, phase) whose evenly spaced samples have the highest mean gap density. */
function periodic(profile: Float32Array, lo: number, hi: number): { pitch: number; phase: number; score: number; count: number } | null {
  let mean = 0;
  for (const v of profile) mean += v;
  mean /= profile.length;
  let best = -Infinity;
  let result: { pitch: number; phase: number; score: number; count: number } | null = null;
  for (let pitch = lo; pitch < hi; pitch += 0.25) {
    for (let phase = 0; phase < pitch; phase += 0.5) {
      let sum = 0;
      let count = 0;
      for (let x = phase; x < profile.length; x += pitch) {
        sum += profile[Math.trunc(x)] - mean;
        count++;
      }
      if (count < 3) continue;
      const score = sum / count;
      if (score > best) {
        best = score;
        result = { pitch, phase, score, count };
      }
    }
  }
  return result;
}

function periodicNearby(profile: Float32Array, lo: number, hi: number, center: number, radius: number): { pitch: number; phase: number; score: number; count: number } | null {
  const start = lo + Math.ceil((Math.max(lo, center - radius) - lo) / 0.25) * 0.25;
  const end = Math.min(hi, center + radius + 0.001);
  return start < end ? periodic(profile, start, end) : null;
}

const luminance = (img: RgbaImage, x: number, y: number): number => {
  const xi = Math.max(0, Math.min(img.width - 1, Math.round(x)));
  const yi = Math.max(0, Math.min(img.height - 1, Math.round(y)));
  const o = (yi * img.width + xi) * 4;
  return 0.299 * img.data[o] + 0.587 * img.data[o + 1] + 0.114 * img.data[o + 2];
};

/**
 * The mask works on a downscaled copy, so its edges are only good to about one work pixel (5 px of a 3000 px screenshot).
 * Each detected edge is moved to the strongest white-card / grey-panel brightness step within +-win source pixels.
 */
function refineEdges(img: RgbaImage, c: { x: number; y: number; w: number; h: number; card: CardEdges }, win: number): void {
  const e = c.card;
  const step = Math.max(2, Math.round(win / 3));
  // The panel colour must lie just outside the edge and must not lie just inside it, otherwise a step inside the card
  // (a badge, the blueprint paper, digits) could be mistaken for the card border.
  const PANEL = [0xc4, 0xcf, 0xd3];
  const PANEL_TOL = 30;
  const OFFSET = 5;
  const panelAt = (x: number, y: number): boolean => {
    const xi = Math.max(0, Math.min(img.width - 1, Math.round(x)));
    const yi = Math.max(0, Math.min(img.height - 1, Math.round(y)));
    const o = (yi * img.width + xi) * 4;
    return Math.hypot(img.data[o] - PANEL[0], img.data[o + 1] - PANEL[1], img.data[o + 2] - PANEL[2]) < PANEL_TOL;
  };
  const bandPanel = (y: number, xa: number, xb: number): number => {
    let n = 0;
    let hit = 0;
    for (let x = xa; x <= xb; x += 4) {
      n++;
      if (panelAt(x, y)) hit++;
    }
    return hit / n;
  };
  const hEdge = (y: number, kind: 'top' | 'bottom'): number => {
    const xa = c.x + c.w * 0.3;
    const xb = c.x + c.w * 0.7;
    const out = kind === 'bottom' ? OFFSET : -OFFSET;
    let best = y;
    let bv = -Infinity;
    for (let yy = Math.round(y - win); yy <= Math.round(y + win); yy++) {
      if (bandPanel(yy + out, xa, xb) < 0.7 || bandPanel(yy - out, xa, xb) > 0.3) continue;
      let a = 0;
      let b = 0;
      let n = 0;
      for (let x = xa; x <= xb; x += 2) {
        a += luminance(img, x, yy - step);
        b += luminance(img, x, yy + step);
        n++;
      }
      const d = kind === 'bottom' ? (a - b) / n : (b - a) / n;
      if (d > bv) {
        bv = d;
        best = yy;
      }
    }
    return best;
  };
  const vEdge = (a: number, kind: 'left' | 'right'): number => {
    const found: number[] = [];
    const y0 = e.top ?? c.y + c.h * 0.2;
    const y1 = e.bottom ?? c.y + c.h * 0.8;
    const out = kind === 'left' ? -OFFSET : OFFSET;
    for (let y = y0 + (y1 - y0) * 0.25; y < y0 + (y1 - y0) * 0.75; y += 2) {
      const xa = a - y * CARD_SLOPE;
      let best: number | null = null;
      let bv = -Infinity;
      for (let xx = Math.round(xa - win); xx <= Math.round(xa + win); xx++) {
        if (!panelAt(xx + out, y) || panelAt(xx - out, y)) continue;
        const d = kind === 'left' ? luminance(img, xx + step, y) - luminance(img, xx - step, y) : luminance(img, xx - step, y) - luminance(img, xx + step, y);
        if (d > bv) {
          bv = d;
          best = xx;
        }
      }
      if (best !== null) found.push(best + y * CARD_SLOPE);
    }
    return found.length >= 4 ? median(found) : a;
  };
  if (e.top !== null) e.top = e.topFull = hEdge(e.top, 'top');
  if (e.bottom !== null) e.bottom = e.bottomFull = hEdge(e.bottom, 'bottom');
  if (e.aL !== null) e.aL = vEdge(e.aL, 'left');
  if (e.aR !== null) e.aR = vEdge(e.aR, 'right');
}

/** Robust line v = a + b * t through (t, v) points: least squares, then up to 3 rounds dropping points further than `tol`. */
function robustLine(pts: Array<[number, number]>, tol: number, maxSlope: number): { a: number; b: number } | null {
  if (pts.length < 3) return null;
  const constant = { a: median(pts.map((p) => p[1])), b: 0 };
  let use = pts;
  let line = constant;
  for (let round = 0; round < 3; round++) {
    const mt = use.reduce((acc, p) => acc + p[0], 0) / use.length;
    const mv = use.reduce((acc, p) => acc + p[1], 0) / use.length;
    let num = 0;
    let den = 0;
    for (const [t, v] of use) {
      num += (t - mt) * (v - mv);
      den += (t - mt) ** 2;
    }
    const slope = den > 1e-9 ? num / den : 0;
    line = Math.abs(slope) <= maxSlope ? { a: mv - slope * mt, b: slope } : { a: median(use.map((p) => p[1])), b: 0 };
    const next = pts.filter((p) => Math.abs(p[1] - (line.a + line.b * p[0])) <= tol);
    if (next.length < 3) break;
    use = next;
  }
  return line;
}

const PANEL_RGB = [0xc4, 0xcf, 0xd3];
const PANEL_TOLERANCE = 30;
const isPanelPixel = (img: RgbaImage, x: number, y: number): boolean => {
  const xi = Math.max(0, Math.min(img.width - 1, Math.round(x)));
  const yi = Math.max(0, Math.min(img.height - 1, Math.round(y)));
  const o = (yi * img.width + xi) * 4;
  return Math.hypot(img.data[o] - PANEL_RGB[0], img.data[o + 1] - PANEL_RGB[1], img.data[o + 2] - PANEL_RGB[2]) < PANEL_TOLERANCE;
};

/**
 * Row edges from a whole row at once. The tops of all cards of a row lie on one horizontal line, so every candidate height is scored by how
 * much panel colour lies just above it and how little just below it, summed over sample columns of all cards in the row; one wrong card
 * (light paper that looks like the panel, a badge) cannot move the row. Same for the bottoms with above and below swapped.
 * The search covers +-10% of the pitch around the slot, which absorbs a pitch estimate that is a couple of percent off.
 */
function rowEdges(img: RgbaImage, members: number[], sx: number[], sy: number[], width: number, height: number, pitchY: number): { top: number | null; bottom: number | null } {
  const yMean = members.reduce((a, i) => a + sy[i], 0) / members.length;
  const range = Math.round(0.1 * pitchY);
  const XF = [0.3, 0.4, 0.5, 0.6, 0.7];
  // The edge row is the card's first (top) / last (bottom) non-panel row, border included: panel colour on the 4 rows just outside it, none on the 4 rows from it inward.
  const OUT = [1, 2, 3, 4];
  const IN = [0, 1, 2, 3];
  const best = (kind: 'top' | 'bottom'): { y: number; v: number } | null => {
    const center = kind === 'top' ? yMean - height / 2 : yMean + height / 2;
    const dir = kind === 'top' ? 1 : -1;
    let out: { y: number; v: number } | null = null;
    for (let y = Math.round(center) - range; y <= Math.round(center) + range; y++) {
      let outside = 0;
      let inside = 0;
      let n = 0;
      for (const i of members) {
        for (const xf of XF) {
          const x = sx[i] + (xf - 0.5) * width - (y - sy[i]) * CARD_SLOPE;
          for (let k = 0; k < OUT.length; k++) {
            if (isPanelPixel(img, x, y - dir * OUT[k])) outside++;
            if (isPanelPixel(img, x, y + dir * IN[k])) inside++;
            n++;
          }
        }
      }
      const v = (outside - inside) / n;
      if (out === null || v > out.v) out = { y, v };
    }
    return out && out.v >= 0.5 ? out : null;
  };
  const t = best('top');
  const b = best('bottom');
  if (t && b && Math.abs(b.y - t.y - height) > 0.05 * pitchY) return { top: null, bottom: null };
  return { top: t ? t.y : null, bottom: b ? b.y : null };
}

/**
 * Side edges from a whole column at once (the counterpart of rowEdges). The left sides of all cards of a column lie on one slanted line, so every
 * candidate x (at the slot centre height) is scored by how much panel colour lies just outside it and how little just inside it, summed over sample
 * heights of all cards in the column. The edge is the card's first (left) / last (right) non-panel column, border included. Searches +-10% of the pitch.
 */
function colEdges(img: RgbaImage, members: number[], sx: number[], sy: number[], width: number, height: number, pitchX: number): { left: number | null; right: number | null } {
  const xMean = members.reduce((a, i) => a + sx[i], 0) / members.length;
  const range = Math.round(0.1 * pitchX);
  const YF = [0.25, 0.35, 0.45, 0.55, 0.65, 0.75];
  const OUT = [1, 2, 3, 4];
  const IN = [0, 1, 2, 3];
  const best = (kind: 'left' | 'right'): { x: number; v: number } | null => {
    const center = kind === 'left' ? xMean - width / 2 : xMean + width / 2;
    const dir = kind === 'left' ? 1 : -1;
    let out: { x: number; v: number } | null = null;
    for (let x = Math.round(center) - range; x <= Math.round(center) + range; x++) {
      let outside = 0;
      let inside = 0;
      let n = 0;
      for (const i of members) {
        for (const yf of YF) {
          const y = sy[i] + (yf - 0.5) * height;
          // x is the edge at the slot centre height of this card; the side leans by CARD_SLOPE per row.
          const xe = x - (y - sy[i]) * CARD_SLOPE;
          for (let k = 0; k < OUT.length; k++) {
            if (isPanelPixel(img, xe - dir * OUT[k], y)) outside++;
            if (isPanelPixel(img, xe + dir * IN[k], y)) inside++;
            n++;
          }
        }
      }
      const v = (outside - inside) / n;
      if (out === null || v > out.v) out = { x, v };
    }
    return out && out.v >= 0.5 ? out : null;
  };
  const l = best('left');
  const r = best('right');
  if (l && r && Math.abs(r.x - l.x - width) > 0.06 * pitchX) return { left: null, right: null };
  return { left: l ? l.x : null, right: r ? r.x : null };
}

/**
 * The grid is regular, so where the card sits inside its slot follows one rule for the whole image. The per-cell detections
 * that agree with the expected card size and slot position vote; the vote positions (relative to the slot centre) are fitted
 * as a line over the column position (left/right sides) and over the row position (top/bottom rows), which absorbs a small
 * pitch error and ignores wrong detections. Every card, cut ones included, then reads its sides and rows off the rule at its
 * own slot centre. All cards have the same width and height (a fixed fraction of the pitch, see CARD_W_PER_PITCH), so a
 * missing edge is the other edge plus that size. A card cut by the panel edge keeps the rule's full extent (`topFull`/
 * `bottomFull`, estimated hidden part included); the visible `top`/`bottom` are limited to the cell's visible rectangle.
 */
function consensus<T extends { x: number; y: number; w: number; h: number; partial: boolean; card: CardEdges; cutSide: 'top' | 'bottom' | null; cutTop: number; cutBottom: number }>(
  cells: T[],
  pitchX: number,
  pitchY: number,
  img?: RgbaImage,
): Array<T & { cardFinal: CardEdges }> {
  const cellH = BOX_H_PER_PITCH * pitchY;
  // Slot centre: a cut cell's rectangle is shorter than the slot, so its centre comes from the edge that is real.
  const sx = cells.map((c) => c.x + c.w / 2);
  const sy = cells.map((c) => (c.cutSide === 'bottom' ? c.y + cellH / 2 : c.cutSide === 'top' ? c.y + c.h - cellH / 2 : c.y + c.h / 2));
  const idx = cells.map((_, i) => i);
  const full = idx.filter((i) => !cells[i].partial);
  const W0 = CARD_W_PER_PITCH * pitchX;
  const H0 = CARD_H_PER_PITCH * pitchY;
  const okWidth = (c: T): boolean => c.card.aL !== null && c.card.aR !== null && Math.abs(c.card.aR - c.card.aL - W0) <= 0.06 * pitchX;
  const okHeight = (c: T): boolean => !c.partial && c.card.top !== null && c.card.bottom !== null && Math.abs(c.card.bottom - c.card.top - H0) <= 0.03 * pitchY;
  const sizeOf = (vals: number[], prior: number, count: number): number => {
    if (vals.length < Math.max(3, 0.3 * count)) return prior;
    const m = median(vals);
    return Math.abs(m - prior) <= 0.04 * prior ? m : prior;
  };
  const width = sizeOf(
    idx.filter((i) => okWidth(cells[i])).map((i) => (cells[i].card.aR as number) - (cells[i].card.aL as number)),
    W0,
    cells.length,
  );
  const height = sizeOf(
    full.filter((i) => okHeight(cells[i])).map((i) => (cells[i].card.bottom as number) - (cells[i].card.top as number)),
    H0,
    full.length,
  );
  // Side votes: position of the slanted side at the slot centre, relative to the slot centre.
  const leftVotes: Array<[number, number]> = [];
  const rightVotes: Array<[number, number]> = [];
  for (const i of idx) {
    const c = cells[i];
    if (!okWidth(c)) continue;
    leftVotes.push([sx[i], (c.card.aL as number) - sy[i] * CARD_SLOPE - sx[i]]);
    rightVotes.push([sx[i], (c.card.aR as number) - sy[i] * CARD_SLOPE - sx[i]]);
  }
  // Row votes only count when they lie within 5% of the pitch of where the slot puts that edge (light cards blend into the panel).
  const topVotes: Array<[number, number]> = [];
  const bottomVotes: Array<[number, number]> = [];
  for (const i of full) {
    const c = cells[i];
    if (c.card.top !== null && Math.abs(c.card.top - (sy[i] - height / 2)) <= 0.05 * pitchY) topVotes.push([sy[i], c.card.top - sy[i]]);
    if (c.card.bottom !== null && Math.abs(c.card.bottom - (sy[i] + height / 2)) <= 0.05 * pitchY) bottomVotes.push([sy[i], c.card.bottom - sy[i]]);
  }
  // Whole-row edges replace the per-card votes when at least two rows could be read (per-card tops are unreliable on light cards).
  if (img && ROW_FIT) {
    const rows = new Map<number, number[]>();
    for (const i of full) rows.set(Math.round(sy[i] / pitchY), [...(rows.get(Math.round(sy[i] / pitchY)) ?? []), i]);
    const rt: Array<[number, number]> = [];
    const rb: Array<[number, number]> = [];
    let valid = 0;
    for (const members of rows.values()) {
      const e = rowEdges(img, members, sx, sy, width, height, pitchY);
      if (e.top === null || e.bottom === null) continue;
      valid++;
      for (const i of members) {
        rt.push([sy[i], e.top - sy[i]]);
        rb.push([sy[i], e.bottom - sy[i]]);
      }
    }
    if (valid >= 2) {
      topVotes.length = 0;
      bottomVotes.length = 0;
      topVotes.push(...rt);
      bottomVotes.push(...rb);
    }
  }
  // Whole-column edges replace the per-card side votes when at least two columns could be read (per-card scans follow content such as selection frames).
  if (img && COL_FIT) {
    const cols = new Map<number, number[]>();
    for (const i of full) cols.set(Math.round(sx[i] / pitchX), [...(cols.get(Math.round(sx[i] / pitchX)) ?? []), i]);
    const cl: Array<[number, number]> = [];
    const cr: Array<[number, number]> = [];
    let valid = 0;
    for (const members of cols.values()) {
      const e = colEdges(img, members, sx, sy, width, height, pitchX);
      if (e.left === null || e.right === null) continue;
      valid++;
      for (const i of members) {
        cl.push([sx[i], e.left - sx[i]]);
        cr.push([sx[i], e.right - sx[i]]);
      }
    }
    if (valid >= 2) {
      leftVotes.length = 0;
      rightVotes.length = 0;
      leftVotes.push(...cl);
      rightVotes.push(...cr);
    }
  }
  const lineL = robustLine(leftVotes, 0.012 * pitchX, MAX_DRIFT);
  const lineR = robustLine(rightVotes, 0.012 * pitchX, MAX_DRIFT);
  const lineT = robustLine(topVotes, 0.012 * pitchY, MAX_DRIFT);
  const lineB = robustLine(bottomVotes, 0.012 * pitchY, MAX_DRIFT);
  const at = (l: { a: number; b: number } | null, t: number): number | null => (l === null ? null : l.a + l.b * t);
  return cells.map((c, i) => {
    const l0 = at(lineL, sx[i]);
    const r0 = at(lineR, sx[i]);
    let aL: number;
    let aR: number;
    if (l0 === null && r0 === null) {
      aL = -width / 2;
      aR = width / 2;
    } else if (l0 === null) {
      aR = r0 as number;
      aL = aR - width;
    } else if (r0 === null) {
      aL = l0;
      aR = aL + width;
    } else if (Math.abs(r0 - l0 - width) > 0.04 * pitchX) {
      const mid = (l0 + r0) / 2;
      aL = mid - width / 2;
      aR = mid + width / 2;
    } else {
      aL = l0;
      aR = r0;
    }
    const t0 = at(lineT, sy[i]);
    const b0 = at(lineB, sy[i]);
    let top: number;
    let bottom: number;
    if (t0 !== null && b0 !== null) {
      const fits = Math.abs(b0 - t0 - height) <= 0.03 * pitchY;
      top = fits ? t0 : (t0 + b0) / 2 - height / 2;
      bottom = fits ? b0 : (t0 + b0) / 2 + height / 2;
    } else if (t0 !== null) {
      top = t0;
      bottom = t0 + height;
    } else if (b0 !== null) {
      bottom = b0;
      top = b0 - height;
    } else {
      top = -height / 2;
      bottom = height / 2;
    }
    const topFull = sy[i] + top;
    const bottomFull = sy[i] + bottom;
    return {
      ...c,
      cardFinal: {
        aL: aL + sx[i] + sy[i] * CARD_SLOPE,
        aR: aR + sx[i] + sy[i] * CARD_SLOPE,
        // Rows of the box that show the list header or footer are not card: the visible part starts below them, the estimated
        // whole card (topFull/bottomFull) is left as it is.
        top: Math.max(c.y + c.cutTop, topFull),
        bottom: Math.min(c.y + c.h - c.cutBottom, bottomFull),
        topFull,
        bottomFull,
        slopeL: null,
        slopeR: null,
      },
    };
  });
}

interface VideoAnchorFrame {
  sourceWidth: number;
  sourceHeight: number;
  workWidth: number;
  workHeight: number;
  scale: number;
  bounds: { x: number; y: number; w: number; h: number };
  pitchX: number;
  phaseX: number;
  seedPitchX: number;
  gapX: number;
  rmsX: number;
  validGapIndices: number[];
  pitchY: number;
  seedPitchY: number;
  gapY: number;
  rmsY: number;
  rowScore: number;
  columnScore: number;
  columnGapCount: number;
  cellCount: number;
  columnCount: number;
  wideRow: boolean;
  fixedX: boolean;
  reuseX: boolean;
  reuseY: boolean;
  color: PanelColor;
  boundaryIndices: number[];
}

function detectGridFull(
  img: RgbaImage,
  anchor?: VideoAnchorFrame,
  onAnchor?: (anchor: VideoAnchorFrame) => void,
  prepared?: { work: Work; mask: Uint8Array },
  trace?: GridDetectionTrace,
): GridResult | null {
  const work = prepared?.work ?? downscale(img, anchor?.bounds);
  let panelColor: PanelColor | null = null;
  const mask =
    prepared?.mask ??
    (anchor
      ? panelMaskForColor(work, anchor.color, anchor.bounds)
      : panelMask(work, (color) => {
          panelColor = color;
        }));
  if (!mask) {
    if (trace) trace.failedAt = 'mask-unavailable';
    return null;
  }
  if (anchor) panelColor = anchor.color;
  const bounds = anchor ? anchor.bounds : panelBounds(mask, work.w, work.h);
  if (!bounds || bounds.w < work.w * 0.1 || bounds.h < work.h * 0.1) {
    if (trace) {
      trace.failedAt = 'bounds-invalid';
      trace.bounds = bounds;
    }
    return null;
  }
  if (trace) trace.bounds = { ...bounds };

  const rowProfile = new Float32Array(bounds.h);
  for (let y = 0; y < bounds.h; y++) {
    let sum = 0;
    for (let x = 0; x < bounds.w; x++) sum += mask[(bounds.y + y) * work.w + bounds.x + x];
    rowProfile[y] = sum / bounds.w;
  }
  const fixedXAxis = anchor?.fixedX === true;
  let colProfile: Float32Array | null = null;
  let px: { pitch: number; phase: number; score: number; count: number } | null = null;
  if (fixedXAxis && anchor) {
    const mean = rowProfile.reduce((sum, value) => sum + value, 0) / rowProfile.length;
    let hits = 0;
    let samples = 0;
    const yStep = Math.max(1, Math.floor(bounds.h / 32));
    for (const gapIndex of anchor.validGapIndices) {
      const x = Math.round(anchor.phaseX + gapIndex * anchor.pitchX);
      if (x < 0 || x >= bounds.w) continue;
      for (let y = 0; y < bounds.h; y += yStep) {
        samples++;
        hits += mask[(bounds.y + y) * work.w + bounds.x + x];
      }
    }
    const score = samples === 0 ? -Infinity : hits / samples - mean;
    if (score < anchor.columnScore - 0.18) return null;
    px = { pitch: anchor.seedPitchX, phase: anchor.phaseX, score, count: anchor.validGapIndices.length };
  } else {
    // Horizontal gap rows are all gap pixels and would swamp the column profile, so columns are measured on card rows only.
    const cardRows: number[] = [];
    for (let y = 0; y < bounds.h; y++) if (rowProfile[y] < 0.5) cardRows.push(y);
    const useRows = cardRows.length > 5 ? cardRows : Array.from({ length: bounds.h }, (_, y) => y);
    colProfile = new Float32Array(bounds.w);
    for (let x = 0; x < bounds.w; x++) {
      let sum = 0;
      for (const y of useRows) sum += mask[(bounds.y + y) * work.w + bounds.x + x];
      colProfile[x] = sum / useRows.length;
    }
    px = anchor && anchor.reuseX ? periodicNearby(colProfile, bounds.w / 6.5, bounds.w / 4.2, anchor.seedPitchX, 2) : periodic(colProfile, bounds.w / 6.5, bounds.w / 4.2);
  }
  if (!px) {
    if (trace) trace.failedAt = 'x-periodicity-not-found';
    return null;
  }
  if (trace) trace.xCandidate = { ...px };
  // The first column pitch can be off by a few percent and row/column pitch ratios differ between screens (0.9 to 1.1), so search wide.
  const py0 =
    anchor && anchor.reuseY && !fixedXAxis
      ? anchor.wideRow
        ? periodic(rowProfile, px.pitch * 0.9, px.pitch * 1.25)
        : periodicNearby(rowProfile, px.pitch * 0.9, px.pitch * 1.25, anchor.seedPitchY, 2)
      : periodic(rowProfile, px.pitch * 0.9, px.pitch * 1.25);
  const pyW =
    anchor && anchor.reuseY && !fixedXAxis
      ? anchor.wideRow
        ? periodicNearby(rowProfile, px.pitch * ROW_PITCH_MIN, px.pitch * 1.25, anchor.seedPitchY, 2)
        : periodic(rowProfile, px.pitch * ROW_PITCH_MIN, px.pitch * 1.25)
      : periodic(rowProfile, px.pitch * ROW_PITCH_MIN, px.pitch * 1.25);
  // The usual range wins unless the wide range finds a clearly better comb (a screen whose first column pitch estimate was off by several percent).
  const py = py0 && pyW && pyW.score >= py0.score + ROW_WIDE_MARGIN ? pyW : py0;
  if (!py) {
    if (trace) trace.failedAt = 'y-periodicity-not-found';
    return null;
  }
  if (trace) trace.yCandidate = { pitch: py.pitch, phase: py.phase, score: py.score, wideRow: py === pyW };

  const rxFit =
    fixedXAxis && anchor
      ? { pitch: anchor.pitchX, phase: anchor.phaseX, gap: anchor.gapX, rms: anchor.rmsX, valid: new Set(anchor.validGapIndices) }
      : refine(colProfile as Float32Array, px.pitch, px.phase);
  const ry = refine(rowProfile, py.pitch, py.phase, REFINE_CLAMP);
  const rx = rxFit;
  if (trace) {
    trace.refineX = rx !== null;
    trace.refineY = ry !== null;
  }
  if (!rx || !ry) {
    if (trace) trace.failedAt = !rx ? 'x-refinement-failed' : 'y-refinement-failed';
    return null;
  }

  const s = work.scale;
  const workCells = buildCells(rx, ry, mask, work.w, bounds, rowProfile);
  const cells = workCells.map((c) => ({
    x: (bounds.x + c.x) / s,
    y: (bounds.y + c.y) / s,
    w: c.w / s,
    h: c.h / s,
    partial: c.partial,
    empty: c.empty,
    cutTop: c.cutTop / s,
    cutBottom: c.cutBottom / s,
    cutSide: c.cutSide,
    card: {
      // x_src = a_src - y_src * CARD_SLOPE: moving the line from ROI-local work px to image px adds the ROI offset.
      aL: c.card.aL === null ? null : (bounds.x + c.card.aL + bounds.y * CARD_SLOPE) / s,
      aR: c.card.aR === null ? null : (bounds.x + c.card.aR + bounds.y * CARD_SLOPE) / s,
      top: c.card.top === null ? null : (bounds.y + c.card.top) / s,
      bottom: c.card.bottom === null ? null : (bounds.y + c.card.bottom) / s,
      topFull: c.card.topFull === null ? null : (bounds.y + c.card.topFull) / s,
      bottomFull: c.card.bottomFull === null ? null : (bounds.y + c.card.bottomFull) / s,
      slopeL: c.card.slopeL,
      slopeR: c.card.slopeR,
    },
  }));
  if (cardEdgeConfig.enabled) for (const c of cells) refineEdges(img, c, 1.6 / s);
  const result: GridResult = {
    roi: { x: bounds.x / s, y: bounds.y / s, w: bounds.w / s, h: bounds.h / s },
    pitchX: rx.pitch / s,
    pitchY: ry.pitch / s,
    originX: (bounds.x + rx.phase) / s,
    originY: (bounds.y + ry.phase) / s,
    gapX: rx.gap / s,
    gapY: ry.gap / s,
    residualX: rx.rms / s,
    residualY: ry.rms / s,
    cells: cardEdgeConfig.enabled ? consensus(cells, rx.pitch / s, ry.pitch / s, img) : cells.map((c) => ({ ...c, cardFinal: NO_EDGES })),
  };
  if (trace) {
    trace.failedAt = null;
    trace.geometry = {
      coordinateSpace: 'work',
      bounds: { ...bounds },
      scaleToSource: 1 / s,
      axes: {
        x: {
          pitch: rx.pitch,
          phase: rx.phase,
          gap: rx.gap,
          rms: rx.rms,
          validGapIndices: [...rx.valid],
          lines: [...rx.valid].map((index) => ({
            index,
            roiPosition: rx.phase + index * rx.pitch,
            workPosition: bounds.x + rx.phase + index * rx.pitch,
            sourcePosition: (bounds.x + rx.phase + index * rx.pitch) / s,
          })),
        },
        y: {
          pitch: ry.pitch,
          phase: ry.phase,
          gap: ry.gap,
          rms: ry.rms,
          validGapIndices: [...ry.valid],
          lines: [...ry.valid].map((index) => ({
            index,
            roiPosition: ry.phase + index * ry.pitch,
            workPosition: bounds.y + ry.phase + index * ry.pitch,
            sourcePosition: (bounds.y + ry.phase + index * ry.pitch) / s,
          })),
        },
      },
      builtCells: workCells.map((cell) => ({
        x: bounds.x + cell.x,
        y: bounds.y + cell.y,
        w: cell.w,
        h: cell.h,
        partial: cell.partial,
        empty: cell.empty,
        cutTop: cell.cutTop,
        cutBottom: cell.cutBottom,
        cutSide: cell.cutSide,
      })),
    };
    trace.sourceOutput = {
      coordinateSpace: 'source',
      roi: result.roi,
      pitchX: result.pitchX,
      pitchY: result.pitchY,
      originX: result.originX,
      originY: result.originY,
      gapX: result.gapX,
      gapY: result.gapY,
      cells: result.cells.map((cell) => ({
        x: cell.x,
        y: cell.y,
        w: cell.w,
        h: cell.h,
        partial: cell.partial,
        empty: cell.empty,
        cutTop: cell.cutTop,
        cutBottom: cell.cutBottom,
        cutSide: cell.cutSide,
        card: diagnosticCardEdges(cell.card),
        cardFinal: diagnosticCardEdges(cell.cardFinal),
      })),
    };
  }
  if (onAnchor && panelColor) {
    const boundaryIndices: number[] = [];
    const seenBoundary = new Set<number>();
    const addBoundary = (x: number, y: number): void => {
      const index = y * work.w + x;
      if (mask[index] === 1 && !seenBoundary.has(index)) {
        seenBoundary.add(index);
        boundaryIndices.push(index);
      }
    };
    const yInset = Math.min(3, Math.floor(bounds.h / 4));
    const xInset = Math.min(2, Math.floor(bounds.w / 4));
    for (let x = bounds.x; x < bounds.x + bounds.w && boundaryIndices.length < 256; x += Math.max(1, Math.floor(bounds.w / 64))) {
      for (let d = -2; d <= 5; d++) {
        addBoundary(x, Math.max(bounds.y, Math.min(bounds.y + bounds.h - 1, bounds.y + yInset + d)));
        addBoundary(x, Math.max(bounds.y, Math.min(bounds.y + bounds.h - 1, bounds.y + bounds.h - 1 - yInset - d)));
      }
    }
    for (let y = bounds.y; y < bounds.y + bounds.h && boundaryIndices.length < 256; y += Math.max(1, Math.floor(bounds.h / 48))) {
      for (let d = -2; d <= 4; d++) {
        addBoundary(Math.max(bounds.x, Math.min(bounds.x + bounds.w - 1, bounds.x + xInset + d)), y);
        addBoundary(Math.max(bounds.x, Math.min(bounds.x + bounds.w - 1, bounds.x + bounds.w - 1 - xInset - d)), y);
      }
    }
    onAnchor({
      sourceWidth: img.width,
      sourceHeight: img.height,
      workWidth: work.w,
      workHeight: work.h,
      scale: work.scale,
      bounds: { ...bounds },
      pitchX: rx.pitch,
      phaseX: rx.phase,
      seedPitchX: px.pitch,
      gapX: rx.gap,
      rmsX: rx.rms,
      validGapIndices: [...rx.valid],
      pitchY: ry.pitch,
      seedPitchY: py.pitch,
      gapY: ry.gap,
      rmsY: ry.rms,
      rowScore: py.score,
      columnScore: px.score,
      columnGapCount: rx.valid.size,
      cellCount: result.cells.length,
      columnCount: Math.max(1, Math.floor(bounds.w / rx.pitch)),
      wideRow: pyW !== null && py0 !== null && pyW.score >= py0.score + ROW_WIDE_MARGIN,
      fixedX: false,
      reuseX: true,
      reuseY: true,
      color: panelColor,
      boundaryIndices,
    });
  }
  return result;
}

export function detectGrid(img: RgbaImage): GridResult | null {
  return detectGridFull(img);
}

export interface VideoGridDetector {
  detect(image: RgbaImage): GridResult | null;
  readonly stats: {
    full: number;
    initialFull: number;
    reused: number;
    scheduledFull: number;
    failureFull: number;
    anchorUpdates: number;
    xOnly: number;
    yOnly: number;
    commonFailure: number;
    bothAxisFailure: number;
    partialRecoveryFailure: number;
  };
  reset(): void;
}

export type VideoGridMode = 'fixed' | 'exponential' | 'failure-refresh' | 'fixed-x' | 'fixed-x-failure-refresh' | 'independent';

function medianNumber(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function mergeAnchor(frames: VideoAnchorFrame[], fixedX = false): VideoAnchorFrame {
  const first = frames[0];
  const medianField = (read: (frame: VideoAnchorFrame) => number): number => medianNumber(frames.map(read));
  return {
    sourceWidth: first.sourceWidth,
    sourceHeight: first.sourceHeight,
    workWidth: first.workWidth,
    workHeight: first.workHeight,
    scale: first.scale,
    bounds: {
      x: Math.round(medianField((f) => f.bounds.x)),
      y: Math.round(medianField((f) => f.bounds.y)),
      w: Math.round(medianField((f) => f.bounds.w)),
      h: Math.round(medianField((f) => f.bounds.h)),
    },
    pitchX: medianField((f) => f.pitchX),
    phaseX: medianField((f) => f.phaseX),
    seedPitchX: medianField((f) => f.seedPitchX),
    gapX: medianField((f) => f.gapX),
    rmsX: medianField((f) => f.rmsX),
    validGapIndices: first.validGapIndices,
    pitchY: medianField((f) => f.pitchY),
    seedPitchY: medianField((f) => f.seedPitchY),
    gapY: medianField((f) => f.gapY),
    rmsY: medianField((f) => f.rmsY),
    rowScore: medianField((f) => f.rowScore),
    columnScore: medianField((f) => f.columnScore),
    columnGapCount: Math.round(medianField((f) => f.columnGapCount)),
    cellCount: Math.round(medianField((f) => f.cellCount)),
    columnCount: Math.round(medianField((f) => f.columnCount)),
    wideRow: frames.filter((frame) => frame.wideRow).length >= Math.ceil(frames.length / 2),
    fixedX,
    reuseX: true,
    reuseY: true,
    color: {
      rgb: [0, 1, 2].map((c) => medianField((f) => f.color.rgb[c])) as [number, number, number],
      lab: [0, 1, 2].map((c) => medianField((f) => f.color.lab[c])) as [number, number, number],
    },
    boundaryIndices: first.boundaryIndices,
  };
}

function mergeIndependentAnchor(xFrames: VideoAnchorFrame[], yFrames: VideoAnchorFrame[], commonFrames: VideoAnchorFrame[]): VideoAnchorFrame {
  const x = mergeAnchor(xFrames);
  const y = mergeAnchor(yFrames);
  const common = mergeAnchor(commonFrames);
  return {
    ...common,
    pitchX: x.pitchX,
    phaseX: x.phaseX,
    seedPitchX: x.seedPitchX,
    gapX: x.gapX,
    rmsX: x.rmsX,
    validGapIndices: x.validGapIndices,
    columnScore: x.columnScore,
    columnGapCount: x.columnGapCount,
    columnCount: x.columnCount,
    pitchY: y.pitchY,
    seedPitchY: y.seedPitchY,
    gapY: y.gapY,
    rmsY: y.rmsY,
    rowScore: y.rowScore,
    wideRow: y.wideRow,
    fixedX: false,
    reuseX: true,
    reuseY: true,
  };
}

function diagnosticAnchor(anchor: VideoAnchorFrame | null): VideoGridDiagnostic['anchorBefore'] {
  if (!anchor) return null;
  return {
    bounds: { ...anchor.bounds },
    work: { width: anchor.workWidth, height: anchor.workHeight },
    scaleToSource: 1 / anchor.scale,
    pitchX: anchor.pitchX,
    phaseX: anchor.phaseX,
    seedPitchX: anchor.seedPitchX,
    gapX: anchor.gapX,
    rmsX: anchor.rmsX,
    validGapIndices: [...anchor.validGapIndices],
    pitchY: anchor.pitchY,
    seedPitchY: anchor.seedPitchY,
    phaseY: null,
    gapY: anchor.gapY,
    rmsY: anchor.rmsY,
    cellCount: anchor.cellCount,
    columnCount: anchor.columnCount,
    columnGapCount: anchor.columnGapCount,
    columnScore: anchor.columnScore,
    rowScore: anchor.rowScore,
    wideRow: anchor.wideRow,
    axes: {
      x: {
        lines: anchor.validGapIndices.map((index) => ({
          index,
          roiPosition: anchor.phaseX + index * anchor.pitchX,
          workPosition: anchor.bounds.x + anchor.phaseX + index * anchor.pitchX,
          sourcePosition: (anchor.bounds.x + anchor.phaseX + index * anchor.pitchX) / anchor.scale,
        })),
      },
      y: { phase: null, lines: null },
    },
  };
}

function emptyGridTrace(): GridDetectionTrace {
  return { failedAt: null, bounds: null, xCandidate: null, yCandidate: null, refineX: null, refineY: null, geometry: null, sourceOutput: null };
}

function gridTraceJson(trace: GridDetectionTrace): DiagnosticJson {
  return {
    failedAt: trace.failedAt,
    bounds: trace.bounds,
    xCandidate: trace.xCandidate,
    yCandidate: trace.yCandidate,
    refineX: trace.refineX,
    refineY: trace.refineY,
    geometry: trace.geometry,
    sourceOutput: trace.sourceOutput,
  };
}

function diagnosticCardEdges(edges: CardEdges): DiagnosticJson {
  return { aL: edges.aL, aR: edges.aR, top: edges.top, bottom: edges.bottom, topFull: edges.topFull, bottomFull: edges.bottomFull, slopeL: edges.slopeL, slopeR: edges.slopeR };
}

/** Stateful detector for stable video lists. Modes are opt-in; the default retains the five-frame anchor. */
export function createVideoGridDetector(mode: VideoGridMode = 'fixed', onDiagnostic?: VideoGridDiagnosticCallback): VideoGridDetector {
  const useFixedX = mode === 'fixed-x' || mode === 'fixed-x-failure-refresh';
  const useFailureRefresh = mode === 'failure-refresh' || mode === 'fixed-x-failure-refresh';
  let anchor: VideoAnchorFrame | null = null;
  let pending: VideoAnchorFrame[] = [];
  let anchorFrames: VideoAnchorFrame[] = [];
  let independentXFrames: VideoAnchorFrame[] = [];
  let independentYFrames: VideoAnchorFrame[] = [];
  let independentCommonFrames: VideoAnchorFrame[] = [];
  let width = 0;
  let height = 0;
  let failures = 0;
  let frameNo = 0;
  let scheduleInterval = 1;
  let nextScheduledFrame = Number.POSITIVE_INFINITY;
  let full = 0;
  let initialFull = 0;
  let reused = 0;
  let scheduledFull = 0;
  let failureFull = 0;
  let anchorUpdates = 0;
  let xOnly = 0;
  let yOnly = 0;
  let commonFailure = 0;
  let bothAxisFailure = 0;
  let partialRecoveryFailure = 0;
  let activeDiagnostic: VideoGridDiagnostic | null = null;

  const addDiagnosticEvent = (event: { stage: string; [key: string]: DiagnosticJson }): void => {
    activeDiagnostic?.events.push(event);
  };
  const complete = (result: GridResult | null, kind: VideoGridDiagnostic['kind'], reason: string): GridResult | null => {
    if (activeDiagnostic && onDiagnostic) {
      activeDiagnostic.kind = kind;
      activeDiagnostic.reason = reason;
      activeDiagnostic.final.detected = result !== null;
      activeDiagnostic.final.cellCount = result?.cells.length ?? null;
      activeDiagnostic.final.grid = result
        ? {
            coordinateSpace: 'source',
            roi: result.roi,
            pitchX: result.pitchX,
            pitchY: result.pitchY,
            originX: result.originX,
            originY: result.originY,
            gapX: result.gapX,
            gapY: result.gapY,
            cells: result.cells.map((cell) => ({
              x: cell.x,
              y: cell.y,
              w: cell.w,
              h: cell.h,
              partial: cell.partial,
              empty: cell.empty,
              cutTop: cell.cutTop,
              cutBottom: cell.cutBottom,
              cutSide: cell.cutSide,
              card: diagnosticCardEdges(cell.card),
              cardFinal: diagnosticCardEdges(cell.cardFinal),
            })),
          }
        : null;
      activeDiagnostic.stats = { full, initialFull, reused, scheduledFull, failureFull, xOnly, yOnly, commonFailure, bothAxisFailure, partialRecoveryFailure };
      onDiagnostic(activeDiagnostic);
      activeDiagnostic = null;
    }
    return result;
  };

  const xStable = (frame: VideoAnchorFrame, reference: VideoAnchorFrame): boolean =>
    frame.columnGapCount >= Math.max(2, reference.columnGapCount - 1) &&
    frame.columnScore >= reference.columnScore - 0.18 &&
    Math.abs(frame.pitchX - reference.pitchX) <= reference.pitchX * 0.035 &&
    Math.abs(((frame.phaseX - reference.phaseX + reference.pitchX * 1.5) % reference.pitchX) - reference.pitchX / 2) <= 2;
  const yStable = (frame: VideoAnchorFrame, reference: VideoAnchorFrame): boolean =>
    frame.rowScore >= reference.rowScore - 0.18 && Math.abs(frame.pitchY - reference.pitchY) <= reference.pitchY * 0.035 && frame.wideRow === reference.wideRow;

  const clearSamples = (): void => {
    const hadSamples = anchor !== null || pending.length > 0 || anchorFrames.length > 0 || independentXFrames.length > 0 || independentYFrames.length > 0 || independentCommonFrames.length > 0;
    if (activeDiagnostic && hadSamples) {
      activeDiagnostic.events.push({ stage: 'anchor-reset', reason: 'sample-pools-cleared' });
      activeDiagnostic.final.anchorReset = true;
    }
    anchor = null;
    pending = [];
    anchorFrames = [];
    independentXFrames = [];
    independentYFrames = [];
    independentCommonFrames = [];
    failures = 0;
  };

  const runFull = (image: RgbaImage, reason: 'initial' | 'scheduled' | 'failure' | 'reset' = 'initial'): GridResult | null => {
    let found: VideoAnchorFrame | null = null;
    const trace = activeDiagnostic ? emptyGridTrace() : undefined;
    const result = detectGridFull(
      image,
      undefined,
      (frame) => {
        found = frame;
      },
      undefined,
      trace,
    );
    if (activeDiagnostic) {
      addDiagnosticEvent({
        stage: 'full-scan',
        reason,
        detected: result !== null,
        cellCount: result?.cells.length ?? null,
        axisChecks: 'not-run: full scan initializes or replaces the anchor',
        nullStage: trace?.failedAt ?? null,
        bounds: trace?.bounds ?? null,
        xCandidate: trace?.xCandidate ?? null,
        yCandidate: trace?.yCandidate ?? null,
        refinement: trace ? { x: trace.refineX, y: trace.refineY } : null,
        scan: trace ? gridTraceJson(trace) : null,
        measuredAnchor: found ? diagnosticAnchor(found) : null,
      });
    }
    full++;
    if (reason === 'initial') initialFull++;
    if (reason === 'scheduled') scheduledFull++;
    if (reason === 'failure' || reason === 'reset') failureFull++;
    if (image.width !== width || image.height !== height) {
      width = image.width;
      height = image.height;
      clearSamples();
      if (mode === 'exponential') {
        scheduleInterval = 1;
        nextScheduledFrame = frameNo + scheduleInterval;
      }
    }
    if (!result || !found) {
      clearSamples();
      return result;
    }

    if (mode === 'independent' && reason === 'failure' && independentXFrames.length > 0) {
      independentXFrames.push(found);
      independentYFrames.push(found);
      independentCommonFrames.push(found);
      anchor = mergeIndependentAnchor(independentXFrames, independentYFrames, independentCommonFrames);
      anchorUpdates++;
      if (activeDiagnostic) activeDiagnostic.final.anchorUpdated = true;
      if (activeDiagnostic)
        addDiagnosticEvent({
          stage: 'anchor-update',
          reason: 'full-failure-refresh',
          xSamples: independentXFrames.length,
          ySamples: independentYFrames.length,
          commonSamples: independentCommonFrames.length,
          anchor: diagnosticAnchor(anchor),
        });
      return result;
    }

    if (useFailureRefresh && reason === 'failure' && anchorFrames.length > 0) {
      anchorFrames.push(found);
      anchor = mergeAnchor(anchorFrames, useFixedX);
      anchorUpdates++;
      if (activeDiagnostic) activeDiagnostic.final.anchorUpdated = true;
      if (activeDiagnostic) addDiagnosticEvent({ stage: 'anchor-update', reason: 'full-failure-refresh', samples: anchorFrames.length, anchor: diagnosticAnchor(anchor) });
      return result;
    }
    if (mode === 'exponential' && reason === 'scheduled' && anchorFrames.length > 0) {
      anchorFrames.push(found);
      anchor = mergeAnchor(anchorFrames, useFixedX);
      anchorUpdates++;
      if (activeDiagnostic) activeDiagnostic.final.anchorUpdated = true;
      if (activeDiagnostic) addDiagnosticEvent({ stage: 'anchor-update', reason: 'scheduled-full-refresh', samples: anchorFrames.length, anchor: diagnosticAnchor(anchor) });
      return result;
    }
    if (mode === 'exponential' && reason === 'failure') {
      anchorFrames = [found];
      anchor = mergeAnchor(anchorFrames, useFixedX);
      pending = [];
      anchorUpdates++;
      if (activeDiagnostic) activeDiagnostic.final.anchorUpdated = true;
      if (activeDiagnostic) addDiagnosticEvent({ stage: 'anchor-update', reason: 'exponential-reacquire', samples: anchorFrames.length, anchor: diagnosticAnchor(anchor) });
      return result;
    }
    if (mode === 'exponential' && anchorFrames.length === 0) {
      anchorFrames = [found];
      anchor = mergeAnchor(anchorFrames, useFixedX);
      anchorUpdates++;
      if (activeDiagnostic) activeDiagnostic.final.anchorUpdated = true;
      if (activeDiagnostic) addDiagnosticEvent({ stage: 'anchor-update', reason: 'exponential-initial', samples: anchorFrames.length, anchor: diagnosticAnchor(anchor) });
      scheduleInterval = 1;
      nextScheduledFrame = frameNo + scheduleInterval;
      return result;
    }

    pending.push(found);
    if (pending.length > 5) pending.shift();
    if (pending.length === 5) {
      anchorFrames = [...pending];
      if (mode === 'independent') {
        independentXFrames = [...pending];
        independentYFrames = [...pending];
        independentCommonFrames = [...pending];
        anchor = mergeIndependentAnchor(independentXFrames, independentYFrames, independentCommonFrames);
      } else {
        anchor = mergeAnchor(anchorFrames, useFixedX);
      }
      failures = 0;
      anchorUpdates++;
      if (activeDiagnostic) activeDiagnostic.final.anchorUpdated = true;
      if (activeDiagnostic)
        addDiagnosticEvent({
          stage: 'anchor-update',
          reason: 'five-frame-median',
          xSamples: mode === 'independent' ? independentXFrames.length : anchorFrames.length,
          ySamples: mode === 'independent' ? independentYFrames.length : anchorFrames.length,
          commonSamples: independentCommonFrames.length,
          anchor: diagnosticAnchor(anchor),
        });
    }
    return result;
  };

  return {
    detect(image: RgbaImage): GridResult | null {
      frameNo++;
      activeDiagnostic =
        mode === 'independent' && onDiagnostic
          ? {
              frameIndex: frameNo - 1,
              kind: 'reuse',
              reason: 'pending',
              image: { width: image.width, height: image.height },
              anchorBefore: diagnosticAnchor(anchor),
              events: [],
              final: { detected: false, cellCount: null, anchorUpdated: false, anchorReset: false, grid: null },
              stats: { full, initialFull, reused, scheduledFull, failureFull, xOnly, yOnly, commonFailure, bothAxisFailure, partialRecoveryFailure },
            }
          : null;
      if (mode === 'exponential' && anchor && frameNo >= nextScheduledFrame) {
        const scheduled = runFull(image, 'scheduled');
        scheduleInterval *= 2;
        nextScheduledFrame = frameNo + scheduleInterval;
        return complete(scheduled, 'full', 'scheduled');
      }
      if (!anchor || image.width !== width || image.height !== height || failures >= 2) {
        const reason = !anchor
          ? anchorUpdates === 0
            ? 'initial-calibration'
            : 'reacquire-after-reset'
          : image.width !== width || image.height !== height
            ? 'image-dimensions-changed'
            : 'reacquire-after-repeated-failure';
        const result = runFull(image);
        return complete(result, reason === 'initial-calibration' ? 'initial' : 'reacquire', reason);
      }

      const work = downscale(image, anchor.bounds);
      if (work.w !== anchor.workWidth || work.h !== anchor.workHeight) {
        if (activeDiagnostic)
          addDiagnosticEvent({
            stage: 'workspace',
            passed: false,
            reason: 'work-dimensions-changed',
            current: { width: work.w, height: work.h },
            expected: { width: anchor.workWidth, height: anchor.workHeight },
            bounds: { ...anchor.bounds },
            axisChecks: 'not-run',
          });
        if (mode === 'independent') commonFailure++;
        clearSamples();
        return complete(runFull(image, 'reset'), 'full', 'work-dimensions-changed');
      }
      const mask = panelMaskForColor(work, anchor.color, anchor.bounds);
      let hits = 0;
      const boundarySamples: Array<{ x: number; y: number; sourceX: number; sourceY: number; hit: boolean }> | null = activeDiagnostic ? [] : null;
      for (const index of anchor.boundaryIndices) {
        const hit = mask[index] === 1;
        if (hit) hits++;
        if (boundarySamples) {
          const x = index % work.w;
          const y = Math.floor(index / work.w);
          boundarySamples.push({ x, y, sourceX: (x + 0.5) / work.scale, sourceY: (y + 0.5) / work.scale, hit });
        }
      }
      const boundaryRatio = anchor.boundaryIndices.length ? hits / anchor.boundaryIndices.length : 0;
      if (activeDiagnostic)
        addDiagnosticEvent({
          stage: 'boundary-check',
          work: { width: work.w, height: work.h, scale: work.scale },
          bounds: { ...anchor.bounds },
          samples: boundarySamples ?? [],
          sampleCount: anchor.boundaryIndices.length,
          hits,
          misses: anchor.boundaryIndices.length - hits,
          ratio: boundaryRatio,
          minimumSamples: 8,
          minimumRatio: 0.72,
          passed: anchor.boundaryIndices.length >= 8 && boundaryRatio >= 0.72,
          axisChecks: anchor.boundaryIndices.length < 8 || boundaryRatio < 0.72 ? 'not-run: boundary rejected' : 'pending',
        });
      if (anchor.boundaryIndices.length < 8 || hits / anchor.boundaryIndices.length < 0.72) {
        failures++;
        if (mode === 'independent') commonFailure++;
        clearSamples();
        return complete(runFull(image, 'reset'), 'full', 'boundary-validation-failed');
      }

      const measurement: { value: VideoAnchorFrame | null } = { value: null };
      const measurementTrace = activeDiagnostic ? emptyGridTrace() : undefined;
      const result = detectGridFull(
        image,
        anchor,
        (frame) => {
          measurement.value = frame;
        },
        { work, mask },
        measurementTrace,
      );
      const current = measurement.value;
      if (activeDiagnostic)
        addDiagnosticEvent({
          stage: 'anchored-grid',
          detected: result !== null,
          nullStage: measurementTrace?.failedAt ?? null,
          scan: measurementTrace ? gridTraceJson(measurementTrace) : null,
          current: current ? diagnosticAnchor(current) : null,
          cellCount: result?.cells.length ?? null,
          anchorCellCount: anchor.cellCount,
          anchorColumnCount: anchor.columnCount,
          candidateColumnCount: current?.columnCount ?? null,
          absoluteCellDelta: current ? Math.abs(current.cellCount - anchor.cellCount) : null,
          allowedCellDeltaInclusive: current?.columnCount ?? null,
          oneRowDriftPassed: current ? cellCountWithinOneRow(anchor.cellCount, current.cellCount, current.columnCount) : null,
        });
      if (mode === 'independent') {
        const cellCountDelta = current ? Math.abs(current.cellCount - anchor.cellCount) : null;
        const oneRowDriftPassed = current ? cellCountWithinOneRow(anchor.cellCount, current.cellCount, current.columnCount) : false;
        const commonReason = !result ? 'grid-result-null' : !current ? 'anchor-measurement-missing' : !oneRowDriftPassed ? 'cell-count-drift-more-than-one-row' : null;
        if (commonReason) {
          failures++;
          commonFailure++;
          if (activeDiagnostic)
            addDiagnosticEvent({
              stage: 'common-validation',
              status: 'fail',
              reason: commonReason,
              resultPresent: result !== null,
              measurementPresent: current !== null,
              currentCellCount: result?.cells.length ?? null,
              measuredCellCount: current?.cellCount ?? null,
              anchorCellCount: anchor.cellCount,
              anchorColumnCount: anchor.columnCount,
              candidateColumnCount: current?.columnCount ?? null,
              absoluteCellDelta: cellCountDelta,
              allowedCellDeltaInclusive: current?.columnCount ?? null,
              oneRowDriftPassed,
              axisChecks: 'not-run',
            });
          return complete(runFull(image, 'failure'), 'full', 'commonFailure');
        }
        const measured = current as VideoAnchorFrame;
        const badX = !xStable(measured, anchor);
        const badY = !yStable(measured, anchor);
        if (activeDiagnostic) {
          const phaseDeltaX = Math.abs(((measured.phaseX - anchor.phaseX + anchor.pitchX * 1.5) % anchor.pitchX) - anchor.pitchX / 2);
          const xChecks = [
            {
              name: 'columnGapCount',
              actual: measured.columnGapCount,
              threshold: Math.max(2, anchor.columnGapCount - 1),
              relation: 'min',
              passed: measured.columnGapCount >= Math.max(2, anchor.columnGapCount - 1),
            },
            { name: 'columnScore', actual: measured.columnScore, threshold: anchor.columnScore - 0.18, relation: 'min', passed: measured.columnScore >= anchor.columnScore - 0.18 },
            {
              name: 'pitchDelta',
              actual: Math.abs(measured.pitchX - anchor.pitchX),
              threshold: anchor.pitchX * 0.035,
              relation: 'max',
              passed: Math.abs(measured.pitchX - anchor.pitchX) <= anchor.pitchX * 0.035,
            },
            { name: 'phaseDeltaCircular', actual: phaseDeltaX, threshold: 2, relation: 'max', passed: phaseDeltaX <= 2 },
          ];
          const yChecks = [
            { name: 'rowScore', actual: measured.rowScore, threshold: anchor.rowScore - 0.18, relation: 'min', passed: measured.rowScore >= anchor.rowScore - 0.18 },
            {
              name: 'pitchDelta',
              actual: Math.abs(measured.pitchY - anchor.pitchY),
              threshold: anchor.pitchY * 0.035,
              relation: 'max',
              passed: Math.abs(measured.pitchY - anchor.pitchY) <= anchor.pitchY * 0.035,
            },
            { name: 'wideRow', actual: measured.wideRow, threshold: anchor.wideRow, relation: 'equal', passed: measured.wideRow === anchor.wideRow },
          ];
          addDiagnosticEvent({
            stage: 'axis-check',
            x: {
              status: badX ? 'fail' : 'pass',
              current: { pitch: measured.pitchX, phase: measured.phaseX, gapScore: measured.columnScore, gapCount: measured.columnGapCount },
              reference: { pitch: anchor.pitchX, phase: anchor.phaseX, gapScore: anchor.columnScore, gapCount: anchor.columnGapCount },
              checks: xChecks,
            },
            y: {
              status: badY ? 'fail' : 'pass',
              current: { pitch: measured.pitchY, phase: measurementTrace?.yCandidate?.phase ?? null, gapScore: measured.rowScore, wideRow: measured.wideRow },
              reference: { pitch: anchor.pitchY, phase: null, gapScore: anchor.rowScore, wideRow: anchor.wideRow },
              phasePooling: 'not-used; Y phase is recomputed each frame',
              checks: yChecks,
            },
          });
        }
        if (badX && badY) {
          failures++;
          bothAxisFailure++;
          if (activeDiagnostic) addDiagnosticEvent({ stage: 'axis-recovery', status: 'not-run', reason: 'both-axes-failed' });
          return complete(runFull(image, 'failure'), 'full', 'bothAxisFailure');
        }
        if (badX || badY) {
          const recoveryAnchor = { ...anchor, reuseX: !badX, reuseY: !badY };
          const recoveryMeasurement: { value: VideoAnchorFrame | null } = { value: null };
          const recoveryTrace = activeDiagnostic ? emptyGridTrace() : undefined;
          const recovered = detectGridFull(
            image,
            recoveryAnchor,
            (frame) => {
              recoveryMeasurement.value = frame;
            },
            { work, mask },
            recoveryTrace,
          );
          const recoveredFrame = recoveryMeasurement.value;
          const unaffectedStable = recoveredFrame !== null && (badX ? yStable(recoveredFrame, anchor) : xStable(recoveredFrame, anchor));
          const recoveredAxisStable =
            recoveredFrame !== null &&
            (badX
              ? recoveredFrame.columnGapCount >= 2 && recoveredFrame.columnScore >= anchor.columnScore - 0.18
              : recoveredFrame.rowScore >= anchor.rowScore - 0.18 && recoveredFrame.pitchY >= recoveredFrame.seedPitchX * ROW_PITCH_MIN && recoveredFrame.pitchY <= recoveredFrame.seedPitchX * 1.25);
          const recoveredCommonStable = recoveredFrame !== null && cellCountWithinOneRow(anchor.cellCount, recoveredFrame.cellCount, recoveredFrame.columnCount);
          if (activeDiagnostic) {
            const retryAxisChecks = !recoveredFrame
              ? null
              : badX
                ? [
                    { name: 'columnGapCount', actual: recoveredFrame.columnGapCount, threshold: 2, relation: 'min', passed: recoveredFrame.columnGapCount >= 2 },
                    { name: 'columnScore', actual: recoveredFrame.columnScore, threshold: anchor.columnScore - 0.18, relation: 'min', passed: recoveredFrame.columnScore >= anchor.columnScore - 0.18 },
                  ]
                : [
                    { name: 'rowScore', actual: recoveredFrame.rowScore, threshold: anchor.rowScore - 0.18, relation: 'min', passed: recoveredFrame.rowScore >= anchor.rowScore - 0.18 },
                    {
                      name: 'pitchYMin',
                      actual: recoveredFrame.pitchY,
                      threshold: recoveredFrame.seedPitchX * ROW_PITCH_MIN,
                      relation: 'min',
                      passed: recoveredFrame.pitchY >= recoveredFrame.seedPitchX * ROW_PITCH_MIN,
                    },
                    {
                      name: 'pitchYMax',
                      actual: recoveredFrame.pitchY,
                      threshold: recoveredFrame.seedPitchX * 1.25,
                      relation: 'max',
                      passed: recoveredFrame.pitchY <= recoveredFrame.seedPitchX * 1.25,
                    },
                  ];
            addDiagnosticEvent({
              stage: 'axis-recovery',
              axis: badX ? 'x' : 'y',
              attempted: true,
              retryMode: { reuseX: !badX, reuseY: !badY },
              detected: recovered !== null,
              nullStage: recoveryTrace?.failedAt ?? null,
              scan: recoveryTrace ? gridTraceJson(recoveryTrace) : null,
              recoveredCellCount: recovered?.cells.length ?? null,
              anchorCellCount: anchor.cellCount,
              anchorColumnCount: anchor.columnCount,
              candidateColumnCount: recoveredFrame?.columnCount ?? null,
              recoveredCellDelta: recoveredFrame ? Math.abs(recoveredFrame.cellCount - anchor.cellCount) : null,
              allowedCellDeltaInclusive: recoveredFrame?.columnCount ?? null,
              recoveredCommonStable,
              recoveredMeasurements: recoveredFrame
                ? {
                    x: { pitch: recoveredFrame.pitchX, phase: recoveredFrame.phaseX, score: recoveredFrame.columnScore, gapCount: recoveredFrame.columnGapCount },
                    y: { pitch: recoveredFrame.pitchY, phase: recoveryTrace?.yCandidate?.phase ?? null, score: recoveredFrame.rowScore, wideRow: recoveredFrame.wideRow },
                  }
                : null,
              retryAxisChecks: retryAxisChecks ?? 'not-run: no anchor measurement',
              recoveredAxisStable,
              unaffectedStable,
              accepted: Boolean(recovered && recoveredFrame && unaffectedStable && recoveredAxisStable && recoveredCommonStable),
            });
          }
          if (!recovered || !recoveredFrame || !unaffectedStable || !recoveredAxisStable || !recoveredCommonStable) {
            failures++;
            partialRecoveryFailure++;
            return complete(runFull(image, 'failure'), 'full', 'partialRecoveryFailure');
          }
          if (badX) {
            independentXFrames.push(recoveredFrame);
            xOnly++;
          } else {
            independentYFrames.push(recoveredFrame);
            yOnly++;
          }
          anchor = mergeIndependentAnchor(independentXFrames, independentYFrames, independentCommonFrames);
          anchorUpdates++;
          failures = 0;
          if (activeDiagnostic) activeDiagnostic.final.anchorUpdated = true;
          if (activeDiagnostic)
            addDiagnosticEvent({
              stage: 'anchor-update',
              reason: badX ? 'x-only-sample-added' : 'y-only-sample-added',
              xSamples: independentXFrames.length,
              ySamples: independentYFrames.length,
              commonSamples: independentCommonFrames.length,
              anchor: diagnosticAnchor(anchor),
            });
          return complete(recovered, badX ? 'x-only' : 'y-only', 'single-axis-recovered');
        }
        failures = 0;
        reused++;
        return complete(result, 'reuse', 'both-axes-stable');
      }
      if (
        !result ||
        !current ||
        current.columnGapCount < Math.max(2, anchor.columnGapCount - 1) ||
        current.rowScore < anchor.rowScore - 0.18 ||
        current.columnScore < anchor.columnScore - 0.18 ||
        Math.abs(current.pitchX - anchor.pitchX) > anchor.pitchX * 0.035 ||
        Math.abs(current.pitchY - anchor.pitchY) > anchor.pitchY * 0.035 ||
        current.wideRow !== anchor.wideRow ||
        !cellCountWithinOneRow(anchor.cellCount, current.cellCount, current.columnCount)
      ) {
        failures++;
        if (useFailureRefresh && anchorFrames.length > 0) return runFull(image, 'failure');
        clearSamples();
        return complete(runFull(image, 'failure'), 'full', 'validation-failed');
      }
      failures = 0;
      reused++;
      return complete(result, 'reuse', 'stable');
    },
    get stats() {
      return { full, initialFull, reused, scheduledFull, failureFull, anchorUpdates, xOnly, yOnly, commonFailure, bothAxisFailure, partialRecoveryFailure };
    },
    reset(): void {
      clearSamples();
      frameNo = 0;
      scheduleInterval = 1;
      nextScheduledFrame = Number.POSITIVE_INFINITY;
      full = 0;
      initialFull = 0;
      reused = 0;
      scheduledFull = 0;
      failureFull = 0;
      anchorUpdates = 0;
      xOnly = 0;
      yOnly = 0;
      commonFailure = 0;
      bothAxisFailure = 0;
      partialRecoveryFailure = 0;
      width = 0;
      height = 0;
    },
  };
}

interface Axis {
  pitch: number;
  phase: number;
  /** Gap line width in work pixels. */
  gap: number;
  /** RMS deviation of the measured gap centers from the fitted line, in work pixels. */
  rms: number;
  /** Gap line indices whose profile peak is strong enough to be a real card gap (not panel header or footer). */
  valid: Set<number>;
}

/** Refit pitch/phase by locating every gap center individually and regressing center position on gap index. */
function refine(profile: Float32Array, pitch: number, phase: number, clamp = 0): Axis | null {
  const pts: Array<[number, number]> = [];
  const widths: number[] = [];
  const peaks = new Map<number, number>();
  for (let k = 0; phase + k * pitch < profile.length - 1; k++) {
    const c = phase + k * pitch;
    const lo = Math.max(0, Math.floor(c - pitch * 0.25));
    const hi = Math.min(profile.length, Math.ceil(c + pitch * 0.25));
    if (hi - lo < pitch * 0.25) continue; // Window clipped by the ROI edge: unreliable.
    let min = Infinity;
    let max = -Infinity;
    for (let i = lo; i < hi; i++) {
      min = Math.min(min, profile[i]);
      max = Math.max(max, profile[i]);
    }
    peaks.set(k, max);
    if (max - min < 0.1) continue;
    let sum = 0;
    let moment = 0;
    let wide = 0;
    for (let i = lo; i < hi; i++) {
      const v = profile[i] - min;
      sum += v;
      moment += v * i;
      if (profile[i] > min + (max - min) * 0.5) wide++;
    }
    pts.push([k, moment / sum]);
    widths.push(wide);
  }
  if (pts.length < 3) return null;
  // Least-squares line through the gap centres; a gap centre pulled off by a clipped window or a selected card is trimmed (largest residual first) and the line refitted.
  const fit = (): { slope: number; intercept: number } => {
    const n = pts.length;
    const mk = pts.reduce((a, p) => a + p[0], 0) / n;
    const mc = pts.reduce((a, p) => a + p[1], 0) / n;
    let num = 0;
    let den = 0;
    for (const [k, c] of pts) {
      num += (k - mk) * (c - mc);
      den += (k - mk) ** 2;
    }
    const slope = num / den;
    return { slope, intercept: mc - slope * mk };
  };
  // The comb pitch is a global, robust estimate; the least-squares slope through a few gap centres is not (a clipped window or a selected card
  // can drag one centre by 10% of a pitch). Keep the slope within `clamp` of the comb pitch (rows only: the column comb can be several percent off and needs the fit's correction) and take the phase as the median offset.
  let line = fit();
  if (clamp > 0) {
    const slope = Math.min(pitch * (1 + clamp), Math.max(pitch * (1 - clamp), line.slope));
    line = { slope, intercept: median(pts.map(([k, c]) => c - slope * k)) };
  }
  const n = pts.length;
  const { slope, intercept } = line;
  const rms = Math.sqrt(pts.reduce((a, [k, c]) => a + (c - (slope * k + intercept)) ** 2, 0) / n);
  const strongest = Math.max(...peaks.values());
  const valid = new Set<number>();
  for (const [k, peak] of peaks) if (peak >= strongest * 0.5) valid.add(k);
  return { pitch: slope, phase: intercept, gap: median(widths), rms, valid };
}

const EMPTY_DENSITY = 0.6;
// v1 YOLO box size relative to the gap pitch (median over 50 samples; the card is a slanted parallelogram so its bounding
// box is wider than the pitch). Matching this convention keeps downstream crops, such as the quantity strip, comparable.
const BOX_W_PER_PITCH = 1.078;
const BOX_H_PER_PITCH = 0.957;
const CARD_ROW_DENSITY = 0.05;
const MIN_VISIBLE = 0.12;

/** Length (work px, at most `limit`) of the card-like run that starts at `from` and walks in `dir`, tolerating 2px dropouts. */
function visibleExtent(profile: Float32Array, from: number, dir: 1 | -1, limit: number): number {
  let misses = 0;
  let last = 0;
  for (let i = 0; i < limit; i++) {
    const y = Math.round(from + dir * i);
    if (y < 0 || y >= profile.length) break;
    if (profile[y] >= CARD_ROW_DENSITY) {
      last = i + 1;
      misses = 0;
    } else if (++misses > 2) break;
  }
  return last;
}
const HIDDEN_MAX = 0.4;
/** Number of rows (work px, at most `limit`) from `from` in direction `dir` before three consecutive card-like rows begin. */
function hiddenRows(profile: Float32Array, from: number, dir: 1 | -1, limit: number): number {
  const card = (y: number): boolean => y >= 0 && y < profile.length && profile[y] >= CARD_ROW_DENSITY;
  for (let i = 0; i < limit; i++) {
    const y = Math.round(from + dir * i);
    if (card(y) && card(y + dir) && card(y + 2 * dir)) return i;
  }
  return Math.round(limit);
}
/** Fraction of panel-colored pixels in the inner part of a ROI-local rectangle; 1 for an empty or non-card area. */
function innerDensity(mask: Uint8Array, stride: number, bounds: { x: number; y: number; w: number; h: number }, r: { x: number; y: number; w: number; h: number }): number {
  const x0 = Math.max(0, Math.round(r.x + r.w * 0.15));
  const x1 = Math.min(bounds.w, Math.round(r.x + r.w * 0.85));
  const y0 = Math.max(0, Math.round(r.y + r.h * 0.15));
  const y1 = Math.min(bounds.h, Math.round(r.y + r.h * 0.85));
  if (x1 <= x0 || y1 <= y0) return 1;
  let sum = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) sum += mask[(bounds.y + y) * stride + bounds.x + x];
  return sum / ((x1 - x0) * (y1 - y0));
}

function lsSlope(pts: Array<[number, number]>): number | null {
  if (pts.length < 8) return null;
  const my = pts.reduce((a, p) => a + p[0], 0) / pts.length;
  const mx = pts.reduce((a, p) => a + p[1], 0) / pts.length;
  let num = 0;
  let den = 0;
  for (const [y, x] of pts) {
    num += (y - my) * (x - mx);
    den += (y - my) ** 2;
  }
  return den > 1e-9 ? num / den : null;
}

const NO_EDGES: CardEdges = { aL: null, aR: null, top: null, bottom: null, topFull: null, bottomFull: null, slopeL: null, slopeR: null };

/** Walks outwards from the cell centre until the panel colour (two pixels in a row) and fits the card sides, ROI-local work px. */
interface Slot {
  cx: number;
  cy: number;
  pitchX: number;
  pitchY: number;
  topLine: boolean;
  bottomLine: boolean;
}

/**
 * Walks from the gap between neighbouring cards (which is panel colour) inwards until two consecutive non-panel pixels: the first
 * card pixel is the edge. Scanning from the inside out would stop at light paper or icons that look like the panel.
 * The side gaps lean like the cards (x moves by CARD_SLOPE per row); the row gaps are horizontal.
 */
function scanCard(mask: Uint8Array, stride: number, bounds: { x: number; y: number; w: number; h: number }, r: { x: number; y: number; w: number; h: number }, slot: Slot): CardEdges {
  const panel = (x: number, y: number): boolean => x < 0 || y < 0 || x >= bounds.w || y >= bounds.h || mask[(bounds.y + y) * stride + bounds.x + x] === 1;
  const gx = Math.max(2, Math.round(0.06 * slot.pitchX));
  const gy = Math.max(2, Math.round(0.06 * slot.pitchY));
  /** Nearest panel pixel to `start` within +-reach along one axis, or null (no gap there). */
  const gap = (start: number, reach: number, at: (v: number) => boolean): number | null => {
    for (let d = 0; d <= reach; d++) {
      if (at(start + d)) return start + d;
      if (at(start - d)) return start - d;
    }
    return null;
  };
  const left: Array<[number, number]> = [];
  const right: Array<[number, number]> = [];
  for (let y = Math.round(r.y + r.h * 0.22); y < Math.round(r.y + r.h * 0.78); y++) {
    const lean = (y - slot.cy) * CARD_SLOPE;
    const xl = gap(Math.round(slot.cx - slot.pitchX / 2 - lean), gx, (x) => panel(x, y));
    if (xl !== null) {
      let x = xl;
      while (x < slot.cx && !(!panel(x, y) && !panel(x + 1, y))) x++;
      if (x < slot.cx) left.push([y, x]);
    }
    const xr = gap(Math.round(slot.cx + slot.pitchX / 2 - lean), gx, (x) => panel(x, y));
    if (xr !== null) {
      let x = xr;
      while (x > slot.cx && !(!panel(x, y) && !panel(x - 1, y))) x--;
      if (x > slot.cx) right.push([y, x]);
    }
  }
  const rows = Math.round(r.h * 0.56);
  const side = (pts: Array<[number, number]>): number | null => (pts.length >= rows * 0.5 ? median(pts.map(([y, x]) => x + y * CARD_SLOPE)) : null);
  const tops: number[] = [];
  const bots: number[] = [];
  for (let x = Math.round(r.x + r.w * 0.35); x < Math.round(r.x + r.w * 0.65); x++) {
    if (slot.topLine) {
      const yt = gap(Math.round(slot.cy - slot.pitchY / 2), gy, (y) => panel(x, y));
      if (yt !== null) {
        let y = yt;
        while (y < slot.cy && !(!panel(x, y) && !panel(x, y + 1))) y++;
        if (y < slot.cy) tops.push(y);
      }
    }
    if (slot.bottomLine) {
      const yb = gap(Math.round(slot.cy + slot.pitchY / 2), gy, (y) => panel(x, y));
      if (yb !== null) {
        let y = yb;
        while (y > slot.cy && !(!panel(x, y) && !panel(x, y - 1))) y--;
        if (y > slot.cy) bots.push(y);
      }
    }
  }
  return {
    aL: side(left),
    aR: side(right),
    top: tops.length >= 8 ? median(tops) : null,
    bottom: bots.length >= 8 ? median(bots) : null,
    topFull: tops.length >= 8 ? median(tops) : null,
    bottomFull: bots.length >= 8 ? median(bots) : null,
    slopeL: lsSlope(left),
    slopeR: lsSlope(right),
  };
}

/**
 * Card rectangles between neighbouring gap lines, in ROI-local work pixels.
 * Rows need a real gap line on at least one side (column gaps are thin and weak next to the panel border, so columns only
 * need to fit inside the ROI). A row with only one real line is cut by the panel edge (`partial`) and its true visible
 * extent is unknown, so the nominal rectangle is returned. Cells whose inside is mostly panel color are empty slots; a
 * partial one is the panel header or footer and is dropped.
 */
function buildCells(
  rx: Axis,
  ry: Axis,
  mask: Uint8Array,
  stride: number,
  bounds: { x: number; y: number; w: number; h: number },
  rowProfile: Float32Array,
): Array<{ x: number; y: number; w: number; h: number; partial: boolean; empty: boolean; cutTop: number; cutBottom: number; card: CardEdges; cutSide: 'top' | 'bottom' | null }> {
  const cellW = rx.pitch * BOX_W_PER_PITCH;
  const cellH = ry.pitch * BOX_H_PER_PITCH;
  const cells: Array<{ x: number; y: number; w: number; h: number; partial: boolean; empty: boolean; cutTop: number; cutBottom: number; card: CardEdges; cutSide: 'top' | 'bottom' | null }> = [];
  for (let row = -1; ry.phase + row * ry.pitch < bounds.h; row++) {
    const topLine = ry.valid.has(row);
    const bottomLine = ry.valid.has(row + 1);
    if (!topLine && !bottomLine) continue;
    const cy = ry.phase + row * ry.pitch + ry.pitch / 2;
    const fullTop = cy - cellH / 2;
    for (let col = -1; rx.phase + col * rx.pitch < bounds.w; col++) {
      const cx = rx.phase + col * rx.pitch + rx.pitch / 2;
      // The ROI has a margin around the cards, so side columns must fit inside it almost entirely.
      if (cx - rx.pitch / 2 < -rx.pitch * 0.1 || cx + rx.pitch / 2 > bounds.w + rx.pitch * 0.1) continue;
      const partial = !(topLine && bottomLine);
      let rect = { x: cx - cellW / 2, y: fullTop, w: cellW, h: cellH };
      if (partial) {
        // Follow the row-density profile away from the real gap line: card rows keep a few percent of panel color
        // (the column gaps), while the header and anything outside the panel have none. That gives the visible height.
        const down = topLine;
        const lineY = ry.phase + (down ? row : row + 1) * ry.pitch;
        const visible = visibleExtent(rowProfile, lineY + (down ? ry.gap / 2 : -ry.gap / 2), down ? 1 : -1, cellH);
        if (visible < cellH * MIN_VISIBLE) continue;
        if (down) {
          rect = { ...rect, h: Math.min(cellH, lineY + ry.gap / 2 + visible - fullTop) };
        } else {
          const y = Math.max(fullTop, lineY - ry.gap / 2 - visible);
          rect = { ...rect, y, h: fullTop + cellH - y };
        }
        if (rect.h < cellH * MIN_VISIBLE) continue;
      }
      const empty = innerDensity(mask, stride, bounds, rect) > EMPTY_DENSITY;
      if (partial && empty) continue;
      // Rows at the top or bottom of the box that carry no card content (header, footer, outside the panel): hidden part of the card.
      const cutTop = hiddenRows(rowProfile, rect.y, 1, rect.h * HIDDEN_MAX);
      const cutBottom = hiddenRows(rowProfile, rect.y + rect.h - 1, -1, rect.h * HIDDEN_MAX);
      cells.push({
        ...rect,
        partial,
        empty,
        cutTop,
        cutBottom,
        card: cardEdgeConfig.enabled ? scanCard(mask, stride, bounds, rect, { cx, cy, pitchX: rx.pitch, pitchY: ry.pitch, topLine, bottomLine }) : NO_EDGES,
        cutSide: partial ? (topLine ? 'bottom' : 'top') : null,
      });
    }
  }
  return cells;
}
