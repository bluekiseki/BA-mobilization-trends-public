// Pure-JS item recognition: card type from background patches, then masked correlation + mean color against reference icons.

export const CROP_W = 128;
export const CROP_H = 104;
export const REF_W = 152;
export const REF_H = 120;

/** 0..3 = item rarity (card background color), 4 = equipment (blueprint card). */
export type CardClass = 0 | 1 | 2 | 3 | 4;
export const CARD_CLASSES: CardClass[] = [0, 1, 2, 3, 4];

export interface GradRef {
  /** Offsets from the icon center in crop pixels, and Sobel magnitude of the icon at crop scale. */
  u: Float32Array;
  v: Float32Array;
  g: Float32Array;
}

/** centerMode: 0 off, 1 add plain NCC of the icon's center box, 2 add gradient NCC of that box. */
export interface LcnRef {
  u: Float32Array;
  v: Float32Array;
  /** Locally normalized RGB at the sampled points, interleaved. */
  c: Float32Array;
}

export const lcnConfig = { weight: 0, radius: 7, eps: 8 };
const lcnCache = new Map<number, Float32Array>();

/** (x - local mean) / (local std + eps) per pixel, box window; optional mask restricts the statistics to opaque pixels. */
export function lcnPlane(a: Float32Array, mask: Uint8Array | null, w: number, h: number): Float32Array {
  const r = lcnConfig.radius;
  const W = w + 1;
  const I0 = new Float64Array(W * (h + 1));
  const I1 = new Float64Array(W * (h + 1));
  const I2 = new Float64Array(W * (h + 1));
  for (let y = 0; y < h; y++) {
    let r0 = 0;
    let r1 = 0;
    let r2 = 0;
    for (let x = 0; x < w; x++) {
      const m = mask ? mask[y * w + x] : 1;
      const v = a[y * w + x] * m;
      r0 += m;
      r1 += v;
      r2 += v * a[y * w + x];
      const o = (y + 1) * W + x + 1;
      I0[o] = I0[o - W] + r0;
      I1[o] = I1[o - W] + r1;
      I2[o] = I2[o - W] + r2;
    }
  }
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r);
    const y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(w, x + r + 1);
      const box = (I: Float64Array): number => I[y1 * W + x1] - I[y0 * W + x1] - I[y1 * W + x0] + I[y0 * W + x0];
      const n = box(I0);
      if (n < 1) continue;
      const mean = box(I1) / n;
      const std = Math.sqrt(Math.max(0, box(I2) / n - mean * mean));
      out[y * w + x] = (a[y * w + x] - mean) / (std + lcnConfig.eps);
    }
  }
  return out;
}

export function cellLcn(px: Uint8Array): Float32Array {
  const cached = lcnCache.get(px.byteOffset);
  if (cached) return cached;
  const out = new Float32Array(CROP_W * CROP_H * 3);
  for (let ch = 0; ch < 3; ch++) {
    const plane = new Float32Array(CROP_W * CROP_H);
    for (let i = 0; i < plane.length; i++) plane[i] = px[i * 3 + ch];
    const n = lcnPlane(plane, null, CROP_W, CROP_H);
    for (let i = 0; i < plane.length; i++) out[i * 3 + ch] = n[i];
  }
  lcnCache.set(px.byteOffset, out);
  return out;
}

function lcnNcc(lr: LcnRef, p: Placement, px: Uint8Array): number {
  const cell = cellLcn(px);
  const cx = CROP_W / 2 + p.dx;
  const cy = CROP_H / 2 + p.dy;
  let n = 0;
  let sa = 0;
  let sb = 0;
  let saa = 0;
  let sbb = 0;
  let sab = 0;
  for (let i = 0; i < lr.u.length; i++) {
    const x = Math.round(cx + lr.u[i]);
    const y = Math.round(cy + lr.v[i]);
    if (x < 0 || y < 0 || x >= CROP_W || y >= CROP_H) continue;
    const o = (y * CROP_W + x) * 3;
    for (let ch = 0; ch < 3; ch++) {
      const a = lr.c[i * 3 + ch];
      const b = cell[o + ch];
      sa += a;
      sb += b;
      saa += a * a;
      sbb += b * b;
      sab += a * b;
      n++;
    }
  }
  if (n < 60) return -1;
  return (sab - (sa * sb) / n) / Math.max(1e-9, Math.sqrt((saa - (sa * sa) / n) * (sbb - (sb * sb) / n)));
}

/** Hidden top/bottom rows (crop px) of the cell being matched; reference points that land there are not compared. */
export const cellCut = { top: 0, bottom: 0 };
/** Detected card of the cell being scored (crop coordinates; sides x(y) = a - y * slope). Pixels outside it (header rows, neighbours,
 * panel background) are left out of the NCC and the colour term. `inset` keeps clear of the border, where a selection frame can sit. */
export const cellCard: { card: { aL: number; aR: number; top: number; bottom: number; slope: number } | null; inset: number } = { card: null, inset: 2 };

/** Per-cell additive penalty by candidate key (e.g. card rarity mismatch); set by the caller before matching a cell. */
export const cellPenalty: { map: Map<string, number> | null } = { map: null };

export const config = { rule: false, gradWeight: 0, centerMode: 0, centerFrac: 0.33, centerWeight: 0.5 };

export interface Ref {
  /** When set (and config.rule is on), NCC uses only reference points inside this box (ref pixel offsets from the art center). */
  region?: {
    u0: number;
    u1: number;
    v0: number;
    v1: number;
    /** When set, also require (u - cu) > (v - cv): the half plane above the line y = -x (math axes) through the art center. */ diag?: { cu: number; cv: number };
    /** When set, also require the point to lie within r (ref pixels) of (cu, cv). */ circle?: { cu: number; cv: number; r: number };
  };
  grad?: GradRef;
  lcn?: LcnRef;
  key: string;
  cls: CardClass;
  /** Opaque icon pixels, subsampled: offset from the icon center and color. */
  u: Float32Array;
  v: Float32Array;
  rgb: Float32Array;
  mean: [number, number, number];
}

export interface Placement {
  /** Drawn width of the icon canvas, in crop pixels. */
  s: number;
  dx: number;
  dy: number;
}

export interface Match {
  key: string;
  score: number;
  /** Best position shift (crop px) found by the second pass; 0 when no shift search ran. */
  dx?: number;
  dy?: number;
}

// Top corners give the rarity color; the right edge (blueprint paper) and bottom-left (tier badge) tell equipment from grey item cards.
const PATCHES: Array<[number, number, number, number]> = [
  [14, 10, 34, 26],
  [94, 10, 114, 26],
  [108, 40, 122, 62],
  [8, 74, 30, 94],
];

/** Patches (x0, y0, x1, y1 in the 128x104 crop) read for the card rarity; shifted down by the hidden top rows of a cut cell. */
export const RARITY_PATCHES: Array<[number, number, number, number]> = [
  [116, 2, 124, 26],
  [20, 0, 28, 24],
];

/** Row shift per row of the rarity patches: tan(theta) = 5.6 from the horizontal, leaning right ("/"), so going down moves left. */
export const RARITY_SLANT = -1 / 5.6;

/** Mean RGB of each rarity patch, moved down by `cutTopPx` so it lands on the visible part of the card. */
export function rarityFeature(px: Uint8Array, cutTopPx = 0, patches: Array<[number, number, number, number]> = RARITY_PATCHES, slant = RARITY_SLANT): number[] {
  const out: number[] = [];
  for (const [x0, y0, x1, y1] of patches) {
    const h = y1 - y0;
    const yy0 = Math.max(0, Math.min(CROP_H - h, y0 + cutTopPx));
    const yc = yy0 + (h - 1) / 2;
    const s = [0, 0, 0];
    let n = 0;
    for (let y = yy0; y < yy0 + h; y++) {
      // Parallelogram: every row is moved sideways by slant x (distance from the patch's vertical center).
      const off = Math.round((y - yc) * slant);
      for (let x = x0; x < x1; x++) {
        const xx = Math.max(0, Math.min(CROP_W - 1, x + off));
        const o = (y * CROP_W + xx) * 3;
        s[0] += px[o];
        s[1] += px[o + 1];
        s[2] += px[o + 2];
        n++;
      }
    }
    out.push(s[0] / n, s[1] / n, s[2] / n);
  }
  return out;
}

/** Mean colors of fixed background patches; independent of the icon in the middle of the card. */
export function cardFeature(px: Uint8Array): number[] {
  const out: number[] = [];
  for (const [x0, y0, x1, y1] of PATCHES) {
    const s = [0, 0, 0];
    let n = 0;
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const o = (y * CROP_W + x) * 3;
        s[0] += px[o];
        s[1] += px[o + 1];
        s[2] += px[o + 2];
        n++;
      }
    }
    out.push(s[0] / n, s[1] / n, s[2] / n);
  }
  return out;
}

export class CardClassifier {
  private readonly centroids: number[][] = [];

  constructor(samples: Array<{ feature: number[]; cls: CardClass }>) {
    for (const cls of CARD_CLASSES) {
      const group = samples.filter((s) => s.cls === cls);
      const dim = samples[0].feature.length;
      this.centroids.push(group.length ? Array.from({ length: dim }, (_, d) => group.reduce((a, s) => a + s.feature[d], 0) / group.length) : Array.from({ length: dim }, () => 1e9));
    }
  }

  classify(feature: number[]): { cls: CardClass; distance: number } {
    let best = 0;
    let bd = Infinity;
    this.centroids.forEach((c, i) => {
      const d = Math.sqrt(c.reduce((a, v, k) => a + (v - feature[k]) ** 2, 0));
      if (d < bd) {
        bd = d;
        best = i;
      }
    });
    return { cls: best as CardClass, distance: bd };
  }
}

const gradCache = new Map<number, Float32Array>();

/** Sobel magnitude of the crop's luma, cached per crop buffer offset. */
export function cellGradient(px: Uint8Array): Float32Array {
  const cached = gradCache.get(px.byteOffset);
  if (cached) return cached;
  const luma = new Float32Array(CROP_W * CROP_H);
  for (let i = 0; i < luma.length; i++) luma[i] = 0.299 * px[i * 3] + 0.587 * px[i * 3 + 1] + 0.114 * px[i * 3 + 2];
  const out = sobel(luma, CROP_W, CROP_H);
  gradCache.set(px.byteOffset, out);
  return out;
}

export function sobel(a: Float32Array, w: number, h: number): Float32Array {
  const out = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const gx = a[i - w + 1] + 2 * a[i + 1] + a[i + w + 1] - a[i - w - 1] - 2 * a[i - 1] - a[i + w - 1];
      const gy = a[i + w - 1] + 2 * a[i + w] + a[i + w + 1] - a[i - w - 1] - 2 * a[i - w] - a[i - w + 1];
      out[i] = Math.hypot(gx, gy);
    }
  }
  return out;
}

function gradNcc(gr: GradRef, p: Placement, px: Uint8Array, ex = Infinity, ey = Infinity): number {
  const cg = cellGradient(px);
  const cx = CROP_W / 2 + p.dx;
  const cy = CROP_H / 2 + p.dy;
  let n = 0;
  let sa = 0;
  let sb = 0;
  let saa = 0;
  let sbb = 0;
  let sab = 0;
  for (let i = 0; i < gr.u.length; i++) {
    if (Math.abs(gr.u[i]) > ex || Math.abs(gr.v[i]) > ey) continue;
    const x = Math.round(cx + gr.u[i]);
    const y = Math.round(cy + gr.v[i]);
    if (x < 0 || y < 0 || x >= CROP_W || y >= CROP_H) continue;
    const a = gr.g[i];
    const b = cg[y * CROP_W + x];
    sa += a;
    sb += b;
    saa += a * a;
    sbb += b * b;
    sab += a * b;
    n++;
  }
  if (n < 20) return -1;
  return (sab - (sa * sb) / n) / Math.max(1e-9, Math.sqrt((saa - (sa * sa) / n) * (sbb - (sb * sb) / n)));
}

/** Masked NCC (all channels jointly) between a placed reference and the crop, minus a mean-color distance penalty. */
/** Reference pixels whose colour is close to the card background are easy to confuse with it: with `rgb` set they count with a weight of
 * 1 - maxW * similarity (similarity 1 at the background colour, 0 at distance `d` and beyond) in the NCC and in the mean colour. */
/**
 * Observed foreground of the current cell: crop pixels (x, y, colour) that differ from the card background and lie above the quantity strip.
 * Reference icons that do not cover them are compared against the background colour there, so a narrow reference cannot match part of a wide captured icon.
 */
export const cellFg: {
  pts: Int16Array | null;
  rgb: Uint8Array | null;
  bg: [number, number, number];
  w: number;
  /** Card art of the cell's rarity (crop coordinates): the reference colour of uncovered pixels when set, instead of the flat band colour. */ bgImg: Uint8Array | null;
} = { pts: null, rgb: null, bg: [0, 0, 0], w: 0, bgImg: null };
/** Score variants: perChannel subtracts the mean of every channel separately (OpenCV TM_CCOEFF_NORMED over several channels). */
export const scoreVariant = { perChannel: typeof process !== 'undefined' && process.env.PERCH === '1' };
const chAcc = new Float64Array(15);
const fgCover = new Uint8Array(CROP_W * CROP_H);
export const cellBg: { rgb: [number, number, number] | null; maxW: number; d: number } = { rgb: null, maxW: 0.5, d: 80 };

/** Terms of the last score() call (diagnostics only): NCC, colour distance, penalty, weighted pixel counts of the icon part and of the uncovered foreground. */
export const lastParts = { ncc: 0, dist: 0, penalty: 0, iconPixels: 0, fgPixels: 0, total: 0 };

export function score(ref: Ref, p: Placement, px: Uint8Array, colorWeight: number): number {
  const k = p.s / REF_W;
  const cx = CROP_W / 2 + p.dx;
  const cy = CROP_H / 2 + p.dy;
  let n = 0;
  let sa = 0;
  let sb = 0;
  let saa = 0;
  let sbb = 0;
  let sab = 0;
  let cr = 0;
  let cg = 0;
  let cb = 0;
  let np = 0;
  let nn = 0;
  let wr = 0;
  let wg = 0;
  let wb = 0;
  let fgN = 0;
  const fgOn = cellFg.w > 0 && cellFg.pts !== null;
  if (fgOn) fgCover.fill(0);
  const pc = scoreVariant.perChannel;
  if (pc) chAcc.fill(0);
  const cu = (config.centerFrac / 2) * REF_W;
  const cv = (config.centerFrac / 2) * REF_H;
  let m = 0;
  let ma = 0;
  let mb = 0;
  let maa = 0;
  let mbb = 0;
  let mab = 0;
  for (let i = 0; i < ref.u.length; i++) {
    const x = Math.round(cx + ref.u[i] * k);
    const y = Math.round(cy + ref.v[i] * k);
    if (x < 0 || y < cellCut.top || x >= CROP_W || y >= CROP_H - cellCut.bottom) continue;
    const cc = cellCard.card;
    if (cc && (y < cc.top || y > cc.bottom || x < cc.aL - y * cc.slope + cellCard.inset || x > cc.aR - y * cc.slope - cellCard.inset)) continue;
    if (fgOn) for (let yy = y - 1; yy <= y + 1; yy++) for (let xx = x - 1; xx <= x + 1; xx++) if (xx >= 0 && yy >= 0 && xx < CROP_W && yy < CROP_H) fgCover[yy * CROP_W + xx] = 1;
    const o = (y * CROP_W + x) * 3;
    const r = px[o];
    const g = px[o + 1];
    const b = px[o + 2];
    const ar = ref.rgb[i * 3];
    const ag = ref.rgb[i * 3 + 1];
    const ab = ref.rgb[i * 3 + 2];
    const reg = config.rule ? ref.region : undefined;
    let w = 1;
    const bg = cellBg.rgb;
    if (bg) w = 1 - cellBg.maxW * Math.max(0, 1 - Math.hypot(ar - bg[0], ag - bg[1], ab - bg[2]) / cellBg.d);
    const inside =
      !reg ||
      (ref.u[i] >= reg.u0 &&
        ref.u[i] <= reg.u1 &&
        ref.v[i] >= reg.v0 &&
        ref.v[i] <= reg.v1 &&
        (!reg.diag || ref.u[i] - reg.diag.cu > ref.v[i] - reg.diag.cv) &&
        (!reg.circle || (ref.u[i] - reg.circle.cu) ** 2 + (ref.v[i] - reg.circle.cv) ** 2 <= reg.circle.r ** 2));
    if (inside) {
      nn += w;
      sa += w * (ar + ag + ab);
      sb += w * (r + g + b);
      saa += w * (ar * ar + ag * ag + ab * ab);
      sbb += w * (r * r + g * g + b * b);
      sab += w * (ar * r + ag * g + ab * b);
      if (pc) {
        chAcc[0] += w * ar;
        chAcc[1] += w * r;
        chAcc[2] += w * ar * ar;
        chAcc[3] += w * r * r;
        chAcc[4] += w * ar * r;
        chAcc[5] += w * ag;
        chAcc[6] += w * g;
        chAcc[7] += w * ag * ag;
        chAcc[8] += w * g * g;
        chAcc[9] += w * ag * g;
        chAcc[10] += w * ab;
        chAcc[11] += w * b;
        chAcc[12] += w * ab * ab;
        chAcc[13] += w * b * b;
        chAcc[14] += w * ab * b;
      }
    }
    if (config.centerMode === 1 && Math.abs(ref.u[i]) <= cu && Math.abs(ref.v[i]) <= cv) {
      m++;
      ma += ar + ag + ab;
      mb += r + g + b;
      maa += ar * ar + ag * ag + ab * ab;
      mbb += r * r + g * g + b * b;
      mab += ar * r + ag * g + ab * b;
    }
    cr += w * r;
    cg += w * g;
    cb += w * b;
    wr += w * ar;
    wg += w * ag;
    wb += w * ab;
    np += w;
  }
  if (fgOn && cellFg.pts && cellFg.rgb) {
    const reg = config.rule ? ref.region : undefined;
    const wf = cellFg.w;
    for (let q = 0; q < cellFg.pts.length / 2; q++) {
      const x = cellFg.pts[q * 2];
      const y = cellFg.pts[q * 2 + 1];
      if (fgCover[y * CROP_W + x] === 1) continue;
      const u = (x - cx) / k;
      const v = (y - cy) / k;
      if (
        reg &&
        !(
          u >= reg.u0 &&
          u <= reg.u1 &&
          v >= reg.v0 &&
          v <= reg.v1 &&
          (!reg.diag || u - reg.diag.cu > v - reg.diag.cv) &&
          (!reg.circle || (u - reg.circle.cu) ** 2 + (v - reg.circle.cv) ** 2 <= reg.circle.r ** 2)
        )
      )
        continue;
      const r = cellFg.rgb[q * 3];
      const g = cellFg.rgb[q * 3 + 1];
      const b = cellFg.rgb[q * 3 + 2];
      let br = cellFg.bg[0];
      let bgc = cellFg.bg[1];
      let bb = cellFg.bg[2];
      if (cellFg.bgImg) {
        const o2 = (y * CROP_W + x) * 3;
        br = cellFg.bgImg[o2];
        bgc = cellFg.bgImg[o2 + 1];
        bb = cellFg.bgImg[o2 + 2];
      }
      nn += wf;
      fgN++;
      sa += wf * (br + bgc + bb);
      sb += wf * (r + g + b);
      saa += wf * (br * br + bgc * bgc + bb * bb);
      sbb += wf * (r * r + g * g + b * b);
      sab += wf * (br * r + bgc * g + bb * b);
      if (pc) {
        chAcc[0] += wf * br;
        chAcc[1] += wf * r;
        chAcc[2] += wf * br * br;
        chAcc[3] += wf * r * r;
        chAcc[4] += wf * br * r;
        chAcc[5] += wf * bgc;
        chAcc[6] += wf * g;
        chAcc[7] += wf * bgc * bgc;
        chAcc[8] += wf * g * g;
        chAcc[9] += wf * bgc * g;
        chAcc[10] += wf * bb;
        chAcc[11] += wf * b;
        chAcc[12] += wf * bb * bb;
        chAcc[13] += wf * b * b;
        chAcc[14] += wf * bb * b;
      }
    }
  }
  n = nn * 3;
  if (nn < 20 || np < 20) return -1;
  let cov = sab - (sa * sb) / n;
  let va = saa - (sa * sa) / n;
  let vb = sbb - (sb * sb) / n;
  if (pc) {
    cov = 0;
    va = 0;
    vb = 0;
    for (let c = 0; c < 3; c++) {
      const j = c * 5;
      cov += chAcc[j + 4] - (chAcc[j] * chAcc[j + 1]) / nn;
      va += chAcc[j + 2] - (chAcc[j] * chAcc[j]) / nn;
      vb += chAcc[j + 3] - (chAcc[j + 1] * chAcc[j + 1]) / nn;
    }
  }
  const ncc = cov / Math.max(1e-9, Math.sqrt(va * vb));
  let val = ncc;
  if (config.centerMode === 1 && m >= 10) {
    const mn = m * 3;
    const c = (mab - (ma * mb) / mn) / Math.max(1e-9, Math.sqrt((maa - (ma * ma) / mn) * (mbb - (mb * mb) / mn)));
    val = (1 - config.centerWeight) * ncc + config.centerWeight * c;
  } else if (config.centerMode === 2 && ref.grad) {
    const c = gradNcc(ref.grad, p, px, (config.centerFrac / 2) * p.s, (config.centerFrac / 2) * p.s * (REF_H / REF_W));
    val = (1 - config.centerWeight) * ncc + config.centerWeight * c;
  }
  val = config.gradWeight > 0 && ref.grad ? (1 - config.gradWeight) * ncc + config.gradWeight * gradNcc(ref.grad, p, px) : val;
  const pen = cellPenalty.map?.get(ref.key) ?? 0;
  val -= pen;
  if (lcnConfig.weight > 0 && ref.lcn) val = (1 - lcnConfig.weight) * val + lcnConfig.weight * lcnNcc(ref.lcn, p, px);
  lastParts.ncc = ncc;
  lastParts.penalty = pen;
  lastParts.iconPixels = np;
  lastParts.fgPixels = fgN;
  lastParts.dist = 0;
  lastParts.total = val;
  if (colorWeight === 0) return val;
  const rm = cellBg.rgb ? [wr / np, wg / np, wb / np] : ref.mean;
  const dist = Math.hypot(rm[0] - cr / np, rm[1] - cg / np, rm[2] - cb / np) / (255 * Math.SQRT2);
  lastParts.dist = dist;
  lastParts.total = val - colorWeight * dist;
  return val - colorWeight * dist;
}

/**
 * NCC over the observed foreground only (the screenshot-filtered pixels of cellFg): reference colour where the placed icon covers the pixel,
 * the background colour where it does not. Independent of the reference's own alpha support, so it also punishes a narrow reference.
 * Returns -2 when no foreground was extracted for the cell.
 */
export function fgNcc(ref: Ref, p: Placement, px: Uint8Array): number {
  if (!cellFg.pts || !cellFg.rgb) return -2;
  const k = p.s / REF_W;
  const cx = CROP_W / 2 + p.dx;
  const cy = CROP_H / 2 + p.dy;
  const paint = new Int16Array(CROP_W * CROP_H * 3).fill(-1);
  for (let i = 0; i < ref.u.length; i++) {
    const x = Math.round(cx + ref.u[i] * k);
    const y = Math.round(cy + ref.v[i] * k);
    for (let yy = y - 1; yy <= y + 1; yy++)
      for (let xx = x - 1; xx <= x + 1; xx++) {
        if (xx < 0 || yy < 0 || xx >= CROP_W || yy >= CROP_H) continue;
        const o = (yy * CROP_W + xx) * 3;
        paint[o] = ref.rgb[i * 3];
        paint[o + 1] = ref.rgb[i * 3 + 1];
        paint[o + 2] = ref.rgb[i * 3 + 2];
      }
  }
  let n = 0;
  let sa = 0;
  let sb = 0;
  let saa = 0;
  let sbb = 0;
  let sab = 0;
  for (let q = 0; q < cellFg.pts.length / 2; q++) {
    const o = (cellFg.pts[q * 2 + 1] * CROP_W + cellFg.pts[q * 2]) * 3;
    const covered = paint[o] >= 0;
    for (let c = 0; c < 3; c++) {
      const a = covered ? paint[o + c] : cellFg.bg[c];
      const b = px[o + c];
      n++;
      sa += a;
      sb += b;
      saa += a * a;
      sbb += b * b;
      sab += a * b;
    }
  }
  if (n < 30) return -2;
  return (sab - (sa * sb) / n) / Math.max(1e-9, Math.sqrt((saa - (sa * sa) / n) * (sbb - (sb * sb) / n)));
}

export function topMatches(
  refs: Ref[],
  placements: Record<'item' | 'equipment', Placement>,
  px: Uint8Array,
  colorWeight: number,
  k: number,
  shift: { dx: number; dy: number } = { dx: 0, dy: 0 },
): Match[] {
  const best: Match[] = [];
  for (const ref of refs) {
    const base = ref.cls === 4 ? placements.equipment : placements.item;
    const s = score(ref, { s: base.s, dx: base.dx + shift.dx, dy: base.dy + shift.dy }, px, colorWeight);
    if (best.length < k || s > best[best.length - 1].score) {
      best.push({ key: ref.key, score: s });
      best.sort((a, b) => b.score - a.score);
      if (best.length > k) best.pop();
    }
  }
  return best;
}

export interface TwoStageOptions {
  colorWeight: number;
  /** Candidates that survive the cheap first pass. */
  keep: number;
  /** Second pass searches placements within +-radius crop pixels around the group placement. */
  radius: number;
  /** Coarse grid step of the second pass; the best coarse position is then refined with +-1 pixel steps. */
  coarse: number;
  k: number;
}

/**
 * Pass 1 scores every candidate at the nominal placement; pass 2 re-scores only the best few over small position shifts,
 * because the cell box is a few pixels off the card and masked correlation is very sensitive to that.
 */
export function topMatchesTwoStage(refs: Ref[], placements: Record<'item' | 'equipment', Placement>, px: Uint8Array, o: TwoStageOptions): Match[] {
  const first = topMatches(refs, placements, px, o.colorWeight, o.keep);
  const byKey = new Map(refs.map((r) => [r.key, r]));
  const out: Match[] = [];
  for (const m of first) {
    const ref = byKey.get(m.key) as Ref;
    const base = ref.cls === 4 ? placements.equipment : placements.item;
    let best = m.score;
    let bx = 0;
    let by = 0;
    const tryShift = (dx: number, dy: number): void => {
      const sc = score(ref, { s: base.s, dx: base.dx + dx, dy: base.dy + dy }, px, o.colorWeight);
      if (sc > best) {
        best = sc;
        bx = dx;
        by = dy;
      }
    };
    for (let dy = -o.radius; dy <= o.radius; dy += o.coarse) for (let dx = -o.radius; dx <= o.radius; dx += o.coarse) if (dx !== 0 || dy !== 0) tryShift(dx, dy);
    if (o.coarse > 1) {
      const cx = bx;
      const cy = by;
      for (let dy = -o.coarse + 1; dy < o.coarse; dy++) for (let dx = -o.coarse + 1; dx < o.coarse; dx++) if (dx !== 0 || dy !== 0) tryShift(cx + dx, cy + dy);
    }
    out.push({ key: m.key, score: best, dx: bx, dy: by });
  }
  out.sort((a, b) => b.score - a.score);
  return out.slice(0, o.k);
}

export interface SpiralStage {
  /** Search box half-sizes in crop px (dx in +-rx, dy in +-ry). */
  rx: number;
  ry: number;
  /** Position step inside this stage (positions of earlier, smaller boxes are not repeated). */
  step: number;
}
export interface SpiralOptions {
  colorWeight: number;
  /** Candidates that survive the cheap first pass (at the nominal placement). */
  keep: number;
  k: number;
  stages: SpiralStage[];
  /** A stage ends the search when the best total score reaches this value; the last stage is always final. */
  threshold: number;
  /** Centre of the search boxes (the shift found for a neighbouring cell); default is the nominal placement. */
  origin?: { dx: number; dy: number };
}
export const spiralStats = { stage: [0, 0, 0, 0, 0, 0], cells: 0 };

/**
 * Stage-by-stage position search over growing boxes (taller than wide: the cell box is off more vertically than horizontally).
 * Only positions outside the previous box are scored, the best score per candidate is kept across stages, and a stage that
 * reaches the threshold ends the search; coarse stages are refined by +-(step-1) px around each candidate's best position.
 */
export function topMatchesSpiral(refs: Ref[], placements: Record<'item' | 'equipment', Placement>, px: Uint8Array, o: SpiralOptions): Match[] {
  const ox = o.origin?.dx ?? 0;
  const oy = o.origin?.dy ?? 0;
  const first = topMatches(refs, placements, px, o.colorWeight, o.keep, o.origin);
  const byKey = new Map(refs.map((r) => [r.key, r]));
  const state = first.map((m) => ({ m: { ...m, dx: ox, dy: oy }, ref: byKey.get(m.key) })).filter((entry): entry is { m: Match & { dx: number; dy: number }; ref: Ref } => entry.ref !== undefined);
  const tryShift = (st: (typeof state)[number], dx: number, dy: number): void => {
    const base = st.ref.cls === 4 ? placements.equipment : placements.item;
    const sc = score(st.ref, { s: base.s, dx: base.dx + dx, dy: base.dy + dy }, px, o.colorWeight);
    if (sc > st.m.score) st.m = { key: st.m.key, score: sc, dx, dy };
  };
  spiralStats.cells++;
  let prx = -1;
  let pry = -1;
  for (let i = 0; i < o.stages.length; i++) {
    const { rx, ry, step } = o.stages[i];
    const last = i === o.stages.length - 1;
    for (const st of state) {
      for (let dy = -ry; dy <= ry; dy += step)
        for (let dx = -rx; dx <= rx; dx += step) {
          if (Math.abs(dx) <= prx && Math.abs(dy) <= pry) continue;
          tryShift(st, ox + dx, oy + dy);
        }
    }
    prx = rx;
    pry = ry;
    const done = last || Math.max(...state.map((x) => x.m.score)) >= o.threshold;
    if (done) {
      if (step > 1) {
        for (const st of state) {
          const cx = st.m.dx;
          const cy = st.m.dy;
          for (let dy = -(step - 1); dy < step; dy++) for (let dx = -(step - 1); dx < step; dx++) if (dx !== 0 || dy !== 0) tryShift(st, cx + dx, cy + dy);
        }
      }
      spiralStats.stage[i]++;
      break;
    }
  }
  return state
    .map((x) => x.m)
    .sort((a, b) => b.score - a.score)
    .slice(0, o.k);
}

/** Nearest-centroid card rarity (0..3) from the top-corner background patches (first 6 feature dims). */
export class RarityClassifier {
  private readonly centroids: number[][] = [];
  constructor(samples: Array<{ feature: number[]; rarity: number }>) {
    for (let r = 0; r < 4; r++) {
      const g = samples.filter((x) => x.rarity === r);
      const dim = samples[0].feature.length;
      this.centroids.push(g.length ? Array.from({ length: dim }, (_, d) => g.reduce((a, x) => a + x.feature[d], 0) / g.length) : Array.from({ length: dim }, () => 1e9));
    }
  }
  distances(feature: number[]): number[] {
    return this.centroids.map((c) => Math.sqrt(c.reduce((a, v, k) => a + (v - feature[k]) ** 2, 0)));
  }
}
