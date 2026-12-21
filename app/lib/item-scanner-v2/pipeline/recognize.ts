// Recognition pipeline for the cells of ONE frame: rarity from the card band, candidate prefilter, position calibration over a few
// searched cells, then a shift-fixed match of every cell. Pure JS, no Node APIs: the same module runs in Node tests and in the browser.
// The matcher kernel (iconMatcher.ts) still keeps its per-cell inputs in module-level state (cellCard, cellFg, cellPenalty); this file
// is the only place that sets them, so callers never touch them. A recognizer must therefore not be used re-entrantly.
import { eccAlign, lumaGrad, refPoints, type Pts } from '../matchMethods.ts';
import { cellBg, cellCard, cellFg, cellPenalty, config, CROP_H, CROP_W, lastParts, score, topMatches, topMatchesSpiral, type Match, type Ref } from '../iconMatcher.ts';
import { bandFeature } from '../rarityBand.ts';
import { createPrefilter, RARITY_BG, type PrefilterStats } from './prefilter.ts';
import { defaultOptions, FITTED_T, type CellInput, type CellResult, type Models, type PipelineOptions } from './types.ts';

const BAND = { a: 6, t: 4, split: false };
const SPIRAL_STAGES = [
  { rx: 2, ry: 2, step: 1 },
  { rx: 4, ry: 4, step: 1 },
  { rx: 4, ry: 8, step: 1 },
  { rx: 8, ry: 16, step: 2 },
  { rx: 16, ry: 16, step: 4 },
];

interface Pt {
  x: number;
  y: number;
  dx: number;
  dy: number;
}
/** Robust line v = a + b t: three rounds of least squares, dropping points farther than 1.2 px from the line. */
function robustLine(pts: Array<{ t: number; v: number }>): { a: number; b: number } | null {
  let use = pts;
  let line = { a: 0, b: 0 };
  for (let round = 0; round < 3; round++) {
    if (use.length < 4) return null;
    const mt = use.reduce((p, q) => p + q.t, 0) / use.length;
    const mv = use.reduce((p, q) => p + q.v, 0) / use.length;
    let num = 0;
    let den = 0;
    for (const q of use) {
      num += (q.t - mt) * (q.v - mv);
      den += (q.t - mt) ** 2;
    }
    const b = den > 1e-9 ? num / den : 0;
    line = { a: mv - b * mt, b };
    use = pts.filter((q) => Math.abs(q.v - (line.a + line.b * q.t)) < 1.2);
  }
  return line;
}

export interface Recognizer {
  recognize: (cells: CellInput[]) => CellResult[];
  /** Forget the shift line of the previous frame (call when the sequence changes). */
  reset: () => void;
  prefilterStats: PrefilterStats;
  /** Milliseconds spent in the calibration searches and in the shift-fixed matches since creation. */
  timing: { calibrationMs: number; matchMs: number; images: number; cells: number; reused: number };
}

export function createRecognizer(models: Models, options: Partial<PipelineOptions> = {}): Recognizer {
  const o: PipelineOptions = { ...defaultOptions, ...options, prefilter: { ...defaultOptions.prefilter, ...options.prefilter } };
  config.rule = true;
  cellCard.inset = 2;
  const pf = createPrefilter(models, o.gradientBackground);
  const byRarity: Ref[][] = [0, 1, 2, 3].map((r) => models.refs.filter((x) => models.rarityOfKey[x.key] === r));
  const timing = { calibrationMs: 0, matchMs: 0, images: 0, cells: 0, reused: 0 };
  let prev: { lx: { a: number; b: number }; ly: { a: number; b: number } } | null = null;

  const rarityOfCell = (px: Uint8Array, card: NonNullable<CellInput['card']>): number => {
    const f = bandFeature(px, card, BAND);
    let best = 0;
    let bestD = Infinity;
    models.rarityCentroids.forEach((c, r) => {
      const diff = c.map((v, k) => f[k] - v);
      const si = models.raritySigmaInv;
      const d = si ? diff.reduce((a, dv, i) => a + dv * diff.reduce((t, dw, j) => t + si[i][j] * dw, 0), 0) : diff.reduce((a, dv) => a + dv * dv, 0);
      if (d < bestD) {
        bestD = d;
        best = r;
      }
    });
    return best;
  };

  /** Foreground of the cell: pixels in the card, above the quantity strip, unlike both the band colour and the rarity colour. */
  const setCell = (cell: CellInput, rarity: number): void => {
    cellCard.card = cell.card;
    cellPenalty.map = null;
    cellBg.rgb = null;
    cellFg.w = 0;
    cellFg.pts = null;
    cellFg.bgImg = null;
    if (!(o.foregroundWeight > 0) || !cell.card) return;
    const cc = cell.card;
    const px = cell.px;
    const m = bandFeature(px, cc, BAND);
    const bg: [number, number, number] = [m[0], m[1], m[2]];
    const bg2 = RARITY_BG[rarity];
    const pts: number[] = [];
    const rgb: number[] = [];
    const y0 = Math.max(0, Math.ceil(cc.top + 6));
    const y1 = Math.min(CROP_H - 1, Math.floor(cc.top + (1 - o.foregroundBottom) * (cc.bottom - cc.top)));
    for (let y = y0; y <= y1; y += 2) {
      const xa = Math.max(0, Math.ceil(cc.aL - y * cc.slope + 6));
      const xb = Math.min(CROP_W - 1, Math.floor(cc.aR - y * cc.slope - 6));
      for (let x = xa; x <= xb; x += 2) {
        const i = (y * CROP_W + x) * 3;
        if (!o.bgImages && Math.hypot(px[i] - bg[0], px[i + 1] - bg[1], px[i + 2] - bg[2]) <= o.foregroundDistance) continue;
        if (!o.bgImages && Math.hypot(px[i] - bg2[0], px[i + 1] - bg2[1], px[i + 2] - bg2[2]) <= o.foregroundDistance) continue;
        pts.push(x, y);
        rgb.push(px[i], px[i + 1], px[i + 2]);
      }
    }
    if (pts.length < 20) return;
    cellFg.pts = Int16Array.from(pts);
    cellFg.rgb = Uint8Array.from(rgb);
    cellFg.bg = bg;
    cellFg.bgImg = o.bgImages?.[rarity] ?? null;
    cellFg.w = o.foregroundWeight;
  };

  const candidates = (cell: CellInput): { list: Ref[]; pool: number; rarity: number; scores?: Record<string, number> } => {
    if (!cell.card) return { list: models.refs, pool: models.refs.length, rarity: -1 };
    const rarity = rarityOfCell(cell.px, cell.card);
    setCell(cell, rarity);
    const pool = byRarity[rarity];
    const p = o.prefilter;
    pf.reset();
    const list = p.enabled
      ? pf.filter(cell.px, cell.card, pool, rarity, (p.maxScore ?? (models.synth || models.refFeatures ? FITTED_T.synthetic : FITTED_T.analytic)) * p.multiplier, p.minKeep)
      : pool;
    const sc = o.trace ? pf.lastScores() : null;
    return { list, pool: pool.length, rarity, scores: sc ? Object.fromEntries(pool.map((r, i) => [r.key, sc[i]])) : undefined };
  };

  const eccRefs = new Map<string, { pts: Pts; luma: Float32Array }>();
  const eccRef = (ref: Ref): { pts: Pts; luma: Float32Array } => {
    let e = eccRefs.get(ref.key);
    if (!e) {
      const luma = new Float32Array(ref.u.length);
      for (let i = 0; i < luma.length; i++) luma[i] = 0.299 * ref.rgb[i * 3] + 0.587 * ref.rgb[i * 3 + 1] + 0.114 * ref.rgb[i * 3 + 2];
      e = { pts: refPoints(ref, ref.cls === 4 ? models.placements.equipment : models.placements.item, 1), luma };
      eccRefs.set(ref.key, e);
    }
    return e;
  };
  /** Re-aligns the best matches (offset and icon scale, Gauss-Newton on the luma correlation) and re-scores them with the real score; a match never gets worse. */
  const refine = (
    c: CellInput,
    list: Ref[],
    matches: Match[],
    shift: { dx: number; dy: number },
    topK: number,
    skip?: (key: string) => boolean,
    maxShift?: number,
    maxScale?: number,
    similar?: { group: (key: string) => string | null; similarK: number },
  ): Match[] => {
    if (!c.card) return matches;
    const soft = lumaGrad(c.px, 2);
    const sharpG = lumaGrad(c.px, 0);
    const poses = new Map<string, { dx: number; dy: number; m: number }>();
    const out = matches.map((m, i) => {
      const ref = i < topK && !skip?.(m.key) ? list.find((r) => r.key === m.key) : undefined;
      if (!ref) return m;
      const base = ref.cls === 4 ? models.placements.equipment : models.placements.item;
      const e = eccRef(ref);
      const limit = maxShift !== undefined ? { dx: shift.dx, dy: shift.dy, maxShift, maxScale: maxScale ?? 0.12 } : undefined;
      let p = eccAlign(e.pts, e.luma, soft, c.card, base, { dx: shift.dx, dy: shift.dy, m: 1 }, 10, limit);
      p = eccAlign(e.pts, e.luma, sharpG, c.card, base, p, 8, limit);
      const sc = score(ref, { s: base.s * p.m, dx: base.dx + p.dx, dy: base.dy + p.dy }, c.px, o.colorWeight);
      poses.set(m.key, p);
      return sc > m.score ? { key: m.key, score: sc, dx: p.dx, dy: p.dy } : m;
    });
    if (similar) {
      // Look-alikes: a group seen among the first 3 matches also gets its matches ranked 4..similarK scored at the pose of its best aligned match (no new alignment).
      const poseOfGroup = new Map<string, { dx: number; dy: number; m: number }>();
      for (let i = 0; i < Math.min(3, matches.length); i++) {
        const g = similar.group(matches[i].key);
        const p = poses.get(matches[i].key);
        if (g && p && !poseOfGroup.has(g)) poseOfGroup.set(g, p);
      }
      for (let i = 3; i < Math.min(similar.similarK, matches.length); i++) {
        const m = matches[i];
        const g = similar.group(m.key);
        const p = g ? poseOfGroup.get(g) : undefined;
        const ref = p ? list.find((r) => r.key === m.key) : undefined;
        if (!p || !ref) continue;
        const base = ref.cls === 4 ? models.placements.equipment : models.placements.item;
        const sc = score(ref, { s: base.s * p.m, dx: base.dx + p.dx, dy: base.dy + p.dy }, c.px, o.colorWeight);
        if (sc > m.score) out[i] = { key: m.key, score: sc, dx: p.dx, dy: p.dy };
      }
    }
    return out.sort((a, b) => b.score - a.score);
  };

  const search = (cands: Ref[], px: Uint8Array, origin?: { dx: number; dy: number }): Match[] =>
    topMatchesSpiral(cands, models.placements, px, {
      colorWeight: o.colorWeight,
      keep: o.keep,
      k: Math.max(5, o.refine?.similar?.similarK ?? 0),
      stages: SPIRAL_STAGES,
      threshold: o.spiralThreshold,
      origin,
    });

  const recognize = (cells: CellInput[]): CellResult[] => {
    const out = new Map<CellInput, CellResult>();
    // Spread the calibration cells over the image instead of taking the first few.
    const ordered = [...cells].sort((a, b) => a.cy - b.cy || a.cx - b.cx);
    const step = Math.max(1, Math.floor(ordered.length / o.calibrationCells));
    const cal = ordered.filter((_, i) => i % step === 0).slice(0, o.calibrationCells);
    const searched = new Map<CellInput, CellResult>();
    let pts: Pt[] = [];
    let t = performance.now();
    let lx: { a: number; b: number } | null = null;
    let ly: { a: number; b: number } | null = null;
    // Frames of one sequence share the shift line: verify the previous frame's line on a few cells and skip the full calibration if it holds.
    if (prev && o.verifyCells > 0) {
      const probe = cal.filter((_, i) => i % Math.max(1, Math.floor(cal.length / o.verifyCells)) === 0).slice(0, o.verifyCells);
      let ok = probe.length >= o.verifyCells;
      for (const c of probe) {
        if (!ok) break;
        const at = { dx: prev.lx.a + prev.lx.b * c.cx, dy: prev.ly.a + prev.ly.b * c.cy };
        const { list, pool, rarity, scores } = candidates(c);
        const m = search(list, c.px, { dx: Math.round(at.dx), dy: Math.round(at.dy) });
        searched.set(c, { matches: m, fallback: false, pool, kept: list.length, candidates: list.map((r) => r.key), rarity, scores });
        ok = !!m[0] && m[0].score > 0.5 && m[0].score - (m[1]?.score ?? -1) > 0.03 && Math.abs((m[0].dx ?? 0) - at.dx) <= o.verifyTolerance && Math.abs((m[0].dy ?? 0) - at.dy) <= o.verifyTolerance;
      }
      if (ok) {
        lx = prev.lx;
        ly = prev.ly;
        timing.reused++;
      } else searched.clear();
    }
    if (o.calibrationCells === 0) {
      // No calibration: every cell is matched at the nominal placement.
      lx = { a: 0, b: 0 };
      ly = { a: 0, b: 0 };
    }
    if (!lx || !ly) {
      pts = [];
      for (const c of cal) {
        const { list, pool, rarity, scores } = candidates(c);
        const last = pts[pts.length - 1];
        const m = search(list, c.px, o.seedCalibration && last ? { dx: Math.round(last.dx), dy: Math.round(last.dy) } : undefined);
        searched.set(c, { matches: m, fallback: false, pool, kept: list.length, candidates: list.map((r) => r.key), rarity, scores });
        if (m[0] && m[0].score > 0.5 && m[0].score - (m[1]?.score ?? -1) > 0.03) pts.push({ x: c.cx, y: c.cy, dx: m[0].dx ?? 0, dy: m[0].dy ?? 0 });
      }
      lx = robustLine(pts.map((p) => ({ t: p.x, v: p.dx })));
      ly = robustLine(pts.map((p) => ({ t: p.y, v: p.dy })));
      prev = lx && ly ? { lx, ly } : null;
    }
    timing.calibrationMs += performance.now() - t;
    t = performance.now();
    for (const c of cells) {
      // Calibration cells were searched without knowing the offset; once the line is fitted they are matched like the rest.
      const prior = lx && ly ? undefined : searched.get(c);
      if (prior) {
        out.set(c, prior);
        continue;
      }
      const { list, pool, rarity, scores } = candidates(c);
      if (lx && ly) {
        const shift = { dx: lx.a + lx.b * c.cx, dy: ly.a + ly.b * c.cy };
        let matches = topMatches(list, models.placements, c.px, o.colorWeight, Math.max(5, o.refine?.similar?.similarK ?? 0), shift);
        if (o.refine) matches = refine(c, list, matches, shift, o.refine.topK, o.refine.skip, o.refine.maxShift, o.refine.maxScale, o.refine.similar);
        let parts: CellResult['parts'];
        if (o.explainKeys) {
          parts = {};
          for (const ref of list.filter((r) => o.explainKeys?.includes(r.key))) {
            const base = ref.cls === 4 ? models.placements.equipment : models.placements.item;
            score(ref, { s: base.s, dx: base.dx + shift.dx, dy: base.dy + shift.dy }, c.px, o.colorWeight);
            parts[ref.key] = {
              ncc: lastParts.ncc,
              dist: lastParts.dist,
              penalty: lastParts.penalty,
              iconPixels: lastParts.iconPixels,
              fgPixels: lastParts.fgPixels,
              total: lastParts.total,
              dx: shift.dx,
              dy: shift.dy,
            };
          }
        }
        out.set(c, { matches, fallback: false, pool, kept: list.length, candidates: list.map((r) => r.key), rarity, scores, parts, shift });
        o.probe?.(c, list, shift, (ref, scale, ddx, ddy) => {
          const base = ref.cls === 4 ? models.placements.equipment : models.placements.item;
          return score(ref, { s: base.s * scale, dx: base.dx + shift.dx + ddx, dy: base.dy + shift.dy + ddy }, c.px, o.colorWeight);
        });
      } else out.set(c, { shift: { dx: 0, dy: 0 }, matches: search(list, c.px), fallback: true, pool, kept: list.length, candidates: list.map((r) => r.key), rarity, scores });
    }
    timing.matchMs += performance.now() - t;
    timing.images++;
    timing.cells += cells.length;
    return cells.map((c) => out.get(c) as CellResult);
  };
  return {
    recognize,
    reset: () => {
      prev = null;
    },
    prefilterStats: pf.stats,
    timing,
  };
}
