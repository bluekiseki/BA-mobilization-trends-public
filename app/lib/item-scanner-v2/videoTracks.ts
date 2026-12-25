import { detectGrid, type GridResult, type RgbaImage } from './gridDetector.ts';
import { PhaseCorrelator, PROXY_HEIGHT, PROXY_WIDTH } from './phaseCorr.ts';

export type Cell = GridResult['cells'][number];

export interface VideoObservation {
  id: number;
  row: number;
  col: number;
  cell: Cell;
}

export interface VideoTracksResult {
  observations: VideoObservation[];
  /** Estimated image-space vertical movement since the previous frame, in source pixels. */
  dy: number;
  /** Motion confidence, reduced when phase correlation needed grid-phase recovery. */
  confidence: number;
  /** True when neither cell matching nor motion could place this frame, so rows may be off by whole pitches. */
  recovered: boolean;
  /** Identity range of this frame's ids; grows on each tracking loss when `splitOnLoss` is set, otherwise always 0. */
  segment: number;
}

export interface VideoTracksOptions {
  /**
   * Give every cell new ids after a tracking loss (rows guessed from grid phase only). Without it, a jump reuses the ids of
   * whatever rows the guess lands on, so different items share one id. Live capture uses it; file decoding keeps one range.
   */
  splitOnLoss?: boolean;
}

interface GrayFrame {
  pixels: Uint8Array;
  roi: { x: number; y: number; w: number; h: number };
}

interface TrackedCell {
  col: number;
  row: number;
  centerY: number;
  signature: Float32Array;
}

interface Candidate {
  cell: Cell;
  col: number;
  centerX: number;
  centerY: number;
  signature: Float32Array;
}

/**
 * Tracks inventory row/column identities over frames. Positive dy means image content moved down.
 * IDs belong to grid positions, so repeated item art in different cells remains distinct.
 */
export class VideoTracks {
  private readonly gridDetector: (image: RgbaImage) => GridResult | null;

  private readonly splitOnLoss: boolean;
  private segment = 0;
  private lost = false;

  constructor(gridDetector: (image: RgbaImage) => GridResult | null = detectGrid, options: VideoTracksOptions = {}) {
    this.gridDetector = gridDetector;
    this.splitOnLoss = options.splitOnLoss ?? false;
  }

  private readonly correlator = new PhaseCorrelator(PROXY_WIDTH, PROXY_HEIGHT);
  private previous: { gray: GrayFrame; grid: GridResult } | null = null;
  private previousCells: TrackedCell[] = [];
  private referenceOriginY = 0;
  private referencePitchY = 0;
  private referencePitchX = 0;
  private referenceRoi: GridResult['roi'] | null = null;
  private columns: number[] = [];
  private displacement = 0;
  private nextId = 1;
  private readonly ids = new Map<string, number>();

  push(image: RgbaImage, _frameIndex: number, onTiming?: (stage: 'grid-detection' | 'row-tracking', elapsedMs: number) => void): VideoTracksResult {
    const detectStarted = onTiming ? performance.now() : 0;
    let grid: GridResult | null;
    try {
      grid = this.gridDetector(image);
    } finally {
      if (onTiming) onTiming('grid-detection', performance.now() - detectStarted);
    }
    if (!grid) {
      return { observations: [], dy: 0, confidence: 0, recovered: false, segment: this.segment };
    }
    const trackStarted = onTiming ? performance.now() : 0;
    try {
      return this.trackGrid(image, grid);
    } finally {
      if (onTiming) onTiming('row-tracking', performance.now() - trackStarted);
    }
  }

  private trackGrid(image: RgbaImage, grid: GridResult): VideoTracksResult {
    if (!this.previous) {
      this.referenceOriginY = grid.originY;
      this.referencePitchY = grid.pitchY;
      this.referencePitchX = grid.pitchX;
      this.columns = this.findColumns(grid);
      this.displacement = 0;
    }
    this.referenceRoi ??= { ...grid.roi };
    const gray = this.proxy(image, this.referenceRoi);
    const candidates = this.candidates(image, grid);
    let dy = 0;
    let confidence = 1;
    let recovered = false;
    let matchedRows = new Map<Candidate, number>();
    if (this.previous) {
      const { gray: oldGray, grid: oldGrid } = this.previous;
      const motion = this.correlator.estimate(oldGray.pixels, gray.pixels);
      const proposed = (motion.dy * oldGray.roi.h) / PROXY_HEIGHT;
      const phase = this.phaseDelta(grid.originY - oldGrid.originY, (this.referencePitchY + grid.pitchY) / 2);
      const phaseError = this.circularDistance(proposed - phase, (this.referencePitchY + grid.pitchY) / 2);
      const plausible = Number.isFinite(proposed) && Math.abs(motion.dx) <= 5 && Math.abs(motion.dy) < PROXY_HEIGHT * 0.48;
      const visual = this.matchCells(candidates, this.previousCells);
      matchedRows = visual.rows;
      if (visual.offset !== null) {
        const oldDisplacement = this.displacement;
        this.displacement = visual.offset;
        dy = this.displacement - oldDisplacement;
        confidence = 0.9;
      } else {
        if (plausible && motion.confidence >= 0.12 && phaseError < this.referencePitchY * 0.28) {
          dy = proposed;
          confidence = motion.confidence;
        } else {
          // Grid phase recovers small moves and motion-correlator failures. It cannot reveal a whole-pitch skip.
          dy = phase;
          recovered = true;
          confidence = Math.max(0.1, Math.min(0.45, motion.confidence * 0.5));
        }
        this.displacement += dy;
      }
    }

    if (this.splitOnLoss) {
      // One new range per loss; it continues until cells match across frames again.
      if (recovered && !this.lost) this.segment++;
      this.lost = recovered;
    }
    const observations: VideoObservation[] = [];
    const currentCells: TrackedCell[] = [];
    for (const candidate of candidates) {
      const { cell, col, centerY, signature } = candidate;
      const row = matchedRows.get(candidate) ?? Math.round((centerY - this.displacement - this.referenceOriginY - this.referencePitchY / 2) / this.referencePitchY);
      currentCells.push({ col, row, centerY, signature });
      const key = `${this.segment}:${row}:${col}`;
      let id = this.ids.get(key);
      if (id === undefined) {
        id = this.nextId++;
        this.ids.set(key, id);
      }
      observations.push({ id, row, col, cell });
    }
    this.previousCells = currentCells;
    this.previous = { gray, grid };
    return { observations, dy, confidence, recovered, segment: this.segment };
  }

  private candidates(image: RgbaImage, grid: GridResult): Candidate[] {
    const result: Candidate[] = [];
    for (const cell of grid.cells) {
      if (cell.partial || cell.empty || cell.w <= 0 || cell.h <= 0) continue;
      if (cell.x < 0 || cell.y < 0 || cell.x + cell.w > image.width || cell.y + cell.h > image.height) continue;
      const centerX = cell.x + cell.w / 2;
      const col = this.nearestColumn(centerX);
      if (col < 0) continue;
      result.push({ cell, col, centerX, centerY: cell.y + cell.h / 2, signature: this.signature(image, cell) });
    }
    return result;
  }

  private matchCells(current: Candidate[], previous: TrackedCell[]): { rows: Map<Candidate, number>; offset: number | null } {
    const rows = new Map<Candidate, number>();
    const bestCurrent = new Map<Candidate, { old: TrackedCell; score: number }>();
    const bestPrevious = new Map<TrackedCell, { candidate: Candidate; score: number }>();
    for (const candidate of current) {
      const scores = previous
        .filter((old) => old.col === candidate.col)
        .map((old) => ({ old, score: this.dot(candidate.signature, old.signature) }))
        .sort((a, b) => b.score - a.score);
      if (scores[0]?.score >= 0.94 && (scores.length < 2 || scores[0].score - scores[1].score >= 0.025)) bestCurrent.set(candidate, scores[0]);
    }
    for (const old of previous) {
      const scores = current
        .filter((candidate) => candidate.col === old.col)
        .map((candidate) => ({ candidate, score: this.dot(candidate.signature, old.signature) }))
        .sort((a, b) => b.score - a.score);
      if (scores[0]?.score >= 0.94 && (scores.length < 2 || scores[0].score - scores[1].score >= 0.025)) bestPrevious.set(old, scores[0]);
    }
    const offsets: number[] = [];
    for (const [candidate, match] of bestCurrent) {
      if (bestPrevious.get(match.old)?.candidate !== candidate) continue;
      rows.set(candidate, match.old.row);
      offsets.push(candidate.centerY - (this.referenceOriginY + (match.old.row + 0.5) * this.referencePitchY));
    }
    if (offsets.length < 2) return { rows, offset: null };
    const center = this.median(offsets);
    const agreeing = offsets.filter((offset) => Math.abs(offset - center) < this.referencePitchY * 0.2);
    return { rows, offset: agreeing.length >= 2 && agreeing.length / offsets.length >= 0.65 ? this.median(agreeing) : null };
  }

  private signature(image: RgbaImage, cell: Cell): Float32Array {
    const result = new Float32Array(16 * 16 * 3);
    for (let y = 0; y < 16; y++) {
      const py = Math.min(image.height - 1, Math.max(0, Math.floor(cell.y + cell.h * (0.08 + ((y + 0.5) / 16) * 0.6))));
      for (let x = 0; x < 16; x++) {
        const px = Math.min(image.width - 1, Math.max(0, Math.floor(cell.x + cell.w * (0.12 + ((x + 0.5) / 16) * 0.76))));
        const src = (py * image.width + px) * 4;
        const dst = (y * 16 + x) * 3;
        result[dst] = image.data[src];
        result[dst + 1] = image.data[src + 1];
        result[dst + 2] = image.data[src + 2];
      }
    }
    let mean = 0;
    for (const value of result) mean += value;
    mean /= result.length;
    let norm = 0;
    for (let i = 0; i < result.length; i++) {
      result[i] -= mean;
      norm += result[i] * result[i];
    }
    norm = Math.max(1e-12, Math.sqrt(norm));
    for (let i = 0; i < result.length; i++) result[i] /= norm;
    return result;
  }

  private dot(a: Float32Array, b: Float32Array): number {
    let score = 0;
    for (let i = 0; i < a.length; i++) score += a[i] * b[i];
    return score;
  }

  private median(values: number[]): number {
    const sorted = [...values].sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  }

  private findColumns(grid: GridResult): number[] {
    const centers = grid.cells
      .filter((cell) => !cell.partial)
      .map((cell) => cell.x + cell.w / 2)
      .sort((a, b) => a - b);
    const result: number[] = [];
    for (const x of centers) {
      if (!result.length || x - result[result.length - 1] > grid.pitchX * 0.5) result.push(x);
      else result[result.length - 1] = (result[result.length - 1] + x) / 2;
    }
    return result;
  }

  private nearestColumn(x: number): number {
    let index = -1;
    let distance = Number.POSITIVE_INFINITY;
    for (let i = 0; i < this.columns.length; i++) {
      const next = Math.abs(x - this.columns[i]);
      if (next < distance) {
        index = i;
        distance = next;
      }
    }
    return distance <= this.referencePitchX * 0.38 ? index : -1;
  }

  private proxy(image: RgbaImage, bounds: GridResult['roi']): GrayFrame {
    const x = Math.max(0, Math.floor(bounds.x));
    const y = Math.max(0, Math.floor(bounds.y));
    const right = Math.min(image.width, Math.ceil(bounds.x + bounds.w));
    const bottom = Math.min(image.height, Math.ceil(bounds.y + bounds.h));
    const roi = { x, y, w: Math.max(1, right - x), h: Math.max(1, bottom - y) };
    const pixels = new Uint8Array(PROXY_WIDTH * PROXY_HEIGHT);
    for (let py = 0; py < PROXY_HEIGHT; py++) {
      const y0 = y + Math.floor((py * roi.h) / PROXY_HEIGHT);
      const y1 = Math.max(y0 + 1, y + Math.floor(((py + 1) * roi.h) / PROXY_HEIGHT));
      for (let px = 0; px < PROXY_WIDTH; px++) {
        const x0 = x + Math.floor((px * roi.w) / PROXY_WIDTH);
        const x1 = Math.max(x0 + 1, x + Math.floor(((px + 1) * roi.w) / PROXY_WIDTH));
        let sum = 0;
        let count = 0;
        for (let sy = y0; sy < Math.min(bottom, y1); sy++) {
          for (let sx = x0; sx < Math.min(right, x1); sx++) {
            const i = (sy * image.width + sx) * 4;
            sum += image.data[i] * 0.299 + image.data[i + 1] * 0.587 + image.data[i + 2] * 0.114;
            count++;
          }
        }
        pixels[py * PROXY_WIDTH + px] = count ? Math.round(sum / count) : 0;
      }
    }
    return { pixels, roi };
  }

  private phaseDelta(delta: number, pitch: number): number {
    if (pitch <= 0) return 0;
    return delta - Math.round(delta / pitch) * pitch;
  }

  private circularDistance(delta: number, pitch: number): number {
    return Math.abs(this.phaseDelta(delta, pitch));
  }
}
