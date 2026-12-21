// Position / scale search strategies for one cell against one reference, all using the same simplified score
// (ZNCC over RGB inside the card minus 2 x normalised mean-colour distance), so only the search differs:
//   gridSearch   exhaustive template matching over offsets and icon scales
//   pyramid      cell and reference binned 4x4 -> 2x2 -> 1x1, search at the coarse level, refine around the best
//   eccAlign     Gauss-Newton maximisation of the zero-mean normalised correlation over (dx, dy, scale) from the nominal pose (ECC-style)
import { CROP_H, CROP_W, REF_W, type Placement, type Ref } from './iconMatcher.ts';

export interface Card {
  aL: number;
  aR: number;
  top: number;
  bottom: number;
  slope: number;
}
export interface Pose {
  dx: number;
  dy: number;
  m: number;
  score: number;
}

/** Reference points in crop pixels from the icon centre at the nominal scale, optionally averaged into bins of `bin` pixels. */
export interface Pts {
  u: Float32Array;
  v: Float32Array;
  rgb: Float32Array;
  bin: number;
}
export function refPoints(ref: Ref, place: Placement, bin: number): Pts {
  const k = place.s / REF_W;
  if (bin === 1) return { u: ref.u.map((x) => x * k), v: ref.v.map((x) => x * k), rgb: ref.rgb, bin };
  const acc = new Map<number, { u: number; v: number; r: number; g: number; b: number; n: number }>();
  for (let i = 0; i < ref.u.length; i++) {
    const bx = Math.floor((ref.u[i] * k) / bin);
    const by = Math.floor((ref.v[i] * k) / bin);
    const id = by * 4096 + bx;
    const a = acc.get(id) ?? { u: (bx + 0.5) * bin, v: (by + 0.5) * bin, r: 0, g: 0, b: 0, n: 0 };
    a.r += ref.rgb[i * 3];
    a.g += ref.rgb[i * 3 + 1];
    a.b += ref.rgb[i * 3 + 2];
    a.n++;
    acc.set(id, a);
  }
  const vals = [...acc.values()];
  return { u: Float32Array.from(vals.map((a) => a.u)), v: Float32Array.from(vals.map((a) => a.v)), rgb: Float32Array.from(vals.flatMap((a) => [a.r / a.n, a.g / a.n, a.b / a.n])), bin };
}

/** The cell at one binning level: mean RGB per bin (float), plus the card for the mask. */
export interface Plane {
  rgb: Float32Array;
  w: number;
  h: number;
  bin: number;
}
export function binCell(px: Uint8Array, bin: number): Plane {
  const w = Math.floor(CROP_W / bin);
  const h = Math.floor(CROP_H / bin);
  const out = new Float32Array(w * h * 3);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      for (let ch = 0; ch < 3; ch++) {
        let s = 0;
        for (let dy = 0; dy < bin; dy++) for (let dx = 0; dx < bin; dx++) s += px[((y * bin + dy) * CROP_W + x * bin + dx) * 3 + ch];
        out[(y * w + x) * 3 + ch] = s / (bin * bin);
      }
  return { rgb: out, w, h, bin };
}

export function scorePose(pts: Pts, plane: Plane, card: Card | null, place: Placement, dx: number, dy: number, m: number): number {
  const bin = plane.bin;
  const cx = CROP_W / 2 + place.dx + dx;
  const cy = CROP_H / 2 + place.dy + dy;
  let n = 0,
    sa = 0,
    sb = 0,
    saa = 0,
    sbb = 0,
    sab = 0,
    np = 0,
    ar = 0,
    ag = 0,
    ab = 0,
    br = 0,
    bg = 0,
    bb = 0;
  for (let i = 0; i < pts.u.length; i++) {
    const X = cx + m * pts.u[i];
    const Y = cy + m * pts.v[i];
    if (card && (Y < card.top || Y > card.bottom || X < card.aL - Y * card.slope + 2 || X > card.aR - Y * card.slope - 2)) continue;
    const j = bin === 1 ? Math.floor(X + 0.5) : Math.floor(X / bin);
    const l = bin === 1 ? Math.floor(Y + 0.5) : Math.floor(Y / bin);
    if (j < 0 || l < 0 || j >= plane.w || l >= plane.h) continue;
    const o = (l * plane.w + j) * 3;
    for (let ch = 0; ch < 3; ch++) {
      const a = pts.rgb[i * 3 + ch];
      const b = plane.rgb[o + ch];
      sa += a;
      sb += b;
      saa += a * a;
      sbb += b * b;
      sab += a * b;
      n++;
    }
    ar += pts.rgb[i * 3];
    ag += pts.rgb[i * 3 + 1];
    ab += pts.rgb[i * 3 + 2];
    br += plane.rgb[o];
    bg += plane.rgb[o + 1];
    bb += plane.rgb[o + 2];
    np++;
  }
  if (np < 12) return -1;
  const ncc = (sab - (sa * sb) / n) / Math.max(1e-9, Math.sqrt((saa - (sa * sa) / n) * (sbb - (sb * sb) / n)));
  return ncc - 2 * (Math.hypot((ar - br) / np, (ag - bg) / np, (ab - bb) / np) / (255 * Math.SQRT2));
}

export interface Level {
  pts: Pts;
  plane: Plane;
}

export function gridSearch(lv: Level, card: Card | null, place: Placement, range: number, scales: number[]): Pose {
  let best: Pose = { dx: 0, dy: 0, m: 1, score: -9 };
  for (const m of scales)
    for (let dy = -range; dy <= range; dy++)
      for (let dx = -range; dx <= range; dx++) {
        const s = scorePose(lv.pts, lv.plane, card, place, dx, dy, m);
        if (s > best.score) best = { dx, dy, m, score: s };
      }
  return best;
}

/** Coarse (bin 4, +-range) -> middle (bin 2, +-2) -> fine (bin 1, +-1 and scale +-2 %, +-4 %). */
export function pyramid(l4: Level, l2: Level, l1: Level, card: Card | null, place: Placement, range: number): Pose {
  let best: Pose = { dx: 0, dy: 0, m: 1, score: -9 };
  for (let dy = -range; dy <= range; dy += 4)
    for (let dx = -range; dx <= range; dx += 4) {
      const s = scorePose(l4.pts, l4.plane, card, place, dx, dy, 1);
      if (s > best.score) best = { dx, dy, m: 1, score: s };
    }
  const c2 = best;
  best = { ...c2, score: -9 };
  for (const m of [0.96, 1, 1.04])
    for (let dy = c2.dy - 2; dy <= c2.dy + 2; dy += 2)
      for (let dx = c2.dx - 2; dx <= c2.dx + 2; dx += 2) {
        const s = scorePose(l2.pts, l2.plane, card, place, dx, dy, m);
        if (s > best.score) best = { dx, dy, m, score: s };
      }
  const c1 = best;
  best = { ...c1, score: -9 };
  for (const m of [c1.m - 0.04, c1.m - 0.02, c1.m, c1.m + 0.02, c1.m + 0.04])
    for (let dy = c1.dy - 1; dy <= c1.dy + 1; dy++)
      for (let dx = c1.dx - 1; dx <= c1.dx + 1; dx++) {
        const s = scorePose(l1.pts, l1.plane, card, place, dx, dy, m);
        if (s > best.score) best = { dx, dy, m, score: s };
      }
  return best;
}

/** Luma planes of the cell (full resolution, blurred and sharp) with gradients, for the ECC-style alignment. */
export interface LumaGrad {
  w: number;
  h: number;
  luma: Float32Array;
  gx: Float32Array;
  gy: Float32Array;
}
export function lumaGrad(px: Uint8Array, blur: number): LumaGrad {
  const w = CROP_W,
    h = CROP_H;
  let a = new Float32Array(w * h);
  for (let i = 0; i < a.length; i++) a[i] = 0.299 * px[i * 3] + 0.587 * px[i * 3 + 1] + 0.114 * px[i * 3 + 2];
  for (let it = 0; it < blur; it++) {
    const b = new Float32Array(w * h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        let s = 0,
          c = 0;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx,
              yy = y + dy;
            if (xx >= 0 && yy >= 0 && xx < w && yy < h) {
              s += a[yy * w + xx];
              c++;
            }
          }
        b[y * w + x] = s / c;
      }
    a = b;
  }
  const gx = new Float32Array(w * h),
    gy = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      gx[y * w + x] = (a[y * w + x + 1] - a[y * w + x - 1]) / 2;
      gy[y * w + x] = (a[(y + 1) * w + x] - a[(y - 1) * w + x]) / 2;
    }
  return { w, h, luma: a, gx, gy };
}
const bil = (p: Float32Array, w: number, x: number, y: number): number => {
  const x0 = Math.floor(x),
    y0 = Math.floor(y),
    fx = x - x0,
    fy = y - y0;
  return p[y0 * w + x0] * (1 - fx) * (1 - fy) + p[y0 * w + x0 + 1] * fx * (1 - fy) + p[(y0 + 1) * w + x0] * (1 - fx) * fy + p[(y0 + 1) * w + x0 + 1] * fx * fy;
};

/** One Gauss-Newton run on ZNCC of luma over (tx, ty, sigma) with m = 1 + sigma. Returns the final pose (not yet scored with RGB). */
export function eccAlign(
  pts: Pts,
  refLuma: Float32Array,
  cell: LumaGrad,
  card: Card | null,
  place: Placement,
  start: { dx: number; dy: number; m: number },
  iters: number,
  limit?: { dx: number; dy: number; maxShift: number; maxScale: number },
): { dx: number; dy: number; m: number } {
  let tx = start.dx,
    ty = start.dy,
    sg = start.m - 1;
  const cx0 = CROP_W / 2 + place.dx,
    cy0 = CROP_H / 2 + place.dy;
  const N = pts.u.length;
  const t = new Float32Array(N),
    w = new Float32Array(N),
    d0 = new Float32Array(N),
    d1 = new Float32Array(N),
    d2 = new Float32Array(N),
    ok = new Uint8Array(N);
  for (let it = 0; it < iters; it++) {
    let cnt = 0,
      mt = 0,
      mw = 0;
    for (let i = 0; i < N; i++) {
      const X = cx0 + tx + (1 + sg) * pts.u[i],
        Y = cy0 + ty + (1 + sg) * pts.v[i];
      ok[i] = 0;
      if (X < 1 || Y < 1 || X >= cell.w - 2 || Y >= cell.h - 2) continue;
      if (card && (Y < card.top || Y > card.bottom || X < card.aL - Y * card.slope + 2 || X > card.aR - Y * card.slope - 2)) continue;
      ok[i] = 1;
      cnt++;
      t[i] = refLuma[i];
      w[i] = bil(cell.luma, cell.w, X, Y);
      const gx = bil(cell.gx, cell.w, X, Y),
        gy = bil(cell.gy, cell.w, X, Y);
      d0[i] = gx;
      d1[i] = gy;
      d2[i] = gx * pts.u[i] + gy * pts.v[i];
      mt += t[i];
      mw += w[i];
    }
    if (cnt < 30) break;
    mt /= cnt;
    mw /= cnt;
    let nt = 0,
      nw = 0,
      m0 = 0,
      m1 = 0,
      m2 = 0;
    for (let i = 0; i < N; i++)
      if (ok[i]) {
        nt += (t[i] - mt) ** 2;
        nw += (w[i] - mw) ** 2;
        m0 += d0[i];
        m1 += d1[i];
        m2 += d2[i];
      }
    nt = Math.sqrt(nt) || 1e-9;
    nw = Math.sqrt(nw) || 1e-9;
    m0 /= cnt;
    m1 /= cnt;
    m2 /= cnt;
    // J columns of the normalised warped image: (D - what * (what . D)) / |w~|, residual r = that - what.
    let dot0 = 0,
      dot1 = 0,
      dot2 = 0;
    for (let i = 0; i < N; i++)
      if (ok[i]) {
        const wh = (w[i] - mw) / nw;
        dot0 += wh * (d0[i] - m0);
        dot1 += wh * (d1[i] - m1);
        dot2 += wh * (d2[i] - m2);
      }
    const A = [0, 0, 0, 0, 0, 0, 0, 0, 0],
      b = [0, 0, 0];
    for (let i = 0; i < N; i++)
      if (ok[i]) {
        const wh = (w[i] - mw) / nw,
          th = (t[i] - mt) / nt,
          r = th - wh;
        const j0 = (d0[i] - m0 - wh * dot0) / nw,
          j1 = (d1[i] - m1 - wh * dot1) / nw,
          j2 = (d2[i] - m2 - wh * dot2) / nw;
        A[0] += j0 * j0;
        A[1] += j0 * j1;
        A[2] += j0 * j2;
        A[4] += j1 * j1;
        A[5] += j1 * j2;
        A[8] += j2 * j2;
        b[0] += j0 * r;
        b[1] += j1 * r;
        b[2] += j2 * r;
      }
    A[3] = A[1];
    A[6] = A[2];
    A[7] = A[5];
    const lam = (1e-3 * (A[0] + A[4] + A[8])) / 3 + 1e-12;
    A[0] += lam;
    A[4] += lam;
    A[8] += lam;
    const det = A[0] * (A[4] * A[8] - A[5] * A[7]) - A[1] * (A[3] * A[8] - A[5] * A[6]) + A[2] * (A[3] * A[7] - A[4] * A[6]);
    if (Math.abs(det) < 1e-20) break;
    const inv = [
      (A[4] * A[8] - A[5] * A[7]) / det,
      (A[2] * A[7] - A[1] * A[8]) / det,
      (A[1] * A[5] - A[2] * A[4]) / det,
      (A[5] * A[6] - A[3] * A[8]) / det,
      (A[0] * A[8] - A[2] * A[6]) / det,
      (A[2] * A[3] - A[0] * A[5]) / det,
      (A[3] * A[7] - A[4] * A[6]) / det,
      (A[1] * A[6] - A[0] * A[7]) / det,
      (A[0] * A[4] - A[1] * A[3]) / det,
    ];
    const dtx = inv[0] * b[0] + inv[1] * b[1] + inv[2] * b[2];
    const dty = inv[3] * b[0] + inv[4] * b[1] + inv[5] * b[2];
    const dsg = inv[6] * b[0] + inv[7] * b[1] + inv[8] * b[2];
    tx += Math.max(-2, Math.min(2, dtx));
    ty += Math.max(-2, Math.min(2, dty));
    sg += Math.max(-0.03, Math.min(0.03, dsg));
    sg = Math.max(-0.12, Math.min(0.12, sg));
    if (limit) {
      // Stay within a box around the pose the search started from (the used shift, scale 1).
      tx = Math.max(limit.dx - limit.maxShift, Math.min(limit.dx + limit.maxShift, tx));
      ty = Math.max(limit.dy - limit.maxShift, Math.min(limit.dy + limit.maxShift, ty));
      sg = Math.max(-limit.maxScale, Math.min(limit.maxScale, sg));
    }
    if (Math.abs(dtx) < 0.02 && Math.abs(dty) < 0.02 && Math.abs(dsg) < 0.0005) break;
  }
  return { dx: tx, dy: ty, m: 1 + sg };
}

/** ZNCC of the luma (the objective of eccAlign) at a pose, over the reference points that land inside the card. */
export function lumaZncc(pts: Pts, refLuma: Float32Array, cell: LumaGrad, card: Card | null, place: Placement, pose: { dx: number; dy: number; m: number }): number {
  const cx0 = CROP_W / 2 + place.dx + pose.dx,
    cy0 = CROP_H / 2 + place.dy + pose.dy;
  let n = 0,
    sa = 0,
    sb = 0,
    saa = 0,
    sbb = 0,
    sab = 0;
  for (let i = 0; i < pts.u.length; i++) {
    const X = cx0 + pose.m * pts.u[i],
      Y = cy0 + pose.m * pts.v[i];
    if (X < 1 || Y < 1 || X >= cell.w - 2 || Y >= cell.h - 2) continue;
    if (card && (Y < card.top || Y > card.bottom || X < card.aL - Y * card.slope + 2 || X > card.aR - Y * card.slope - 2)) continue;
    const a = refLuma[i],
      b = bil(cell.luma, cell.w, X, Y);
    sa += a;
    sb += b;
    saa += a * a;
    sbb += b * b;
    sab += a * b;
    n++;
  }
  if (n < 30) return -1;
  return (sab - (sa * sb) / n) / Math.max(1e-9, Math.sqrt((saa - (sa * sa) / n) * (sbb - (sb * sb) / n)));
}
