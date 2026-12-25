import { VideoTracks } from './videoTracks.ts';
import { createBrowserRecognition, createGpuQuantityBatch, loadQuantityNetwork } from './videoBrowserModels.ts';
import { TopBarSampler } from './topBarReader.ts';
import type { RgbaImage } from './gridDetector.ts';
import { decodeVideoWithFallback, RecognitionFailureError } from './videoDecoder.client';
import type { ItemDecoderInfo } from './decoderInfo';
import { needsIconReview, passesIconDiscardThreshold } from './recognitionPolicy';
import type { VideoRecognitionResult } from './videoRecognition';
import { buildLiveOverlay, quantityValue, type LiveOverlay } from './liveOverlay';
import { createPreviewReader, type PreviewReader } from './previewReader.client';
import { CREDIT_KEY, PYROXENE_KEY } from '~/utils/ownedPyroxene';

export type { LiveOverlay } from './liveOverlay';

export type { ItemDecoderInfo } from './decoderInfo';

export type ScanRect = { x: number; y: number; w: number; h: number };
export type ItemScanSource = File | Blob | HTMLImageElement | HTMLVideoElement | MediaStream;
export interface ItemScanOptions {
  frameRate?: number;
  crop?: ScanRect;
  maxDurationSeconds?: number;
}
export interface ItemScanProgress {
  fraction: number | null;
  stage: string;
  currentTimeSeconds?: number;
  durationSeconds?: number;
  frames: number;
  items: number;
  decoderInfo?: ItemDecoderInfo;
}
export interface ItemScanCallbacks {
  signal?: AbortSignal;
  onProgress?: (progress: ItemScanProgress) => void;
  /** Live readings of the cells visible in the current frame; rows are consistent within one call only. */
  onLiveItems?: (items: ItemDetection[], overlay: LiveOverlay | null) => void;
}
export interface ItemDetection {
  id: number;
  row: number;
  col: number;
  box: ScanRect;
  itemId: number | null;
  iconKey: string | null;
  quantity: number | null;
  iconConfidence: number;
  quantityConfidence: number;
  uncertain: boolean;
  timeSeconds: number;
  crop: Blob | null;
}
/** An owned amount read from the bar above the inventory. */
export interface CurrencyDetection {
  key: typeof CREDIT_KEY | typeof PYROXENE_KEY;
  quantity: number;
  uncertain: boolean;
  crop: Blob | null;
}
export interface ItemScanOutput {
  mediaId: string;
  mediaName: string;
  thumbnailBlob?: Blob;
  durationSeconds?: number;
  frames: Array<{ timeSeconds: number; width: number; height: number; itemCount: number }>;
  items: ItemDetection[];
  /** Empty when the media does not show the top bar, for example a cropped screenshot. */
  currencies: CurrencyDetection[];
  decoderInfo?: ItemDecoderInfo;
}

const DEFAULT_FRAME_RATE = 10;
/** Live previews refresh on every sampled frame, but spend at most this long reading newly revealed cells per refresh. */
const LIVE_UPDATE_INTERVAL_MS = 100;
/** Main-thread read budget, used only when the preview worker is unavailable. */
const LIVE_READ_BUDGET_MS = 60;

function checkAbort(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DOMException('Scan cancelled.', 'AbortError');
}

function numberItemId(key: string | null): number | null {
  if (!key?.startsWith('Item_')) return null;
  const id = Number(key.slice(5));
  return Number.isSafeInteger(id) ? id : null;
}

function detectionFromResult(result: VideoRecognitionResult, frameRate: number, crop: Blob | null): ItemDetection {
  const iconKey = result.icon;
  return {
    id: result.id,
    row: result.row,
    col: result.col,
    box: result.selectedIconCell ? { x: result.selectedIconCell.x, y: result.selectedIconCell.y, w: result.selectedIconCell.w, h: result.selectedIconCell.h } : { x: 0, y: 0, w: 0, h: 0 },
    itemId: numberItemId(iconKey),
    iconKey,
    quantity: quantityValue(result.text),
    iconConfidence: result.iconConfidence,
    quantityConfidence: result.quantityConfidence,
    uncertain: result.iconUnresolved || result.quantityUnresolved || needsIconReview(result.iconScore, result.iconMargin),
    timeSeconds: (result.selectedIconFrameIndex ?? result.selectedQuantityFrameIndex ?? 0) / frameRate,
    crop,
  };
}

function resolveCrop(width: number, height: number, crop?: ScanRect): { x: number; y: number; w: number; h: number } {
  const x = Math.max(0, Math.floor(crop?.x ?? 0));
  const y = Math.max(0, Math.floor(crop?.y ?? 0));
  const w = Math.max(1, Math.min(width - x, Math.floor(crop?.w ?? width)));
  const h = Math.max(1, Math.min(height - y, Math.floor(crop?.h ?? height)));
  return { x, y, w, h };
}

/** Reads all quantities in one WebGPU batch when possible; any GPU failure falls back to the per-crop WASM reader. */
async function finishRecognition(recognition: Awaited<ReturnType<typeof createBrowserRecognition>>) {
  const gpu = await createGpuQuantityBatch();
  if (!gpu) return recognition.finish();
  try {
    return await recognition.finishWithBatchedQuantity(gpu.read);
  } catch (error) {
    console.warn('WebGPU quantity read failed; using the WASM reader.', error);
    return recognition.finish();
  } finally {
    gpu.destroy();
  }
}

/** Longest side of a live capture frame; matches the file decoder's cap so a 4K/Retina share costs the same as a decoded video. */
const MAX_LIVE_DIMENSION = 2560;

function rgbaFrom(source: CanvasImageSource, width: number, height: number, crop?: ScanRect, reuse?: { canvas?: HTMLCanvasElement; maxDimension?: number }): RgbaImage {
  const canvas = reuse?.canvas ?? document.createElement('canvas');
  const { x, y, w, h } = resolveCrop(width, height, crop);
  const scale = reuse?.maxDimension ? Math.min(1, reuse.maxDimension / Math.max(w, h)) : 1;
  const outW = Math.max(1, Math.round(w * scale));
  const outH = Math.max(1, Math.round(h * scale));
  if (canvas.width !== outW) canvas.width = outW;
  if (canvas.height !== outH) canvas.height = outH;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Canvas is unavailable for item recognition.');
  context.drawImage(source, x, y, w, h, 0, 0, outW, outH);
  return { data: context.getImageData(0, 0, outW, outH).data, width: outW, height: outH };
}

async function cropBlob(image: RgbaImage | undefined, maxDimension?: number): Promise<Blob | null> {
  if (!image) return null;
  const scale = maxDimension ? Math.min(1, maxDimension / Math.max(image.width, image.height)) : 1;
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(image.height * scale));
  const sourceCanvas = document.createElement('canvas');
  sourceCanvas.width = image.width;
  sourceCanvas.height = image.height;
  const context = sourceCanvas.getContext('2d');
  if (!context) return null;
  context.putImageData(new ImageData(new Uint8ClampedArray(image.data), image.width, image.height), 0, 0);
  const canvas = scale < 1 ? document.createElement('canvas') : sourceCanvas;
  if (scale < 1) {
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d')?.drawImage(sourceCanvas, 0, 0, width, height);
  }
  return await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.9));
}

function cropImage(image: RgbaImage, box: ScanRect): RgbaImage {
  const data = new Uint8ClampedArray(box.w * box.h * 4);
  for (let row = 0; row < box.h; row++) {
    const start = ((box.y + row) * image.width + box.x) * 4;
    data.set(image.data.subarray(start, start + box.w * 4), row * box.w * 4);
  }
  return { data, width: box.w, height: box.h };
}

/** The bar is a bonus on top of the items: any failure here is logged and leaves the item results untouched. */
async function readCurrencies(sampler: TopBarSampler): Promise<CurrencyDetection[]> {
  if (sampler.isEmpty) return [];
  try {
    const reading = await sampler.read(await loadQuantityNetwork());
    const currencies: CurrencyDetection[] = [];
    for (const [key, amount] of [
      [PYROXENE_KEY, reading.pyroxene],
      [CREDIT_KEY, reading.credit],
    ] as const) {
      if (amount) currencies.push({ key, quantity: amount.value, uncertain: !amount.reliable, crop: await cropBlob(cropImage(amount.image, amount.box)) });
    }
    return currencies;
  } catch (error) {
    console.warn('Credits and pyroxenes could not be read from the top bar.', error);
    return [];
  }
}

async function waitForMetadata(video: HTMLVideoElement, signal?: AbortSignal): Promise<void> {
  if (video.readyState >= HTMLMediaElement.HAVE_METADATA) return;
  await new Promise<void>((resolve, reject) => {
    const cleanup = (): void => {
      video.removeEventListener('loadedmetadata', ready);
      video.removeEventListener('error', failed);
      signal?.removeEventListener('abort', aborted);
    };
    const ready = (): void => {
      cleanup();
      resolve();
    };
    const failed = (): void => {
      cleanup();
      reject(new Error(video.error?.message ?? 'Video could not be decoded.'));
    };
    const aborted = (): void => {
      cleanup();
      reject(new DOMException('Scan cancelled.', 'AbortError'));
    };
    video.addEventListener('loadedmetadata', ready, { once: true });
    video.addEventListener('error', failed, { once: true });
    signal?.addEventListener('abort', aborted, { once: true });
    if (signal?.aborted) aborted();
  });
}

async function seek(video: HTMLVideoElement, time: number, signal?: AbortSignal): Promise<void> {
  checkAbort(signal);
  if (Math.abs(video.currentTime - time) < 0.001 && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) return;
  await new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(() => finish(new Error('Timed out seeking the selected video.')), 15_000);
    const cleanup = (): void => {
      window.clearTimeout(timer);
      video.removeEventListener('seeked', done);
      video.removeEventListener('error', failed);
      signal?.removeEventListener('abort', aborted);
    };
    const finish = (error?: Error): void => {
      cleanup();
      if (error) reject(error);
      else resolve();
    };
    const done = (): void => finish();
    const failed = (): void => finish(new Error(video.error?.message ?? 'Video seek failed.'));
    const aborted = (): void => finish(new DOMException('Scan cancelled.', 'AbortError'));
    video.addEventListener('seeked', done, { once: true });
    video.addEventListener('error', failed, { once: true });
    signal?.addEventListener('abort', aborted, { once: true });
    video.currentTime = time;
  });
}

export async function scanItemMedia(source: ItemScanSource, options: ItemScanOptions = {}, callbacks: ItemScanCallbacks = {}): Promise<ItemScanOutput> {
  const { signal, onProgress, onLiveItems } = callbacks;
  checkAbort(signal);
  const mediaId = crypto.randomUUID();
  const mediaName = source instanceof File ? source.name : 'Live capture';
  const frameRate = Math.max(0.25, Math.min(10, options.frameRate ?? DEFAULT_FRAME_RATE));
  onProgress?.({ fraction: 0, stage: 'Loading recognition models', frames: 0, items: 0 });
  let recognition = await createBrowserRecognition();
  checkAbort(signal);
  let tracks = new VideoTracks();
  let topBar = new TopBarSampler();
  const frameMeta: ItemScanOutput['frames'] = [];
  let frameCount = 0;
  let knownItems = 0;
  let firstFrame: RgbaImage | undefined;
  let lastLiveItemsAt = 0;
  /** Tracking segment of each tracker id, used to drop repeats of rows seen again after a loss. */
  const idSegments = new Map<number, number>();
  let decoderInfo: ItemDecoderInfo | undefined;
  let firstVideoAttempt = true;

  const beginAttempt = async (info: ItemDecoderInfo): Promise<void> => {
    decoderInfo = info;
    if (firstVideoAttempt) firstVideoAttempt = false;
    else recognition = await createBrowserRecognition();
    tracks = new VideoTracks();
    topBar = new TopBarSampler();
    frameMeta.length = 0;
    frameCount = 0;
    knownItems = 0;
    firstFrame = undefined;
    onProgress?.({ fraction: 0, stage: 'Video decoder selected', frames: 0, items: 0, decoderInfo: info });
  };

  // Live previews are read by a worker when one is running; the main thread then only tracks and stores crops.
  let previewReader: PreviewReader | null = null;
  const pumpPreviews = (): void => {
    if (!previewReader || previewReader.busy) return;
    previewReader.read(recognition.previewRequests());
  };

  const consume = (image: RgbaImage, seconds: number, duration?: number): void => {
    checkAbort(signal);
    if (!firstFrame) {
      firstFrame = { data: image.data.slice(), width: image.width, height: image.height };
    }
    const tracked = tracks.push(image, Math.round(seconds * frameRate));
    const observations = tracked.observations;
    recognition.push(image, Math.round(seconds * frameRate), observations);
    pumpPreviews();
    // Other screens show the same bar; only frames with an item grid belong to this scan.
    if (observations.length > 0) topBar.push(image, seconds);
    for (const observation of observations) idSegments.set(observation.id, tracked.segment);
    if (onLiveItems && performance.now() - lastLiveItemsAt >= LIVE_UPDATE_INTERVAL_MS) {
      lastLiveItemsAt = performance.now();
      // Each tracked grid cell is reported on its own (row/col identify it), so repeated art in two cells stays two entries.
      const snapshot = recognition.snapshot(24, previewReader ? 0 : LIVE_READ_BUDGET_MS);
      const visible = new Set(observations.map((observation) => observation.id));
      // Low-scored readings stay on the preview, marked uncertain, so a cell does not go blank; the final result still applies the discard threshold.
      const liveItems = snapshot
        .filter((result) => visible.has(result.id) && result.icon)
        .map((result) => {
          const detection = detectionFromResult(result, frameRate, null);
          return passesIconDiscardThreshold(result.iconScore, result.iconMargin) ? detection : { ...detection, uncertain: true };
        });
      onLiveItems(liveItems, buildLiveOverlay(image.width, image.height, observations, snapshot));
    }
    frameCount++;
    knownItems = Math.max(knownItems, observations.length);
    frameMeta.push({ timeSeconds: seconds, width: image.width, height: image.height, itemCount: observations.length });
    onProgress?.({
      fraction: duration && duration > 0 ? Math.min(1, seconds / duration) : null,
      stage: 'Recognizing items',
      currentTimeSeconds: seconds,
      durationSeconds: duration,
      frames: frameCount,
      items: knownItems,
      decoderInfo,
    });
  };

  let durationSeconds: number | undefined;
  let video: HTMLVideoElement | null = null;
  let bitmap: ImageBitmap | null = null;
  try {
    const isImageFile = source instanceof Blob && source.type.startsWith('image/');
    if (source instanceof HTMLImageElement) {
      await source.decode();
      consume(rgbaFrom(source, source.naturalWidth, source.naturalHeight, options.crop), 0, 1);
      durationSeconds = 0;
    } else if (isImageFile) {
      bitmap = await createImageBitmap(source);
      consume(rgbaFrom(bitmap, bitmap.width, bitmap.height, options.crop), 0, 1);
      durationSeconds = 0;
    } else if (typeof MediaStream !== 'undefined' && source instanceof MediaStream) {
      decoderInfo = { kind: 'stream-video-element' };
      // A live share can jump anywhere at any moment, so cells get new ids after a loss instead of inheriting guessed rows.
      tracks = new VideoTracks(undefined, { splitOnLoss: true });
      previewReader = createPreviewReader({
        onResult: (id, icon, quantity) => recognition.applyPreview(id, icon, quantity),
        onIdle: pumpPreviews,
        onError: (error) => {
          console.warn('Live preview worker failed; reading on the main thread.', error);
          previewReader = null;
          recognition.cancelPreviews();
        },
      });
      onProgress?.({ fraction: null, stage: 'Live video element', frames: 0, items: 0, decoderInfo });
      video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      video.srcObject = source;
      await video.play();
      const started = performance.now();
      const liveCanvas = document.createElement('canvas');
      let nextAt = started;
      while (source.active && (!options.maxDurationSeconds || (performance.now() - started) / 1000 < options.maxDurationSeconds)) {
        checkAbort(signal);
        const now = performance.now();
        if (now >= nextAt && video.videoWidth > 0) {
          const elapsed = (now - started) / 1000;
          consume(rgbaFrom(video, video.videoWidth, video.videoHeight, options.crop, { canvas: liveCanvas, maxDimension: MAX_LIVE_DIMENSION }), elapsed);
          nextAt = now + 1000 / frameRate;
        }
        // Sleep until the next sample is due instead of polling, so the main thread stays free between frames.
        await new Promise<void>((resolve) => window.setTimeout(resolve, Math.max(16, nextAt - performance.now())));
      }
      video.pause();
    } else if (source instanceof HTMLVideoElement) {
      decoderInfo = { kind: 'video-element' };
      video = source;
      await waitForMetadata(video, signal);
      durationSeconds = Number.isFinite(video.duration) ? video.duration : undefined;
      const end = Math.min(durationSeconds ?? options.maxDurationSeconds ?? 0, options.maxDurationSeconds ?? Number.POSITIVE_INFINITY);
      const interval = 1 / frameRate;
      for (let time = 0; time < end; time += interval) {
        checkAbort(signal);
        await seek(video, time, signal);
        consume(rgbaFrom(video, video.videoWidth, video.videoHeight, options.crop), time, durationSeconds);
      }
    }
    if (!(source instanceof HTMLImageElement) && !isImageFile && !(typeof MediaStream !== 'undefined' && source instanceof MediaStream) && !(source instanceof HTMLVideoElement)) {
      if (!(source instanceof Blob)) throw new Error('Unsupported media source.');
      const decoded = await decodeVideoWithFallback(source, {
        frameRate,
        maxDurationSeconds: options.maxDurationSeconds,
        signal,
        onAttempt: async (info) => {
          try {
            await beginAttempt(info);
          } catch (error) {
            throw new RecognitionFailureError(error);
          }
        },
        onFrame: (frame, width, height, seconds, duration) => {
          consume(rgbaFrom(frame, width, height, options.crop), seconds, duration);
        },
        resolveRect: (width, height) => resolveCrop(width, height, options.crop),
        onRgbaFrame: (image, seconds, duration) => consume(image, seconds, duration),
        onProgress: (seconds, duration, info) =>
          onProgress?.({
            fraction: duration && duration > 0 ? Math.min(1, seconds / duration) : null,
            stage: 'Recognizing items',
            currentTimeSeconds: seconds,
            durationSeconds: duration,
            frames: frameCount,
            items: knownItems,
            decoderInfo: info,
          }),
      });
      durationSeconds = decoded.durationSeconds;
      decoderInfo = decoded.decoderInfo;
    }
  } finally {
    bitmap?.close();
    previewReader?.dispose();
    previewReader = null;
    if (video && source instanceof MediaStream) {
      video.pause();
      video.srcObject = null;
    }
  }

  checkAbort(signal);
  const thumbnailBlob = await cropBlob(firstFrame, 360);
  checkAbort(signal);
  onProgress?.({ fraction: 1, stage: 'Finalizing results', currentTimeSeconds: frameMeta.at(-1)?.timeSeconds ?? 0, durationSeconds, frames: frameCount, items: knownItems, decoderInfo });
  const finalized = await finishRecognition(recognition);
  // TEMPORARY DEBUG (disabled): uncomment the line below to log every final reading, including discarded ones.
  // console.info('[item-scan-debug]', JSON.stringify(finalized.map((r) => ({ row: r.row, col: r.col, icon: r.icon, text: r.text, score: r.iconScore === undefined ? null : Number(r.iconScore.toFixed(4)), margin: r.iconMargin === undefined ? null : Number(r.iconMargin.toFixed(4)), attempts: r.iconAttempts, frame: r.selectedIconFrameIndex, runnerUp: r.iconRunnerUpKey, runnerUpScore: r.iconRunnerUpScore === null || r.iconRunnerUpScore === undefined ? null : Number(r.iconRunnerUpScore.toFixed(4)), ncc: r.iconNcc === undefined ? null : Number(r.iconNcc.toFixed(4)), colorDistance: r.iconColorDistance === undefined ? null : Number(r.iconColorDistance.toFixed(4)), unresolved: r.iconUnresolved, qtyUnresolved: r.quantityUnresolved, kept: passesIconDiscardThreshold(r.iconScore, r.iconMargin) }))));
  const items: ItemDetection[] = [];
  // After a tracking loss the same rows can be read again under new ids; keep the first segment's reading of each icon and quantity.
  const firstSegmentOf = new Map<string, number>();
  for (const result of finalized) {
    if (!passesIconDiscardThreshold(result.iconScore, result.iconMargin)) continue;
    const segment = idSegments.get(result.id) ?? 0;
    const reading = `${result.icon}|${result.text}`;
    const firstSegment = firstSegmentOf.get(reading) ?? segment;
    if (firstSegment !== segment) continue;
    firstSegmentOf.set(reading, segment);
    const sourceFrames = result.selectedIconFrameIndex ?? result.selectedQuantityFrameIndex ?? 0;
    const timeSeconds = sourceFrames / frameRate;
    items.push({ ...detectionFromResult(result, frameRate, await cropBlob(result.selectedIconCrop ?? result.selectedQuantityCrop)), timeSeconds });
  }
  const currencies = await readCurrencies(topBar);
  checkAbort(signal);
  onProgress?.({ fraction: 1, stage: 'Done', currentTimeSeconds: frameMeta.at(-1)?.timeSeconds ?? 0, durationSeconds, frames: frameCount, items: items.length, decoderInfo });
  return { mediaId, mediaName, durationSeconds, frames: frameMeta, items, currencies, ...(thumbnailBlob ? { thumbnailBlob } : {}), ...(decoderInfo ? { decoderInfo } : {}) };
}
