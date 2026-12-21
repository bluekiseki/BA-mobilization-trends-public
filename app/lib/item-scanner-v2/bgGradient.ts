import { CROP_W } from './iconMatcher.ts';
import type { Card } from './rarityBand.ts';

/** Background colour of a cell as a function of the crop position. */
export type BgModel = (x: number, y: number) => [number, number, number];

const BINS = 16;
const V0 = 0.06;
const V1 = 0.93;
const PCT_LO = 0.5;
const PCT_HI = 0.8;

/**
 * Vertical background profile: the card background is not a plane (the colour holds through the upper part and fades to near white
 * towards the bottom), so it is measured instead of fitted. The two side strips (6 to 12 px inside the card edge, over 6% to 93% of the card
 * height) are cut into BINS rows. In each row the pixels ranked between the 50th and 80th percentile of brightness are averaged: dark
 * things in the strip (digits, the tier badge, ornaments) fall below that band and bright sparkles above it. Between row centres the colour is
 * interpolated linearly, outside the first and last row it is held. Returns also the RMS residual of the strip pixels to this profile and
 * to their mean colour (pixels more than 28 away from the profile count as foreground and are left out of both).
 */
export function fitBackground(px: Uint8Array, c: Card): { at: BgModel; rms: number; rmsFlat: number } | null {
  const h = c.bottomFull - c.topFull;
  if (h < 30) return null;
  const rows: Array<Array<[number, number, number, number]>> = Array.from({ length: BINS }, () => []);
  for (let y = Math.max(0, Math.ceil(c.topFull + V0 * h)); y <= Math.min(c.bottomFull, c.topFull + V1 * h, 103); y++) {
    const bin = Math.min(BINS - 1, Math.floor(((y - c.topFull) / h - V0) / ((V1 - V0) / BINS)));
    if (bin < 0) continue;
    const xl = c.aL - y * c.slope;
    const xr = c.aR - y * c.slope;
    for (let d = 6; d <= 12; d++)
      for (const x of [Math.round(xl + d), Math.round(xr - d)]) {
        if (x < 0 || x >= CROP_W) continue;
        const o = (y * CROP_W + x) * 3;
        const s: [number, number, number, number] = [px[o], px[o + 1], px[o + 2], px[o] + px[o + 1] + px[o + 2]];
        rows[bin].push(s);
      }
  }
  const prof: Array<[number, number, number] | null> = rows.map((r) => {
    if (r.length < 8) return null;
    const sorted = [...r].sort((a, b) => a[3] - b[3]);
    const part = sorted.slice(Math.floor(PCT_LO * sorted.length), Math.max(Math.floor(PCT_LO * sorted.length) + 1, Math.ceil(PCT_HI * sorted.length)));
    return [0, 1, 2].map((k) => part.reduce((a, s) => a + s[k], 0) / part.length) as [number, number, number];
  });
  const have = prof.map((p, i) => (p ? i : -1)).filter((i) => i >= 0);
  if (have.length < 3) return null;
  const centre = (i: number): number => V0 + ((i + 0.5) * (V1 - V0)) / BINS;
  const colourAtV = (v: number): [number, number, number] => {
    if (v <= centre(have[0])) return prof[have[0]] as [number, number, number];
    if (v >= centre(have[have.length - 1])) return prof[have[have.length - 1]] as [number, number, number];
    for (let k = 0; k + 1 < have.length; k++) {
      const a = centre(have[k]);
      const b = centre(have[k + 1]);
      if (v >= a && v <= b) {
        const t = (v - a) / (b - a);
        const pa = prof[have[k]] as [number, number, number];
        const pb = prof[have[k + 1]] as [number, number, number];
        return [pa[0] + (pb[0] - pa[0]) * t, pa[1] + (pb[1] - pa[1]) * t, pa[2] + (pb[2] - pa[2]) * t];
      }
    }
    return prof[have[0]] as [number, number, number];
  };
  const at: BgModel = (_x, y) => colourAtV((y - c.topFull) / h);
  // residuals of the strip pixels (foreground-like ones left out)
  let se = 0;
  let sf = 0;
  let cnt = 0;
  const mean = [0, 0, 0];
  const kept: Array<[number, number, number, number, number]> = [];
  for (let bin = 0; bin < BINS; bin++) {
    const p = prof[bin];
    if (!p) continue;
    for (const s of rows[bin]) if (Math.hypot(s[0] - p[0], s[1] - p[1], s[2] - p[2]) <= 28) kept.push([s[0], s[1], s[2], p[0], 0]);
  }
  for (const k of kept) {
    mean[0] += k[0];
    cnt++;
  }
  const flat = [0, 1, 2].map(
    (ch) =>
      rows.reduce((a, r) => a + r.reduce((b, s) => b + s[ch], 0), 0) /
      Math.max(
        1,
        rows.reduce((a, r) => a + r.length, 0),
      ),
  );
  for (let bin = 0; bin < BINS; bin++) {
    const p = prof[bin];
    if (!p) continue;
    for (const s of rows[bin]) {
      if (Math.hypot(s[0] - p[0], s[1] - p[1], s[2] - p[2]) > 28) continue;
      for (let ch = 0; ch < 3; ch++) {
        se += (s[ch] - p[ch]) ** 2;
        sf += (s[ch] - flat[ch]) ** 2;
      }
    }
  }
  return { at, rms: Math.sqrt(se / Math.max(1, cnt * 3)), rmsFlat: Math.sqrt(sf / Math.max(1, cnt * 3)) };
}
