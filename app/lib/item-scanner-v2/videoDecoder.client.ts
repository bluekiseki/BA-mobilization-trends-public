import { ALL_FORMATS, BlobSource, CanvasSink, EncodedPacketSink, Input, VideoSampleSink, type VideoSample } from 'mediabunny';
import { describeUserAgent } from '~/features/account/logic/userAgent';
import { LibAVDecodeSession } from '~/features/scanner/video/libavDecodeSession';
import { MAX_VIDEO_DURATION_SECONDS } from '~/features/scanner/video/errors';
import type { ItemDecoderInfo } from './decoderInfo';
import type { RgbaImage } from './gridDetector';

const MAX_DECODE_DIMENSION = 2560;
const SEEK_TIMEOUT_MS = 15_000;

interface DecodeOptions {
  frameRate: number;
  maxDurationSeconds?: number;
  signal?: AbortSignal;
  onProgress: (timeSeconds: number, durationSeconds: number | undefined, decoderInfo: ItemDecoderInfo) => void;
  onAttempt: (decoderInfo: ItemDecoderInfo) => Promise<void>;
  onFrame: (source: CanvasImageSource, width: number, height: number, timeSeconds: number, durationSeconds: number) => void;
  /** Resolves the crop rectangle for a frame size; enables reading RGBA straight from WebCodecs frames. */
  resolveRect?: (width: number, height: number) => { x: number; y: number; w: number; h: number };
  onRgbaFrame?: (image: RgbaImage, timeSeconds: number, durationSeconds: number) => void;
}

// Safari ignores the RGBA conversion request in VideoFrame.copyTo and returns the native NV12 layout instead.
const isSafari = typeof navigator !== 'undefined' && describeUserAgent(navigator.userAgent)?.startsWith('Safari') === true;

/** Converts the cropped region of an NV12 frame to tightly packed RGBA on the CPU. */
async function readNv12(sample: VideoSample, rect: { x: number; y: number; w: number; h: number }): Promise<RgbaImage | null> {
  if (sample.format !== 'NV12') return null;
  try {
    const buffer = new Uint8Array(sample.allocationSize());
    const [luma, chroma] = await sample.copyTo(buffer);
    if (!luma || !chroma) return null;
    const { x, y, w, h } = rect;
    const lumaEnd = luma.offset + luma.stride * (sample.codedHeight - 1) + sample.codedWidth;
    const chromaEnd = chroma.offset + chroma.stride * (Math.ceil(sample.codedHeight / 2) - 1) + Math.ceil(sample.codedWidth / 2) * 2;
    if (lumaEnd > buffer.length || chromaEnd > buffer.length) return null;
    const { matrix, fullRange } = sample.colorSpace;
    const bt601 = matrix === 'smpte170m' || matrix === 'bt470bg' || (matrix == null && sample.codedHeight < 720);
    const [rv, gu, gv, bu] = bt601 ? [1.402, 0.344136, 0.714136, 1.772] : [1.5748, 0.1873, 0.4681, 1.8556];
    const yScale = fullRange ? 1 : 255 / 219;
    const yBias = fullRange ? 0 : 16;
    const cScale = fullRange ? 1 : 255 / 224;
    const data = new Uint8ClampedArray(w * h * 4);
    let out = 0;
    for (let row = 0; row < h; row++) {
      const lumaRow = luma.offset + (y + row) * luma.stride;
      const chromaRow = chroma.offset + ((y + row) >> 1) * chroma.stride;
      for (let column = 0; column < w; column++) {
        const px = x + column;
        const lumaValue = (buffer[lumaRow + px] - yBias) * yScale;
        const chromaIndex = chromaRow + (px >> 1) * 2;
        const cb = (buffer[chromaIndex] - 128) * cScale;
        const cr = (buffer[chromaIndex + 1] - 128) * cScale;
        data[out++] = lumaValue + rv * cr;
        data[out++] = lumaValue - gu * cb - gv * cr;
        data[out++] = lumaValue + bu * cb;
        data[out++] = 255;
      }
    }
    return { data, width: w, height: h };
  } catch (error) {
    console.warn('NV12 read from WebCodecs failed; falling back to canvas.', error);
    return null;
  }
}

/** Reads cropped RGBA pixels directly from a decoded frame, skipping any canvas. Returns null when unsupported. */
async function readRgba(sample: VideoSample, options: DecodeOptions): Promise<RgbaImage | null> {
  if (!options.resolveRect || sample.rotation !== 0 || sample.flip) return null;
  if (sample.displayWidth !== sample.codedWidth || sample.displayHeight !== sample.codedHeight) return null;
  const { x, y, w, h } = options.resolveRect(sample.displayWidth, sample.displayHeight);
  if (isSafari) return readNv12(sample, { x, y, w, h });
  const copyOptions = { format: 'RGBA' as const, rect: { x, y, width: w, height: h } };
  try {
    const buffer = new Uint8ClampedArray(sample.allocationSize(copyOptions));
    const layout = await sample.copyTo(buffer, copyOptions);
    const plane = layout[0];
    if (layout.length !== 1 || !plane) {
      console.warn('Direct RGBA read returned an unexpected layout; falling back to canvas.', layout);
      return null;
    }
    const rowBytes = w * 4;
    if (plane.stride < rowBytes || plane.offset + plane.stride * (h - 1) + rowBytes > buffer.length) {
      console.warn('Direct RGBA read returned an inconsistent plane; falling back to canvas.', { plane, w, h, length: buffer.length });
      return null;
    }
    if (plane.offset === 0 && plane.stride === rowBytes && buffer.length === rowBytes * h) return { data: buffer, width: w, height: h };
    // Some browsers pad rows; repack into tightly packed RGBA.
    const data = new Uint8ClampedArray(rowBytes * h);
    for (let row = 0; row < h; row++) {
      const start = plane.offset + row * plane.stride;
      data.set(buffer.subarray(start, start + rowBytes), row * rowBytes);
    }
    return { data, width: w, height: h };
  } catch (error) {
    console.warn('Direct RGBA read from WebCodecs failed; falling back to canvas.', error);
    return null;
  }
}

export class RecognitionFailureError extends Error {
  constructor(readonly original: unknown) {
    super('Item recognition failed while decoding a video frame.');
  }
}

function checkCancelled(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DOMException('Scan cancelled.', 'AbortError');
}

function isAbort(error: unknown, signal?: AbortSignal): boolean {
  return signal?.aborted || (error instanceof DOMException && error.name === 'AbortError');
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function decodeWebCodecs(file: Blob, options: DecodeOptions): Promise<{ durationSeconds: number; decoderInfo: ItemDecoderInfo }> {
  if (typeof VideoDecoder === 'undefined') throw new Error('WebCodecs VideoDecoder is unavailable.');
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) throw new Error('No video track was found.');
    const duration = (await track.getDurationFromMetadata()) ?? (await track.computeDuration());
    if (!Number.isFinite(duration) || duration <= 0) throw new Error('Video duration is unavailable.');
    if (duration > MAX_VIDEO_DURATION_SECONDS) throw new Error(`Video exceeds ${MAX_VIDEO_DURATION_SECONDS} seconds.`);
    if (!(await track.canDecode())) throw new Error('WebCodecs cannot decode this video.');
    const width = await track.getDisplayWidth();
    const height = await track.getDisplayHeight();
    const scale = Math.min(1, MAX_DECODE_DIMENSION / Math.max(width, height));
    const end = Math.min(duration, options.maxDurationSeconds ?? duration);
    const info: ItemDecoderInfo = { kind: 'webcodecs' };
    await options.onAttempt(info);
    let nextSample = 0;
    let samples = 0;
    const emit = (seconds: number, frame: () => void) => {
      nextSample = seconds + 1 / options.frameRate;
      try {
        frame();
      } catch (error) {
        throw new RecognitionFailureError(error);
      }
      samples++;
      options.onProgress(seconds, duration, info);
    };
    // Rotated or flipped tracks (e.g. portrait phone recordings stored sideways) need the canvas sink, which applies the transform.
    const transformed = (await track.getRotation()) !== 0 || (await track.getFlip());
    if (scale < 1 || transformed) {
      // Downscaling needs the canvas sink's resize support; rotation and flip are applied by the sink itself.
      const sink = new CanvasSink(track, { poolSize: 2, ...(scale < 1 ? { width: Math.round(width * scale), height: Math.round(height * scale) } : {}) });
      for await (const frame of sink.canvases(0, end)) {
        checkCancelled(options.signal);
        if (frame.timestamp + 1e-7 < nextSample) continue;
        emit(frame.timestamp, () => options.onFrame(frame.canvas, frame.canvas.width, frame.canvas.height, frame.timestamp, duration));
      }
    } else {
      const sink = new VideoSampleSink(track);
      let rgbaSupported = Boolean(options.onRgbaFrame);
      for await (const sample of sink.samples(0, end)) {
        try {
          checkCancelled(options.signal);
          if (sample.timestamp + 1e-7 < nextSample) continue;
          const image = rgbaSupported ? await readRgba(sample, options) : null;
          if (image && options.onRgbaFrame) {
            emit(sample.timestamp, () => options.onRgbaFrame?.(image, sample.timestamp, duration));
            continue;
          }
          rgbaSupported = false;
          const videoFrame = sample.toVideoFrame();
          try {
            emit(sample.timestamp, () => options.onFrame(videoFrame, sample.displayWidth, sample.displayHeight, sample.timestamp, duration));
          } finally {
            videoFrame.close();
          }
        } finally {
          sample.close();
        }
      }
    }
    if (samples === 0) throw new Error('WebCodecs produced no sampled frames.');
    return { durationSeconds: duration, decoderInfo: info };
  } finally {
    input.dispose();
  }
}

interface VideoMetadata {
  duration: number;
  width: number;
  height: number;
  keyframes: number[];
}

async function readVideoMetadata(file: Blob, signal?: AbortSignal): Promise<VideoMetadata> {
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) throw new Error('No video track was found.');
    const duration = (await track.getDurationFromMetadata()) ?? (await track.computeDuration());
    if (!Number.isFinite(duration) || duration <= 0) throw new Error('Video duration is unavailable.');
    if (duration > MAX_VIDEO_DURATION_SECONDS) throw new Error(`Video exceeds ${MAX_VIDEO_DURATION_SECONDS} seconds.`);
    const sink = new EncodedPacketSink(track);
    const keyframes: number[] = [];
    let packet = await sink.getFirstKeyPacket({ metadataOnly: true });
    let previous = -1;
    while (packet && packet.timestamp < duration && keyframes.length < 20_000) {
      checkCancelled(signal);
      if (packet.timestamp <= previous) break;
      keyframes.push(packet.timestamp);
      previous = packet.timestamp;
      packet = await sink.getNextKeyPacket(packet, { metadataOnly: true });
    }
    return { duration, width: await track.getDisplayWidth(), height: await track.getDisplayHeight(), keyframes };
  } finally {
    input.dispose();
  }
}

export function decoderWorkerLimit(metadata: VideoMetadata): number {
  const hardware = typeof navigator === 'undefined' ? 1 : Math.max(1, navigator.hardwareConcurrency || 1);
  const memoryGb = typeof navigator === 'undefined' ? 2 : 'deviceMemory' in navigator ? Number(navigator.deviceMemory) || 2 : 2;
  const frameMiB = (metadata.width * metadata.height * 4) / (1024 * 1024);
  const perWorkerMiB = frameMiB * 3 + 36;
  const memoryWorkers = Math.max(1, Math.floor((memoryGb * 1024 * 0.2) / perWorkerMiB));
  return Math.max(1, Math.min(8, hardware, memoryWorkers, metadata.keyframes.length));
}

export function createKeyframeRanges(keyframes: number[], duration: number, workerCount: number): Array<{ startSeconds: number; endSeconds?: number }> {
  if (workerCount <= 1) return [{ startSeconds: 0 }];
  const starts = [0];
  for (let index = 1; index < workerCount; index++) {
    const keyIndex = Math.floor((index * keyframes.length) / workerCount);
    const start = keyframes[keyIndex];
    if (start !== undefined && start > starts[starts.length - 1] && start < duration) starts.push(start);
  }
  return starts.map((startSeconds, index) => ({ startSeconds, ...(starts[index + 1] === undefined ? {} : { endSeconds: starts[index + 1] }) }));
}

async function openSessions(file: Blob, ranges: Array<{ startSeconds: number; endSeconds?: number }>, signal?: AbortSignal): Promise<LibAVDecodeSession[]> {
  const opened = await Promise.allSettled(
    ranges.map((range) =>
      LibAVDecodeSession.open(file, MAX_DECODE_DIMENSION, {
        copyoutFrame: 'video',
        signal,
        range,
        maxQueuedBytes: 64 * 1024 * 1024,
        minQueuedFrames: 1,
        maxQueuedFrames: 2,
        maxConvertedAhead: 1,
      }),
    ),
  );
  const sessions = opened.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : []));
  const failure = opened.find((result): result is PromiseRejectedResult => result.status === 'rejected');
  if (failure) {
    for (const session of sessions) session.dispose();
    throw failure.reason;
  }
  return sessions;
}

async function decodeSessions(sessions: LibAVDecodeSession[], duration: number, options: DecodeOptions): Promise<void> {
  const info: ItemDecoderInfo = { kind: 'wasm', threads: sessions.length };
  const end = Math.min(duration, options.maxDurationSeconds ?? duration);
  let nextSample = 0;
  let samples = 0;
  for (const session of sessions) {
    for await (const frame of session.frames()) {
      checkCancelled(options.signal);
      try {
        if (frame.timestamp >= end) break;
        if (frame.timestamp + 1e-7 >= nextSample) {
          try {
            options.onFrame(frame.bitmap, frame.bitmap.width, frame.bitmap.height, frame.timestamp, duration);
          } catch (error) {
            throw new RecognitionFailureError(error);
          }
          samples++;
          nextSample = frame.timestamp + 1 / options.frameRate;
          options.onProgress(frame.timestamp, duration, info);
        }
      } finally {
        frame.bitmap.close();
      }
    }
  }
  if (samples === 0) throw new Error('WASM decoder produced no sampled frames.');
}

async function decodeWasm(file: Blob, options: DecodeOptions): Promise<{ durationSeconds: number; decoderInfo: ItemDecoderInfo }> {
  checkCancelled(options.signal);
  const metadata = await readVideoMetadata(file, options.signal);
  const duration = Math.min(metadata.duration, options.maxDurationSeconds ?? metadata.duration);
  const workerCount = decoderWorkerLimit(metadata);
  const ranges = createKeyframeRanges(metadata.keyframes, duration, workerCount);
  let sessions: LibAVDecodeSession[] = [];
  let info: ItemDecoderInfo = { kind: 'wasm', threads: ranges.length };
  try {
    try {
      sessions = await openSessions(file, ranges, options.signal);
    } catch (error) {
      if (ranges.length <= 1 || isAbort(error, options.signal)) throw error;
      info = { kind: 'wasm', threads: 1 };
      sessions = await openSessions(file, [{ startSeconds: 0 }], options.signal);
    }
    await options.onAttempt(info);
    try {
      await decodeSessions(sessions, metadata.duration, options);
    } catch (error) {
      if (sessions.length <= 1 || isAbort(error, options.signal) || error instanceof RecognitionFailureError) throw error;
      for (const session of sessions) session.dispose();
      sessions = await openSessions(file, [{ startSeconds: 0 }], options.signal);
      info = { kind: 'wasm', threads: 1 };
      await options.onAttempt(info);
      await decodeSessions(sessions, metadata.duration, options);
    }
    return { durationSeconds: metadata.duration, decoderInfo: info };
  } finally {
    for (const session of sessions) session.dispose();
  }
}

function waitForVideoEvent(video: HTMLVideoElement, eventName: 'loadedmetadata' | 'seeked', signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => finish(new Error(`Timed out waiting for video ${eventName}.`)), SEEK_TIMEOUT_MS);
    const cleanup = (): void => {
      window.clearTimeout(timer);
      video.removeEventListener(eventName, ready);
      video.removeEventListener('error', failed);
      signal?.removeEventListener('abort', aborted);
    };
    const finish = (error?: Error): void => {
      cleanup();
      if (error) reject(error);
      else resolve();
    };
    const ready = (): void => finish();
    const failed = (): void => finish(new Error(video.error?.message ?? 'The video cannot be decoded.'));
    const aborted = (): void => finish(new DOMException('Scan cancelled.', 'AbortError'));
    video.addEventListener(eventName, ready, { once: true });
    video.addEventListener('error', failed, { once: true });
    signal?.addEventListener('abort', aborted, { once: true });
    if (signal?.aborted) aborted();
  });
}

async function seek(video: HTMLVideoElement, seconds: number, signal?: AbortSignal): Promise<void> {
  checkCancelled(signal);
  if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && Math.abs(video.currentTime - seconds) < 0.001) return;
  const seeked = waitForVideoEvent(video, 'seeked', signal);
  video.currentTime = seconds;
  await seeked;
}

async function decodeVideoElement(file: Blob, options: DecodeOptions): Promise<{ durationSeconds: number; decoderInfo: ItemDecoderInfo }> {
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.preload = 'metadata';
  video.muted = true;
  video.playsInline = true;
  video.src = url;
  try {
    await waitForVideoEvent(video, 'loadedmetadata', options.signal);
    const videoDuration = video.duration;
    if (!Number.isFinite(videoDuration) || videoDuration <= 0) throw new Error('Video duration is unavailable.');
    if (videoDuration > MAX_VIDEO_DURATION_SECONDS) throw new Error(`Video exceeds ${MAX_VIDEO_DURATION_SECONDS} seconds.`);
    const end = Math.min(videoDuration, options.maxDurationSeconds ?? videoDuration);
    const interval = 1 / options.frameRate;
    const info: ItemDecoderInfo = { kind: 'video-element' };
    await options.onAttempt(info);
    for (let seconds = 0; seconds < end; seconds += interval) {
      checkCancelled(options.signal);
      await seek(video, seconds, options.signal);
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      try {
        options.onFrame(video, video.videoWidth, video.videoHeight, seconds, videoDuration);
      } catch (error) {
        throw new RecognitionFailureError(error);
      }
      options.onProgress(seconds, videoDuration, info);
    }
    return { durationSeconds: videoDuration, decoderInfo: info };
  } finally {
    video.pause();
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
}

export async function decodeVideoWithFallback(file: Blob, options: DecodeOptions): Promise<{ durationSeconds: number; decoderInfo: ItemDecoderInfo }> {
  const attempts: Array<{ info: ItemDecoderInfo; run: () => Promise<{ durationSeconds: number; decoderInfo: ItemDecoderInfo }> }> = [
    { info: { kind: 'webcodecs' }, run: () => decodeWebCodecs(file, options) },
    { info: { kind: 'wasm', threads: 1 }, run: () => decodeWasm(file, options) },
    { info: { kind: 'video-element' }, run: () => decodeVideoElement(file, options) },
  ];
  const failures: string[] = [];
  for (const attempt of attempts) {
    checkCancelled(options.signal);
    try {
      return await attempt.run();
    } catch (error) {
      if (isAbort(error, options.signal)) throw new DOMException('Scan cancelled.', 'AbortError');
      if (error instanceof RecognitionFailureError) throw error.original;
      console.warn(`Video decoder "${attempt.info.kind}" failed; trying the next one.`, error);
      failures.push(`${attempt.info.kind}: ${describe(error)}`);
    }
  }
  throw new AggregateError(
    failures.map((message) => new Error(message)),
    `Video decode failed: ${failures.join(' | ')}`,
  );
}
