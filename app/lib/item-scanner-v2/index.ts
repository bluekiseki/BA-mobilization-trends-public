import { VideoTracks } from './videoTracks.ts';
import { createBrowserRecognition, createGpuQuantityBatch } from './videoBrowserModels.ts';
import type { RgbaImage } from './gridDetector.ts';
import { decodeVideoWithFallback, RecognitionFailureError } from './videoDecoder.client';
import type { ItemDecoderInfo } from './decoderInfo';
import { passesIconDiscardThreshold } from './recognitionPolicy';
import type { VideoRecognitionResult } from './videoRecognition';
import { buildLiveOverlay, quantityValue, type LiveOverlay } from './liveOverlay';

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
export interface ItemScanOutput {
  mediaId: string;
  mediaName: string;
  thumbnailBlob?: Blob;
  durationSeconds?: number;
  frames: Array<{ timeSeconds: number; width: number; height: number; itemCount: number }>;
  items: ItemDetection[];
  decoderInfo?: ItemDecoderInfo;
}

const DEFAULT_FRAME_RATE = 10;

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
    uncertain: result.iconUnresolved || result.quantityUnresolved,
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

function rgbaFrom(source: CanvasImageSource, width: number, height: number, crop?: ScanRect): RgbaImage {
  const canvas = document.createElement('canvas');
  const { x, y, w, h } = resolveCrop(width, height, crop);
  canvas.width = w;
  canvas.height = h;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Canvas is unavailable for item recognition.');
  context.drawImage(source, x, y, w, h, 0, 0, w, h);
  return { data: context.getImageData(0, 0, w, h).data, width: w, height: h };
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
  const frameMeta: ItemScanOutput['frames'] = [];
  let frameCount = 0;
  let knownItems = 0;
  let firstFrame: RgbaImage | undefined;
  let lastLiveItemsAt = 0;
  let decoderInfo: ItemDecoderInfo | undefined;
  let firstVideoAttempt = true;

  const beginAttempt = async (info: ItemDecoderInfo): Promise<void> => {
    decoderInfo = info;
    if (firstVideoAttempt) firstVideoAttempt = false;
    else recognition = await createBrowserRecognition();
    tracks = new VideoTracks();
    frameMeta.length = 0;
    frameCount = 0;
    knownItems = 0;
    firstFrame = undefined;
    onProgress?.({ fraction: 0, stage: 'Video decoder selected', frames: 0, items: 0, decoderInfo: info });
  };

  const consume = (image: RgbaImage, seconds: number, duration?: number): void => {
    checkAbort(signal);
    if (!firstFrame) {
      firstFrame = { data: image.data.slice(), width: image.width, height: image.height };
    }
    const observations = tracks.push(image, Math.round(seconds * frameRate)).observations;
    recognition.push(image, Math.round(seconds * frameRate), observations);
    if (onLiveItems && performance.now() - lastLiveItemsAt >= 200) {
      lastLiveItemsAt = performance.now();
      const liveItems: ItemDetection[] = [];
      const seenIcons = new Set<string>();
      const snapshot = recognition.snapshot();
      const recent = [...snapshot].sort((a, b) => {
        const recentA = Math.max(...a.sourceFrameIndices, -1);
        const recentB = Math.max(...b.sourceFrameIndices, -1);
        return recentB - recentA || b.id - a.id;
      });
      for (let index = 0; index < recent.length && liveItems.length < 24; index++) {
        const result = recent[index];
        if (!passesIconDiscardThreshold(result.iconScore) || !result.icon || seenIcons.has(result.icon)) continue;
        seenIcons.add(result.icon);
        liveItems.push(detectionFromResult(result, frameRate, null));
      }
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
      onProgress?.({ fraction: null, stage: 'Live video element', frames: 0, items: 0, decoderInfo });
      video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      video.srcObject = source;
      await video.play();
      const started = performance.now();
      let nextAt = started;
      while (source.active && (!options.maxDurationSeconds || (performance.now() - started) / 1000 < options.maxDurationSeconds)) {
        checkAbort(signal);
        const now = performance.now();
        if (now >= nextAt && video.videoWidth > 0) {
          const elapsed = (now - started) / 1000;
          consume(rgbaFrom(video, video.videoWidth, video.videoHeight, options.crop), elapsed);
          nextAt = now + 1000 / frameRate;
        }
        await new Promise<void>((resolve) => window.setTimeout(resolve, 40));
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
  const items: ItemDetection[] = [];
  for (const result of finalized) {
    if (!passesIconDiscardThreshold(result.iconScore)) continue;
    const sourceFrames = result.selectedIconFrameIndex ?? result.selectedQuantityFrameIndex ?? 0;
    const timeSeconds = sourceFrames / frameRate;
    items.push({ ...detectionFromResult(result, frameRate, await cropBlob(result.selectedIconCrop ?? result.selectedQuantityCrop)), timeSeconds });
  }
  onProgress?.({ fraction: 1, stage: 'Done', currentTimeSeconds: frameMeta.at(-1)?.timeSeconds ?? 0, durationSeconds, frames: frameCount, items: items.length, decoderInfo });
  return { mediaId, mediaName, durationSeconds, frames: frameMeta, items, ...(thumbnailBlob ? { thumbnailBlob } : {}), ...(decoderInfo ? { decoderInfo } : {}) };
}
