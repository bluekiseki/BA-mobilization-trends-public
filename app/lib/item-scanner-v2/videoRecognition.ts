import { CARD_SLOPE, type GridResult, type RgbaImage } from './gridDetector.ts';
import type { VideoTimingStage } from './videoTiming.ts';

export type Box = { x: number; y: number; w: number; h: number } & Partial<Omit<GridResult['cells'][number], 'x' | 'y' | 'w' | 'h'>>;
export type VideoCell = GridResult['cells'][number];
export type IconRecognition = {
  icon: string | null;
  confidence: number;
  score?: number;
  runnerUpKey?: string | null;
  runnerUpScore?: number | null;
  margin?: number;
  ncc?: number;
  colorDistance?: number;
};
export type QuantityRecognition = { text: string | null; confidence: number };
export type VideoObservation = { id: number; row: number; col: number; cell: Box };
export type VideoRecognitionResult = {
  id: number;
  row: number;
  col: number;
  icon: string | null;
  iconConfidence: number;
  text: string | null;
  quantityConfidence: number;
  iconAttempts: number;
  quantityAttempts: number;
  sourceFrameIndices: number[];
  iconSourceFrameIndices: number[];
  quantitySourceFrameIndices: number[];
  iconUnresolved: boolean;
  quantityUnresolved: boolean;
  selectedIconFrameIndex?: number;
  selectedQuantityFrameIndex?: number;
  iconScore?: number;
  iconRunnerUpKey?: string | null;
  iconRunnerUpScore?: number | null;
  iconMargin?: number;
  iconNcc?: number;
  iconColorDistance?: number;
  /** Full selected source-cell crop for display; non-enumerable so JSON exports omit pixel data. */
  selectedIconCrop?: RgbaImage;
  /** Source cell geometry for the selected icon crop; omitted from JSON exports. */
  selectedIconCell?: VideoCell;
  /** Full selected source-cell crop for display; non-enumerable so JSON exports omit pixel data. */
  selectedQuantityCrop?: RgbaImage;
  /** Crop-relative geometry used by the selected quantity reader; omitted from JSON exports. */
  selectedQuantityCell?: VideoCell;
};

export type IconRecognizer = (image: RgbaImage, cell: VideoCell) => IconRecognition;
export type QuantityRecognizer = (image: RgbaImage, cell: Box) => QuantityRecognition;
export type VideoTimingSink = (stage: VideoTimingStage, elapsedMs: number) => void;

const MAX_SAMPLES_PER_ID = 3;

function finiteBox(cell: Box): boolean {
  return [cell.x, cell.y, cell.w, cell.h].every(Number.isFinite) && cell.w > 0 && cell.h > 0;
}

function normalizedConfidence(value: number): number {
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
}

type StoredCrop = {
  image: RgbaImage;
  cell: VideoCell;
  frameIndex: number;
  quality: number;
  hash: number;
};

type TrackedItem = {
  id: number;
  row: number;
  col: number;
  crops: StoredCrop[];
};

type FieldPrediction<R> = { value: string | null; confidence: number; frameIndex: number; crop: StoredCrop; reading: R };
type FieldResult<R> = {
  value: string | null;
  confidence: number;
  attempts: number;
  frames: number[];
  unresolved: boolean;
  selected: FieldPrediction<R> | null;
};

function translatedEdges(edges: GridResult['cells'][number]['card'], left: number, top: number): GridResult['cells'][number]['card'] {
  return {
    aL: edges.aL === null ? null : edges.aL - left - top * CARD_SLOPE,
    aR: edges.aR === null ? null : edges.aR - left - top * CARD_SLOPE,
    top: edges.top === null ? null : edges.top - top,
    bottom: edges.bottom === null ? null : edges.bottom - top,
    topFull: edges.topFull === null ? null : edges.topFull - top,
    bottomFull: edges.bottomFull === null ? null : edges.bottomFull - top,
    slopeL: edges.slopeL,
    slopeR: edges.slopeR,
  };
}

function asVideoCell(cell: Box, x: number, y: number): VideoCell {
  const emptyEdges: GridResult['cells'][number]['card'] = {
    aL: null,
    aR: null,
    top: null,
    bottom: null,
    topFull: null,
    bottomFull: null,
    slopeL: null,
    slopeR: null,
  };
  const card = cell.card ?? emptyEdges;
  const cardFinal = cell.cardFinal ?? card;
  return {
    x,
    y,
    w: cell.w,
    h: cell.h,
    partial: cell.partial ?? false,
    empty: cell.empty ?? false,
    cutTop: cell.cutTop ?? 0,
    cutBottom: cell.cutBottom ?? 0,
    card,
    cutSide: cell.cutSide ?? null,
    cardFinal,
  };
}

function cropAndScore(image: RgbaImage, cell: Box): StoredCrop | null {
  if (!finiteBox(cell) || !Number.isInteger(image.width) || !Number.isInteger(image.height) || image.width <= 0 || image.height <= 0 || image.data.length < image.width * image.height * 4) return null;
  const left = Math.max(0, Math.floor(cell.x));
  const top = Math.max(0, Math.floor(cell.y));
  const right = Math.min(image.width, Math.ceil(cell.x + cell.w));
  const bottom = Math.min(image.height, Math.ceil(cell.y + cell.h));
  const width = right - left;
  const height = bottom - top;
  if (width <= 0 || height <= 0) return null;
  const sourceCell = asVideoCell(cell, cell.x, cell.y);

  const pixels = new Uint8Array(width * height * 4);
  const sourceStride = image.width * 4;
  const rowBytes = width * 4;
  for (let row = 0; row < height; row++) {
    const sourceOffset = (top + row) * sourceStride + left * 4;
    pixels.set(image.data.subarray(sourceOffset, sourceOffset + rowBytes), row * rowBytes);
  }

  let gradientSum = 0;
  let gradientCount = 0;
  const stepX = Math.max(1, Math.floor(width / 32));
  const stepY = Math.max(1, Math.floor(height / 24));
  for (let y = stepY; y < height; y += stepY) {
    for (let x = stepX; x < width; x += stepX) {
      const offset = (y * width + x) * 4 + 1;
      const current = pixels[offset];
      gradientSum += Math.abs(current - pixels[offset - stepX * 4]);
      gradientSum += Math.abs(current - pixels[offset - stepY * width * 4]);
      gradientCount += 2;
    }
  }
  const sharpness = gradientCount > 0 ? gradientSum / gradientCount : 0;
  const clipped = cell.x < 0 || cell.y < 0 || cell.x + cell.w > image.width || cell.y + cell.h > image.height;
  const edgeDistance = Math.min(cell.x, cell.y, image.width - cell.x - cell.w, image.height - cell.y - cell.h);
  const edgeFactor = clipped ? 0.1 : 0.5 + 0.5 * Math.min(1, Math.max(0, edgeDistance / 20));
  const quality = Math.log1p(sharpness) * edgeFactor;

  let hash = 2166136261;
  for (let index = 0; index < pixels.length; index++) hash = Math.imul(hash ^ pixels[index], 16777619);
  return {
    image: { data: pixels, width, height },
    cell: {
      ...cell,
      x: cell.x - left,
      y: cell.y - top,
      card: translatedEdges(sourceCell.card, left, top),
      cardFinal: translatedEdges(sourceCell.cardFinal, left, top),
      partial: sourceCell.partial,
      empty: sourceCell.empty,
      cutTop: sourceCell.cutTop,
      cutBottom: sourceCell.cutBottom,
      cutSide: sourceCell.cutSide,
    },
    frameIndex: -1,
    quality,
    hash: hash >>> 0,
  };
}

function samePixels(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;
  for (let index = 0; index < left.length; index++) if (left[index] !== right[index]) return false;
  return true;
}

function selectField<R extends { confidence: number }>(crops: StoredCrop[], read: (image: RgbaImage, cell: VideoCell) => R, valueOf: (reading: R) => string | null, threshold: number): FieldResult<R> {
  const predictions: FieldPrediction<R>[] = [];
  for (const crop of crops) {
    const reading = read(crop.image, crop.cell);
    const prediction: FieldPrediction<R> = {
      value: valueOf(reading),
      confidence: normalizedConfidence(reading.confidence),
      frameIndex: crop.frameIndex,
      crop,
      reading,
    };
    predictions.push(prediction);
    if (prediction.value !== null && prediction.confidence >= threshold) {
      return {
        value: prediction.value,
        confidence: prediction.confidence,
        attempts: predictions.length,
        frames: [prediction.frameIndex],
        unresolved: false,
        selected: prediction,
      };
    }
  }
  if (predictions.length === 0) return { value: null, confidence: 0, attempts: 0, frames: [], unresolved: true, selected: null };

  const groups = new Map<string | null, FieldPrediction<R>[]>();
  for (const prediction of predictions) {
    const group = groups.get(prediction.value) ?? [];
    group.push(prediction);
    groups.set(prediction.value, group);
  }
  const ordered = [...groups.entries()].sort((left, right) => {
    if (left[1].length !== right[1].length) return right[1].length - left[1].length;
    const leftConfidence = left[1].reduce((sum, item) => sum + item.confidence, 0);
    const rightConfidence = right[1].reduce((sum, item) => sum + item.confidence, 0);
    if (leftConfidence !== rightConfidence) return rightConfidence - leftConfidence;
    return String(left[0]).localeCompare(String(right[0]));
  });
  const [value, votes] = ordered[0];
  const confidence = votes.reduce((sum, item) => sum + item.confidence, 0) / votes.length;
  const selected = [...votes].sort((left, right) => right.confidence - left.confidence || left.frameIndex - right.frameIndex)[0];
  return {
    value,
    confidence,
    attempts: predictions.length,
    frames: votes.map((prediction) => prediction.frameIndex),
    unresolved: value === null || confidence < threshold,
    selected,
  };
}

function copyResult(result: VideoRecognitionResult): VideoRecognitionResult {
  const copy: VideoRecognitionResult = {
    ...result,
    sourceFrameIndices: [...result.sourceFrameIndices],
    iconSourceFrameIndices: [...result.iconSourceFrameIndices],
    quantitySourceFrameIndices: [...result.quantitySourceFrameIndices],
  };
  if (result.selectedIconCrop) Object.defineProperty(copy, 'selectedIconCrop', { value: result.selectedIconCrop, enumerable: false });
  if (result.selectedQuantityCrop) Object.defineProperty(copy, 'selectedQuantityCrop', { value: result.selectedQuantityCrop, enumerable: false });
  if (result.selectedQuantityCell) Object.defineProperty(copy, 'selectedQuantityCell', { value: result.selectedQuantityCell, enumerable: false });
  return copy;
}

/** Collects at most three distinct, sharp, un-clipped frame crops per stable tracker id. */
export class VideoRecognition {
  private readonly items = new Map<number, TrackedItem>();
  private finishedResults: VideoRecognitionResult[] | null = null;
  private readonly readIcon: IconRecognizer;
  private readonly readQuantity: QuantityRecognizer;
  private readonly iconThreshold: number;
  private readonly quantityThreshold: number;
  private readonly timingSink?: VideoTimingSink;
  /** Last live preview per tracker id, with the crop it was read from. */
  private readonly previewCache = new Map<number, { crop: StoredCrop; preview: VideoRecognitionResult }>();
  private readonly previewsInFlight = new Map<number, StoredCrop>();

  constructor(readIcon: IconRecognizer, readQuantity: QuantityRecognizer, iconThreshold: number, quantityThreshold = 0.994, timingSink?: VideoTimingSink) {
    this.readIcon = readIcon;
    this.readQuantity = readQuantity;
    this.iconThreshold = iconThreshold;
    this.quantityThreshold = quantityThreshold;
    this.timingSink = timingSink;
  }

  push(image: RgbaImage, frameIndex: number, observations: VideoObservation[]): void {
    if (this.finishedResults) throw new Error('VideoRecognition is already finished');
    if (!Number.isFinite(frameIndex)) return;
    for (const observation of observations) {
      if (!Number.isSafeInteger(observation.id) || !Number.isFinite(observation.row) || !Number.isFinite(observation.col)) continue;
      const stored = cropAndScore(image, observation.cell);
      if (!stored) continue;
      stored.frameIndex = frameIndex;
      let item = this.items.get(observation.id);
      if (!item) {
        item = { id: observation.id, row: observation.row, col: observation.col, crops: [] };
        this.items.set(observation.id, item);
      }
      item.row = observation.row;
      item.col = observation.col;

      const sameFrame = item.crops.findIndex((crop) => crop.frameIndex === frameIndex);
      if (sameFrame >= 0) {
        if (item.crops[sameFrame].quality >= stored.quality) continue;
        item.crops.splice(sameFrame, 1);
      }
      if (item.crops.some((crop) => crop.hash === stored.hash && samePixels(crop.image.data as Uint8Array, stored.image.data as Uint8Array))) continue;

      item.crops.push(stored);
      item.crops.sort((left, right) => right.quality - left.quality || left.frameIndex - right.frameIndex);
      if (item.crops.length > MAX_SAMPLES_PER_ID) item.crops.length = MAX_SAMPLES_PER_ID;
    }
  }

  /**
   * Reads every stored crop in one batch (for example a WebGPU pass), then selects values with the same rules as `finish()`.
   * Crops are read in full, so this path does not stop early per item. A failed batch leaves the recognizer untouched.
   */
  async finishWithBatchedQuantity(readBatch: (crops: readonly { image: RgbaImage; cell: Box }[]) => Promise<readonly (QuantityRecognition | null)[]>): Promise<VideoRecognitionResult[]> {
    if (this.finishedResults) return this.finishedResults.map(copyResult);
    const pending = [...this.items.values()].flatMap((item) => item.crops);
    const readings = await readBatch(pending.map((crop) => ({ image: crop.image, cell: crop.cell })));
    const cache = new Map<RgbaImage, QuantityRecognition>();
    pending.forEach((crop, index) => cache.set(crop.image, readings[index] ?? { text: null, confidence: 0 }));
    return this.finish((image) => cache.get(image) ?? { text: null, confidence: 0 });
  }

  finish(readQuantity: QuantityRecognizer = this.readQuantity): VideoRecognitionResult[] {
    if (this.finishedResults) return this.finishedResults.map(copyResult);
    const results = this.assembleResults(readQuantity);
    this.finishedResults = results;
    this.items.clear();
    this.previewCache.clear();
    this.previewsInFlight.clear();
    return results.map(copyResult);
  }

  /**
   * Live previews of the most recent cells. New reads stop once `budgetMs` is spent so a scroll that reveals many cells
   * cannot stall the main thread; unread cells show their previous preview (or nothing) and are read on a later call.
   */
  snapshot(limit = 24, budgetMs = Number.POSITIVE_INFINITY): VideoRecognitionResult[] {
    if (this.finishedResults) return this.finishedResults.map(copyResult);
    const deadline = performance.now() + budgetMs;
    const latestOf = (crops: StoredCrop[]) => crops.reduce<StoredCrop | undefined>((latest, crop) => (!latest || crop.frameIndex > latest.frameIndex ? crop : latest), undefined);
    const recent = [...this.items.values()]
      .map((item) => ({ item, latest: latestOf(item.crops), crop: latestOf(item.crops.filter((crop) => !crop.cell.partial && !crop.cell.empty)) }))
      .sort((left, right) => (right.latest?.frameIndex ?? -1) - (left.latest?.frameIndex ?? -1))
      .slice(0, limit);
    // Cells without any preview are read first, so newly revealed items appear before unresolved ones are retried.
    const readOrder = [...recent].sort((left, right) => Number(this.previewCache.has(left.item.id)) - Number(this.previewCache.has(right.item.id)));
    const previews = new Map<number, VideoRecognitionResult>();
    for (const { item, crop } of readOrder) {
      const preview = this.previewOf(item, crop, deadline);
      if (preview) previews.set(item.id, preview);
    }
    return recent.flatMap(({ item }) => {
      const preview = previews.get(item.id);
      return preview ? [preview] : [];
    });
  }

  /** Reads (or reuses) the live preview of one cell; a cell that is only partly on screen is never read. */
  private previewOf(item: TrackedItem, crop: StoredCrop | undefined, deadline: number): VideoRecognitionResult | null {
    const cached = this.previewCache.get(item.id);
    if (!crop) return cached?.preview ?? null;
    // Live previews run on the main thread every few frames: re-read a cell only when its last preview was unresolved
    // and a different crop has arrived. A resolved cell keeps its reading until finish() reads every stored crop.
    if (cached && (cached.crop === crop || (!cached.preview.iconUnresolved && !cached.preview.quantityUnresolved))) {
      cached.preview.row = item.row;
      cached.preview.col = item.col;
      return cached.preview;
    }
    if (performance.now() >= deadline) return cached?.preview ?? null;
    return this.storePreview(item, crop, this.readIcon(crop.image, crop.cell), this.readQuantity(crop.image, crop.cell));
  }

  private storePreview(item: TrackedItem, crop: StoredCrop, icon: IconRecognition, quantity: QuantityRecognition): VideoRecognitionResult {
    const preview = {
      id: item.id,
      row: item.row,
      col: item.col,
      icon: icon.icon,
      iconConfidence: normalizedConfidence(icon.confidence),
      text: quantity.text,
      quantityConfidence: normalizedConfidence(quantity.confidence),
      iconAttempts: 1,
      quantityAttempts: 1,
      sourceFrameIndices: [crop.frameIndex],
      iconSourceFrameIndices: [crop.frameIndex],
      quantitySourceFrameIndices: [crop.frameIndex],
      iconUnresolved: icon.icon === null || normalizedConfidence(icon.confidence) < this.iconThreshold,
      quantityUnresolved: quantity.text === null || normalizedConfidence(quantity.confidence) < this.quantityThreshold,
      selectedIconFrameIndex: crop.frameIndex,
      selectedQuantityFrameIndex: crop.frameIndex,
      iconScore: icon.score,
      iconMargin: icon.margin,
      selectedIconCrop: crop.image,
      selectedIconCell: crop.cell,
      selectedQuantityCrop: crop.image,
      selectedQuantityCell: crop.cell,
    } satisfies VideoRecognitionResult;
    this.previewCache.set(item.id, { crop, preview });
    return preview;
  }

  /** True when the cell's preview should be (re)read from `crop`: none yet, or unresolved and a different crop arrived. */
  private needsPreview(item: TrackedItem, crop: StoredCrop): boolean {
    const cached = this.previewCache.get(item.id);
    return !cached || (cached.crop !== crop && (cached.preview.iconUnresolved || cached.preview.quantityUnresolved));
  }

  /**
   * Crops whose live preview should be read elsewhere (a worker), most recent cells first and unread cells before retries.
   * Each returned cell is marked in flight until `applyPreview` or `cancelPreviews`; read results are then used by
   * `snapshot(limit, 0)`, which reads nothing itself.
   */
  previewRequests(limit = 24, maxRequests = 8): { id: number; image: RgbaImage; cell: VideoCell }[] {
    if (this.finishedResults) return [];
    const requests: { id: number; image: RgbaImage; cell: VideoCell }[] = [];
    const recent = [...this.items.values()]
      .map((item) => ({ item, latest: Math.max(-1, ...item.crops.map((crop) => crop.frameIndex)) }))
      .sort((left, right) => right.latest - left.latest)
      .slice(0, limit)
      .sort((left, right) => Number(this.previewCache.has(left.item.id)) - Number(this.previewCache.has(right.item.id)));
    for (const { item } of recent) {
      if (requests.length >= maxRequests) break;
      if (this.previewsInFlight.has(item.id)) continue;
      const crop = item.crops
        .filter((entry) => !entry.cell.partial && !entry.cell.empty)
        .reduce<StoredCrop | undefined>((latest, entry) => (!latest || entry.frameIndex > latest.frameIndex ? entry : latest), undefined);
      if (!crop || !this.needsPreview(item, crop)) continue;
      this.previewsInFlight.set(item.id, crop);
      requests.push({ id: item.id, image: crop.image, cell: crop.cell });
    }
    return requests;
  }

  /** Stores a preview read elsewhere for a cell returned by `previewRequests`. */
  applyPreview(id: number, icon: IconRecognition, quantity: QuantityRecognition): void {
    const crop = this.previewsInFlight.get(id);
    this.previewsInFlight.delete(id);
    const item = this.items.get(id);
    if (!crop || !item || this.finishedResults) return;
    this.storePreview(item, crop, icon, quantity);
  }

  /** Forgets every in-flight preview read (the reader failed); those cells are requested again. */
  cancelPreviews(): void {
    this.previewsInFlight.clear();
  }

  private assembleResults(readQuantity: QuantityRecognizer): VideoRecognitionResult[] {
    const results = [...this.items.values()].map((item): VideoRecognitionResult => {
      const iconStarted = this.timingSink ? performance.now() : 0;
      const icon = selectField(item.crops, this.readIcon, (reading) => reading.icon, this.iconThreshold);
      if (this.timingSink) this.timingSink('icon-recognition', performance.now() - iconStarted);
      const quantityStarted = this.timingSink ? performance.now() : 0;
      const quantity = selectField(item.crops, readQuantity, (reading) => reading.text, this.quantityThreshold);
      if (this.timingSink) this.timingSink('quantity-ocr', performance.now() - quantityStarted);
      const assemblyStarted = this.timingSink ? performance.now() : 0;
      const sourceFrameIndices = [...new Set([...icon.frames, ...quantity.frames])].sort((a, b) => a - b);
      const result: VideoRecognitionResult = {
        id: item.id,
        row: item.row,
        col: item.col,
        icon: icon.value,
        iconConfidence: icon.confidence,
        text: quantity.value,
        quantityConfidence: quantity.confidence,
        iconAttempts: icon.attempts,
        quantityAttempts: quantity.attempts,
        sourceFrameIndices,
        iconSourceFrameIndices: [...icon.frames].sort((a, b) => a - b),
        quantitySourceFrameIndices: [...quantity.frames].sort((a, b) => a - b),
        iconUnresolved: icon.unresolved,
        quantityUnresolved: quantity.unresolved,
        ...(icon.selected
          ? {
              selectedIconFrameIndex: icon.selected.frameIndex,
              iconScore: icon.selected.reading.score,
              iconRunnerUpKey: icon.selected.reading.runnerUpKey,
              iconRunnerUpScore: icon.selected.reading.runnerUpScore,
              iconMargin: icon.selected.reading.margin,
              iconNcc: icon.selected.reading.ncc,
              iconColorDistance: icon.selected.reading.colorDistance,
            }
          : {}),
        ...(quantity.selected ? { selectedQuantityFrameIndex: quantity.selected.frameIndex } : {}),
      };
      if (icon.selected) {
        Object.defineProperty(result, 'selectedIconCrop', { value: icon.selected.crop.image, enumerable: false });
        Object.defineProperty(result, 'selectedIconCell', { value: icon.selected.crop.cell, enumerable: false });
      }
      if (quantity.selected) {
        Object.defineProperty(result, 'selectedQuantityCrop', { value: quantity.selected.crop.image, enumerable: false });
        Object.defineProperty(result, 'selectedQuantityCell', { value: quantity.selected.crop.cell, enumerable: false });
      }
      if (this.timingSink) this.timingSink('result-assembly', performance.now() - assemblyStarted);
      return result;
    });
    if (this.timingSink) {
      const sortStarted = performance.now();
      results.sort((left, right) => left.row - right.row || left.col - right.col || left.id - right.id);
      this.timingSink('result-assembly', performance.now() - sortStarted);
    } else {
      results.sort((left, right) => left.row - right.row || left.col - right.col || left.id - right.id);
    }
    return results;
  }
}
