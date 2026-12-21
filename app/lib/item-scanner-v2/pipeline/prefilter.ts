// Candidate prefilter: score every candidate of the predicted rarity with sq(hist + t16) and keep the ones at or below a threshold.
// Reference features are computed once per Models; only the observed side is computed per cell. Pure JS.
import { fitBackground } from '../bgGradient.ts';
import { CROP_H, CROP_W, REF_H, REF_W, type Ref } from '../iconMatcher.ts';
import { bandFeature, type Card } from '../rarityBand.ts';
import type { Models } from './types.ts';

const FG_T = 45;
const BOTTOM = 0.25;
const BINS = 64;
const N = 16;
export const RARITY_BG: Array<[number, number, number]> = [
  [0xb4, 0xcb, 0xda],
  [0x7b, 0xb1, 0xf8],
  [0xe5, 0x96, 0x93],
  [0xa2, 0x4c, 0xf3],
];
const bin = (r: number, g: number, b: number): number => {
  const q = (v: number): number => Math.min(3, Math.floor(v / 64));
  return (q(r) * 4 + q(g)) * 4 + q(b);
};
const dist3 = (a: ArrayLike<number>, b: ArrayLike<number>): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const mm = (a: number[]): number[] => {
  const lo = Math.min(...a);
  const hi = Math.max(...a);
  return a.map((v) => (v - lo) / Math.max(1e-9, hi - lo));
};

export interface PrefilterStats {
  lists: number;
  kept: number;
  total: number;
  ms: number;
}

/** Foreground features of one cell image: 64-bin colour histogram plus the 16x16 grid mean colour (empty grid cells take the background colour). */
export interface CellFeat {
  n: number;
  hist: Float32Array;
  mean: Float32Array;
}
type Frame = { x0: number; y0: number; w: number; h: number };

function extract(px: Uint8Array, card: Card, rarity: number, fr: Frame, bgAt: (x: number, y: number) => [number, number, number]): CellFeat | null {
  const rar = RARITY_BG[rarity] ?? RARITY_BG[0];
  const y0 = Math.max(0, Math.ceil(card.top + 6));
  const y1 = Math.min(CROP_H - 1, Math.floor(card.top + (1 - BOTTOM) * (card.bottom - card.top)));
  const hist = new Float32Array(BINS);
  const tot = new Float32Array(N * N);
  const tsum = new Float32Array(N * N * 3);
  let n = 0;
  for (let y = y0; y <= y1; y += 2) {
    const xa = Math.max(0, Math.ceil(card.aL - y * card.slope + 6));
    const xb = Math.min(CROP_W - 1, Math.floor(card.aR - y * card.slope - 6));
    for (let x = xa; x <= xb; x += 2) {
      const o = (y * CROP_W + x) * 3;
      const rgb = [px[o], px[o + 1], px[o + 2]];
      if (dist3(rgb, bgAt(x, y)) <= FG_T || dist3(rgb, rar) <= FG_T) continue;
      hist[bin(rgb[0], rgb[1], rgb[2])]++;
      n++;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const cx = Math.floor(((x + dx - fr.x0) / fr.w) * N);
          const cy = Math.floor(((y + dy - fr.y0) / fr.h) * N);
          if (cx < 0 || cy < 0 || cx >= N || cy >= N) continue;
          const cl = cy * N + cx;
          tot[cl]++;
          tsum[cl * 3] += rgb[0];
          tsum[cl * 3 + 1] += rgb[1];
          tsum[cl * 3 + 2] += rgb[2];
        }
    }
  }
  if (n < 20) return null;
  for (let i = 0; i < BINS; i++) hist[i] /= n;
  const mean = new Float32Array(N * N * 3);
  for (let cl = 0; cl < N * N; cl++) {
    const bb = bgAt(fr.x0 + (((cl % N) + 0.5) / N) * fr.w, fr.y0 + ((Math.floor(cl / N) + 0.5) / N) * fr.h);
    for (let ch = 0; ch < 3; ch++) mean[cl * 3 + ch] = tot[cl] > 0 ? tsum[cl * 3 + ch] / tot[cl] : bb[ch];
  }
  return { n, hist, mean };
}

export interface PrefilterStats {
  lists: number;
  kept: number;
  total: number;
  ms: number;
}

export function createPrefilter(
  models: Models,
  gradientBackground: boolean,
): {
  reset: () => void;
  lastScores: () => number[] | null;
  features: () => Map<string, CellFeat | null>;
  scores: (px: Uint8Array, card: Card, list: Ref[], rarity: number) => number[] | null;
  filter: (px: Uint8Array, card: Card | null, list: Ref[], rarity: number, maxScore: number, minKeep: number) => Ref[];
  stats: PrefilterStats;
} {
  const { placements, typicalCard: T } = models;
  const frameOf = (cls: number): Frame => {
    const p = cls === 4 ? placements.equipment : placements.item;
    return { x0: CROP_W / 2 + p.dx - p.s / 2, y0: CROP_H / 2 + p.dy - (p.s * REF_H) / REF_W / 2, w: p.s, h: (p.s * REF_H) / REF_W };
  };
  const bgFor = (px: Uint8Array, card: Card): ((x: number, y: number) => [number, number, number]) => {
    const m = bandFeature(px, card, { a: 6, t: 4, split: false });
    const flat: [number, number, number] = [m[0], m[1], m[2]];
    const fit = gradientBackground ? fitBackground(px, card) : null;
    return (x, y) => (fit ? fit.at(x, y) : flat);
  };
  const cache = new Map<string, CellFeat | null>();
  if (models.refFeatures) {
    for (const [k, v] of models.refFeatures) cache.set(k, v);
  } else if (models.synth) {
    // The reference is a synthetic cell, so it goes through the very same extraction as the observed cell (same background model, same mask).
    const tc: Card = { ...T, topFull: T.top, bottomFull: T.bottom, topHidden: false };
    for (const r of models.refs) {
      const img = models.synth.get(r.key);
      cache.set(r.key, img ? extract(img, tc, models.rarityOfKey[r.key], frameOf(r.cls), bgFor(img, tc)) : null);
    }
  } else {
    const inside = (x: number, y: number): boolean =>
      y >= Math.ceil(T.top + 6) && y <= Math.floor(T.top + (1 - BOTTOM) * (T.bottom - T.top)) && x >= Math.ceil(T.aL - y * T.slope + 6) && x <= Math.floor(T.aR - y * T.slope - 6);
    for (const r of models.refs) {
      const p = r.cls === 4 ? placements.equipment : placements.item;
      const fr = frameOf(r.cls);
      const k = p.s / REF_W;
      const rar = RARITY_BG[models.rarityOfKey[r.key]] ?? RARITY_BG[0];
      const hist = new Float32Array(BINS);
      const tot = new Float32Array(N * N);
      const tsum = new Float32Array(N * N * 3);
      let n = 0;
      for (let i = 0; i < r.u.length; i++) {
        const x = Math.round(CROP_W / 2 + p.dx + r.u[i] * k);
        const y = Math.round(CROP_H / 2 + p.dy + r.v[i] * k);
        if (!inside(x, y)) continue;
        const R = r.rgb[i * 3],
          G = r.rgb[i * 3 + 1],
          B = r.rgb[i * 3 + 2];
        if (dist3([R, G, B], rar) <= FG_T) continue;
        hist[bin(R, G, B)]++;
        n++;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const cx = Math.floor(((x + dx - fr.x0) / fr.w) * N);
            const cy = Math.floor(((y + dy - fr.y0) / fr.h) * N);
            if (cx < 0 || cy < 0 || cx >= N || cy >= N) continue;
            const c = cy * N + cx;
            tot[c]++;
            tsum[c * 3] += R;
            tsum[c * 3 + 1] += G;
            tsum[c * 3 + 2] += B;
          }
      }
      for (let i = 0; i < BINS; i++) hist[i] /= Math.max(1, n);
      // Grid cells the icon does not reach are filled with the observed cell's background at match time (mean < 0 marks "empty").
      const mean = new Float32Array(N * N * 3).fill(-1);
      for (let c = 0; c < N * N; c++) if (tot[c] > 0) for (let ch = 0; ch < 3; ch++) mean[c * 3 + ch] = tsum[c * 3 + ch] / tot[c];
      cache.set(r.key, { n, hist, mean });
    }
  }
  const stats: PrefilterStats = { lists: 0, kept: 0, total: 0, ms: 0 };
  let last: number[] | null = null;
  /** sq(hist + t16) of every candidate (min-max normalised inside the list; lower is better), or null when the cell has too little foreground. */
  const scores = (px: Uint8Array, card: Card, list: Ref[], rarity: number): number[] | null => {
    const bgAt = bgFor(px, card);
    const fr = frameOf(list[0].cls);
    const obs = extract(px, card, rarity, fr, bgAt);
    if (!obs) return null;
    const fill = new Float32Array(N * N * 3);
    for (let cl = 0; cl < N * N; cl++) {
      const bb = bgAt(fr.x0 + (((cl % N) + 0.5) / N) * fr.w, fr.y0 + ((Math.floor(cl / N) + 0.5) / N) * fr.h);
      for (let ch = 0; ch < 3; ch++) fill[cl * 3 + ch] = bb[ch];
    }
    const dh: number[] = [];
    const dt: number[] = [];
    for (const r of list) {
      const f = cache.get(r.key);
      if (!f) {
        // No reference feature (the synthetic cell had no foreground): never drop it.
        dh.push(0);
        dt.push(0);
        continue;
      }
      let s = 0;
      for (let i = 0; i < BINS; i++) s += Math.min(f.hist[i], obs.hist[i]);
      dh.push(f.n < 5 ? 1 : Math.min(1, 1 - s));
      let a = 0;
      for (let i = 0; i < N * N * 3; i++) a += Math.abs((f.mean[i] < 0 ? fill[i] : f.mean[i]) - obs.mean[i]);
      dt.push(a / (N * N * 3 * 255));
    }
    const nh = mm(dh);
    const nt = mm(dt);
    return nh.map((v, j) => Math.sqrt(v) + Math.sqrt(nt[j]));
  };
  const filter = (px: Uint8Array, card: Card | null, list: Ref[], rarity: number, maxScore: number, minKeep: number): Ref[] => {
    if (!card || list.length <= minKeep) return list;
    const t0 = performance.now();
    const score = scores(px, card, list, rarity);
    last = score;
    if (!score) return list;
    const order = score.map((_, j) => j).sort((a, b) => score[a] - score[b]);
    const keep = new Set(order.filter((j, rank) => rank < minKeep || score[j] <= maxScore));
    stats.lists++;
    stats.kept += keep.size;
    stats.total += list.length;
    stats.ms += performance.now() - t0;
    return list.filter((_, j) => keep.has(j));
  };
  return {
    reset: () => {
      last = null;
    },
    lastScores: () => last,
    features: () => cache,
    scores,
    filter,
    stats,
  };
}
