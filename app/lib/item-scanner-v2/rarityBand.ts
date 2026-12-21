import { CROP_H, CROP_W } from './iconMatcher.ts';

export interface Card {
  aL: number;
  aR: number;
  top: number;
  bottom: number;
  topFull: number;
  bottomFull: number;
  slope: number;
  topHidden: boolean;
}
export interface BandParams {
  a: number;
  t: number;
  split: boolean;
}

/** 0 = outside the band, 1 = left strip, 2 = top strip, 3 = right strip. The band starts `a` px inside the card border and is
 * `t` px thick; the lowest 25% of the whole card is left out, and the top strip is dropped when the card top is hidden. */
export function bandMask(c: Card, p: BandParams): Uint8Array {
  const mask = new Uint8Array(CROP_W * CROP_H);
  const yMax = Math.min(CROP_H - 1, c.bottom, c.topFull + 0.75 * (c.bottomFull - c.topFull));
  for (let y = Math.max(0, Math.ceil(c.top)); y < yMax; y++) {
    const xl = c.aL - y * c.slope;
    const xr = c.aR - y * c.slope;
    const dt = y - c.topFull;
    for (let x = Math.ceil(xl); x <= xr; x++) {
      if (x < 0 || x >= CROP_W) continue;
      const dl = x - xl;
      const dr = xr - x;
      const m = Math.min(dl, dr, dt);
      if (m < p.a || m >= p.a + p.t) continue;
      // A card whose top is covered by the list header has no usable top strip: only the two side strips are read.
      if (m === dt && c.topHidden) continue;
      mask[y * CROP_W + x] = m === dt ? 2 : m === dl ? 1 : 3;
    }
  }
  return mask;
}

/** Mean RGB of the band: one value (3 dims), or left/top/right strips separately (9 dims). A missing strip takes the overall mean. */
export function bandFeature(px: Uint8Array, c: Card, p: BandParams): number[] {
  const mask = bandMask(c, p);
  const sum = [0, 1, 2, 3].map(() => [0, 0, 0, 0]);
  for (let i = 0; i < mask.length; i++) {
    const m = mask[i];
    if (m === 0) continue;
    sum[m][0] += px[i * 3];
    sum[m][1] += px[i * 3 + 1];
    sum[m][2] += px[i * 3 + 2];
    sum[m][3]++;
  }
  const n = sum[1][3] + sum[2][3] + sum[3][3];
  const all = [0, 1, 2].map((k) => (n > 0 ? (sum[1][k] + sum[2][k] + sum[3][k]) / n : 200));
  if (!p.split) return all;
  return [1, 2, 3].flatMap((m) => (sum[m][3] > 0 ? [sum[m][0] / sum[m][3], sum[m][1] / sum[m][3], sum[m][2] / sum[m][3]] : all));
}
