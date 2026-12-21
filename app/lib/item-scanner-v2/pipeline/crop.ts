// Cell crop for the matcher, from a decoded frame: cut the cell rectangle at a uniform scale, then normalise so that the detected card has a fixed
// width and centre (what rebuildCrops.ts + the NORM=1 step of matcherSetup.ts do in two resamplings, here in ONE bilinear sampling of the frame).
// Pure JS: the same code runs in Node and in the browser, so the crops of both are identical.
import { CARD_SLOPE, type CardEdges } from '../gridDetector.ts';
import { CROP_H, CROP_W } from '../iconMatcher.ts';
import type { Card } from '../rarityBand.ts';

export interface Frame {
  data: Uint8Array | Uint8ClampedArray;
  width: number;
  height: number;
}
export interface CellRect {
  x: number;
  y: number;
  w: number;
  h: number;
}
const PANEL = [196, 207, 211];
const NORM_W = 100;

export interface CroppedCell {
  px: Uint8Array;
  card: Card | null;
  /** Cell centre in frame pixels (for the shift calibration line). */ cx: number;
  cy: number;
}

/** Window of the plain cut: the cell width, the matcher aspect, centred on the cell. */
function windowOf(cell: CellRect): { left: number; top: number; bw: number; bh: number } {
  const bw = Math.max(8, Math.round(cell.w));
  const bh = Math.max(8, Math.round((CROP_H * bw) / CROP_W));
  return { left: Math.round(cell.x), top: Math.round(cell.y + cell.h / 2 - bh / 2), bw, bh };
}

/**
 * One normalisation scale for a whole frame: every cell of a frame has the same size, so the scale is the MEDIAN over the cells of
 * NORM_W / (detected card width in plain-crop pixels). A cell whose own card width differs a little is simply cut a bit off, not rescaled.
 */
export function frameScale(cells: Array<{ cell: CellRect; edges: CardEdges }>): number | undefined {
  const ks: number[] = [];
  for (const { cell, edges } of cells) {
    if (edges.aL === null || edges.aR === null) continue;
    const { bw } = windowOf(cell);
    const w = ((edges.aR - edges.aL) * CROP_W) / bw;
    if (w > 20) ks.push(NORM_W / w);
  }
  if (ks.length === 0) return undefined;
  ks.sort((a, b) => a - b);
  return ks[Math.floor(ks.length / 2)];
}

/** `scale` = the frame's normalisation scale (see frameScale); without it each cell is scaled by its own card width. */
/** `tight`: everything outside the detected card (parallelogram of the four edges) is painted with the panel colour, so the crop holds the card only. */
export const cropConfig = { tight: false };

export function cutCell(frame: Frame, cell: CellRect, edges: CardEdges, scale?: number): CroppedCell {
  const { left, top, bw, bh } = windowOf(cell);
  const toX = (a: number): number => ((a - top * CARD_SLOPE - left) * CROP_W) / bw;
  const toY = (y: number): number => ((y - top) * CROP_H) / bh;
  const have = edges.aL !== null && edges.aR !== null && edges.top !== null && edges.bottom !== null && edges.topFull !== null && edges.bottomFull !== null;
  // Card in plain-crop coordinates.
  const cs = (CARD_SLOPE * bh * CROP_W) / (bw * CROP_H);
  const c = have
    ? {
        aL: toX(edges.aL as number),
        aR: toX(edges.aR as number),
        top: toY(edges.top as number),
        bottom: toY(edges.bottom as number),
        topFull: toY(edges.topFull as number),
        bottomFull: toY(edges.bottomFull as number),
        slope: cs,
      }
    : null;
  // Normalisation: scale k so the card is NORM_W wide, centred on the whole card.
  let k = 1;
  let xc = CROP_W / 2;
  let yc = CROP_H / 2;
  if (c) {
    k = scale ?? NORM_W / (c.aR - c.aL);
    yc = (c.topFull + c.bottomFull) / 2;
    xc = (c.aL + c.aR) / 2 - yc * c.slope;
  }
  const out = new Uint8Array(CROP_W * CROP_H * 3);
  const { data, width: W, height: H } = frame;
  const at = (x: number, y: number, ch: number): number => (x < 0 || y < 0 || x >= W || y >= H ? PANEL[ch] : data[(y * W + x) * 4 + ch]);
  // A normalised pixel covers (bw / CROP_W) / k frame pixels per side; when that is above 1 the frame is reduced, so several sub-samples are averaged
  // (box filter) instead of one bilinear tap, which would alias.
  const step = bw / CROP_W / k;
  const n = Math.min(3, Math.max(1, Math.round(step)));
  const nn = n * n;
  const sub = new Float64Array(n);
  for (let i = 0; i < n; i++) sub[i] = ((i + 0.5) / n - 0.5) * step;
  // Frame position of every output column / row (centre of the sub-sample grid), computed once.
  const bxs = new Float64Array(CROP_W);
  const bys = new Float64Array(CROP_H);
  for (let x = 0; x < CROP_W; x++) bxs[x] = left + ((xc + (x - CROP_W / 2) / k) * bw) / CROP_W;
  for (let y = 0; y < CROP_H; y++) bys[y] = top + ((yc + (y - CROP_H / 2) / k) * bh) / CROP_H;
  for (let y = 0; y < CROP_H; y++) {
    const by = bys[y];
    for (let x = 0; x < CROP_W; x++) {
      const bx = bxs[x];
      let a0 = 0;
      let a1 = 0;
      let a2 = 0;
      for (let j = 0; j < n; j++) {
        const sy = by + sub[j];
        const y0 = Math.floor(sy);
        const fy = sy - y0;
        for (let i = 0; i < n; i++) {
          const sx = bx + sub[i];
          const x0 = Math.floor(sx);
          const fx = sx - x0;
          if (x0 >= 0 && y0 >= 0 && x0 + 1 < W && y0 + 1 < H) {
            // Interior: no bounds checks, the three channels share the neighbour offsets.
            const o00 = (y0 * W + x0) * 4;
            const o10 = o00 + 4;
            const o01 = o00 + W * 4;
            const o11 = o01 + 4;
            a0 += data[o00] * (1 - fx) * (1 - fy) + data[o10] * fx * (1 - fy) + data[o01] * (1 - fx) * fy + data[o11] * fx * fy;
            a1 += data[o00 + 1] * (1 - fx) * (1 - fy) + data[o10 + 1] * fx * (1 - fy) + data[o01 + 1] * (1 - fx) * fy + data[o11 + 1] * fx * fy;
            a2 += data[o00 + 2] * (1 - fx) * (1 - fy) + data[o10 + 2] * fx * (1 - fy) + data[o01 + 2] * (1 - fx) * fy + data[o11 + 2] * fx * fy;
          } else {
            a0 += at(x0, y0, 0) * (1 - fx) * (1 - fy) + at(x0 + 1, y0, 0) * fx * (1 - fy) + at(x0, y0 + 1, 0) * (1 - fx) * fy + at(x0 + 1, y0 + 1, 0) * fx * fy;
            a1 += at(x0, y0, 1) * (1 - fx) * (1 - fy) + at(x0 + 1, y0, 1) * fx * (1 - fy) + at(x0, y0 + 1, 1) * (1 - fx) * fy + at(x0 + 1, y0 + 1, 1) * fx * fy;
            a2 += at(x0, y0, 2) * (1 - fx) * (1 - fy) + at(x0 + 1, y0, 2) * fx * (1 - fy) + at(x0, y0 + 1, 2) * (1 - fx) * fy + at(x0 + 1, y0 + 1, 2) * fx * fy;
          }
        }
      }
      const o = (y * CROP_W + x) * 3;
      out[o] = Math.round(a0 / nn);
      out[o + 1] = Math.round(a1 / nn);
      out[o + 2] = Math.round(a2 / nn);
    }
  }
  let card: Card | null = null;
  if (c) {
    const a = (v: number): number => CROP_W / 2 + k * (v - c.slope * yc - xc) + (CROP_H / 2) * c.slope;
    const r = (v: number): number => CROP_H / 2 + k * (v - yc);
    card = { aL: a(c.aL), aR: a(c.aR), top: r(c.top), bottom: r(c.bottom), topFull: r(c.topFull), bottomFull: r(c.bottomFull), slope: c.slope, topHidden: r(c.top) - r(c.topFull) > 1.5 };
  }
  if (cropConfig.tight && card) {
    for (let y = 0; y < CROP_H; y++) {
      const xl = card.aL - y * card.slope;
      const xr = card.aR - y * card.slope;
      const inY = y >= card.top && y <= card.bottom;
      for (let x = 0; x < CROP_W; x++) {
        if (inY && x >= xl && x <= xr) continue;
        const o = (y * CROP_W + x) * 3;
        out[o] = PANEL[0];
        out[o + 1] = PANEL[1];
        out[o + 2] = PANEL[2];
      }
    }
  }
  return { px: out, card, cx: cell.x + cell.w / 2, cy: cell.y + cell.h / 2 };
}
