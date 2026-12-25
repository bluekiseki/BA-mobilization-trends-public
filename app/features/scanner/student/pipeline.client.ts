import {
  scanStableFrames,
  scanStableFramesLive,
  detectVideoLayout,
  computeCandidateSignature,
  isDuplicateSignature,
  loadImageData,
  type CandidateSignature,
  type DecoderMode,
  type LiveCaptureState,
  type LiveCandidate,
  type VideoProgressMessages,
} from './pipeline/video';
import { encodeJpeg } from './pipeline/image';
import { locateAnchors } from './pipeline/layout';
import { extractInWorker, extractLiveInWorker, resetLiveLayout } from './extractClient';
import type { ExtractOutput } from './extractProtocol';
import type { CandidateFrame, ExtractionTiming, StudentRecord, StudentResult } from './types';

export interface StudentScanCallbacks {
  onLog: (msg: string, level?: 'info' | 'warn' | 'error') => void;
  onProgress: (step: string, percent: number) => void;
  progressMessages: VideoProgressMessages & {
    analyzingFrame: (current: number, total: number) => string;
    analyzingImage: (current: number, total: number) => string;
  };
  // Fired as soon as each candidate frame finishes, so the caller can update its review table
  // live instead of waiting for the whole video to finish.
  onResult?: (result: StudentResult) => void;
  // Fired once the decoder actually used for the video is known.
  onDecoderMode?: (mode: DecoderMode) => void;
  // Screen-share scan only: what the user should do right now (hold, wait, move on).
  onLiveStatus?: (status: LiveStatus) => void;
}

// Shared shape so the caller can pick a runner (video vs. screenshots) at runtime.
export type BatchScanRunner = (files: File[], database: StudentRecord[], cb: StudentScanCallbacks, signal?: AbortSignal) => Promise<StudentResult[]>;

// Decoded frames sent to the worker but not finished yet. Each full-resolution ImageData is up to
// tens of MB, so the main thread waits (video) or sends JPEG only (live) beyond this many.
const MAX_FRAMES_IN_FLIGHT = 2;

const formatTiming = (timing: ExtractionTiming | null): string =>
  timing
    ? ` (${Math.round(timing.totalMs)}ms: layout ${Math.round(timing.layoutMs)}, prepare ${Math.round(timing.prepareMs)}, ocr ${Math.round(timing.ocrMs)}, equipment ${Math.round(timing.equipmentMs)}, matching ${Math.round(timing.matchingMs)})`
    : '';

const describeResult = (label: string, result: StudentResult, timing: ExtractionTiming | null) =>
  `${label}: ${result.student ? `recognized ${result.student.name}` : `no confident match (${result.candidates} candidates)`}${formatTiming(timing)}`;

// Scan stable frames (0-40%), detect layout (40-43%), then deduplicate and extract (43-100%).
// Keep the last frame of each duplicate run and reuse its decoded image for extraction.
// Extraction runs in the worker while the next candidates are decoded and deduplicated here.
export async function processVideo(file: File, database: StudentRecord[], cb: StudentScanCallbacks, signal?: AbortSignal): Promise<StudentResult[]> {
  cb.onLog('Scanning video for stable frames…');
  const rawCandidates = await scanStableFrames(file, (fraction, detail) => cb.onProgress(detail, fraction * 40), cb.progressMessages, signal, cb.onDecoderMode);
  cb.onLog(`Found ${rawCandidates.length} candidate frames`);

  cb.onLog('Detecting layout…');
  const layout = await detectVideoLayout(rawCandidates, (fraction, detail) => cb.onProgress(detail, 40 + fraction * 3), cb.progressMessages);
  cb.onLog(layout ? `Voted layout (${layout.votes} votes)` : 'No stable layout found — falling back to per-frame detection');

  const results: StudentResult[] = [];
  let rejected = 0;
  let kept = 0;
  const inFlight: Promise<void>[] = [];

  type Pending = { candidate: CandidateFrame; image: ImageData; signature: CandidateSignature; rawIndex: number };
  let pending: Pending | null = null;

  const flushPending = async () => {
    if (!pending) return;
    kept += 1;
    const label = `Frame ${pending.rawIndex + 1}/${rawCandidates.length}`;
    if (inFlight.length >= MAX_FRAMES_IN_FLIGHT) await inFlight.shift();
    // The worker answers in order, so results keep their frame order.
    inFlight.push(
      extractInWorker(pending.candidate, pending.image, database, layout).then(
        ({ result, timing }) => {
          if (!result) return;
          results.push(result);
          cb.onResult?.(result);
          cb.onLog(describeResult(label, result, timing));
        },
        (error: unknown) => cb.onLog(`${label}: ${error instanceof Error ? error.message : String(error)}`, 'warn'),
      ),
    );
  };

  for (let i = 0; i < rawCandidates.length; i += 1) {
    if (signal?.aborted) throw new DOMException('Scan cancelled', 'AbortError');
    const candidate = rawCandidates[i];
    const image = await loadImageData(candidate.blob);
    const anchors = layout?.anchors ?? locateAnchors(image);
    // A motionless loading/title frame is stable too but not a student page — when layout voting
    // falls back to per-frame detection, exclude such frames here instead of aborting the run.
    if (!anchors) {
      rejected += 1;
      cb.onProgress(cb.progressMessages.deduplicateRejected(rejected, i + 1, rawCandidates.length), 43 + ((i + 1) / rawCandidates.length) * 57);
      continue;
    }
    const signature = computeCandidateSignature(image, anchors);
    if (!pending || !isDuplicateSignature(pending.signature, signature)) await flushPending();
    pending = { candidate, image, signature, rawIndex: i };
    cb.onProgress(cb.progressMessages.deduplicate(i + 1, rawCandidates.length), 43 + ((i + 1) / rawCandidates.length) * 57);
  }
  await flushPending();
  await Promise.all(inFlight);

  cb.onLog(`${kept} unique student frames after dedup${layout ? ` (voted layout, ${layout.votes} votes)` : ' (per-frame layout)'}`);
  return results;
}

// Screenshot scan: no frame extraction / dedup / layout voting — each file is fed straight
// to the worker with per-frame layout detection (layout = null), which decodes it there. One bad
// screenshot (e.g. not a profile screen) is logged as a warning and skipped, not fatal to the batch;
// mergeReviewRow on the caller side deduplicates the same student across multiple shots.
export const processImages: BatchScanRunner = async (files, database, cb, signal) => {
  const results: StudentResult[] = [];
  for (let i = 0; i < files.length; i += 1) {
    if (signal?.aborted) throw new DOMException('Scan cancelled', 'AbortError');
    cb.onProgress(cb.progressMessages.analyzingImage(i + 1, files.length), (i / files.length) * 100);
    const candidate: CandidateFrame = { frameIndex: i, time: i, blob: files[i] };
    const label = `Screenshot ${i + 1}/${files.length}`;
    try {
      const { result, timing } = await extractInWorker(candidate, null, database, null);
      if (!result) continue;
      results.push(result);
      cb.onResult?.(result);
      cb.onLog(describeResult(label, result, timing));
    } catch (error) {
      cb.onLog(`${label}: ${error instanceof Error ? error.message : String(error)}`, 'warn');
    }
  }
  cb.onProgress(cb.progressMessages.analyzingImage(files.length, files.length), 100);
  return results;
};

// Adapts processVideo (single file) to the BatchScanRunner shape.
export const processVideoBatch: BatchScanRunner = (files, database, cb, signal) => processVideo(files[0], database, cb, signal);

// What became of one captured screen.
export type LiveOutcome = { kind: 'recognized'; name: string } | { kind: 'unmatched' } | { kind: 'notStudent' };
// A captured screen in the recognition queue, shown as a thumbnail so the user sees the capture
// happened and can swipe on without waiting for recognition.
export interface LiveCapture {
  id: number;
  // Small JPEG data URL taken at capture time.
  url: string;
  state: 'queued' | 'recognizing' | 'done';
  outcome: LiveOutcome | null;
}
export interface LiveStatus {
  capture: LiveCaptureState;
  // Newest first, at most LIVE_CAPTURE_STRIP.
  captures: LiveCapture[];
  // Captures sent for recognition and not finished yet (the strip may not show them all).
  pending: number;
  // Frame size of the shared screen, once known.
  size: { width: number; height: number } | null;
}

// How long the screen must stay still before it is captured. A badge/icon can render a frame or
// two after the rest of the card; the video path's motion check was validated to catch every
// hold within 150ms, so this matches that.
const LIVE_HOLD_SEC = 0.15;
const LIVE_CAPTURE_STRIP = 6;

// Screen-share scan: each held screen is captured here and recognized in the worker (which also
// keeps the live layout), so capture never waits for OCR. `signal` ends the capture (not an
// error); frames already sent are still recognized before this resolves.
export async function processLiveStream(stream: MediaStream, database: StudentRecord[], cb: StudentScanCallbacks, signal: AbortSignal): Promise<StudentResult[]> {
  const results: StudentResult[] = [];
  const inFlight = new Set<Promise<void>>();
  let capture: LiveCaptureState = 'idle';
  let captures: LiveCapture[] = [];
  let size: LiveStatus['size'] = null;
  const publish = () => {
    // The worker handles frames in order, so the oldest unfinished capture is the one in progress.
    const oldestPending = captures.findLast((entry) => entry.state !== 'done');
    captures = captures.map((entry) => (entry.state === 'done' ? entry : { ...entry, state: entry === oldestPending ? 'recognizing' : 'queued' }));
    cb.onLiveStatus?.({ capture, captures, pending: inFlight.size, size });
  };
  let skipped = 0;

  const finish = (label: string, output: ExtractOutput): LiveOutcome => {
    if (output.votedLayout) cb.onLog(`Voted layout (${output.votedLayout} votes)`);
    const { result } = output;
    if (!result) {
      skipped += 1;
      return { kind: 'notStudent' };
    }
    results.push(result);
    cb.onResult?.(result);
    cb.onLog(describeResult(label, result, output.timing));
    return result.student ? { kind: 'recognized', name: result.student.name } : { kind: 'unmatched' };
  };

  // Frames must reach the worker in capture order (it reports results in that order and keeps
  // the live layout), so each post waits for the previous one even when a JPEG is encoded first.
  let posted: Promise<void> = Promise.resolve();

  const recognize = ({ frameIndex, time, image, thumbnail }: LiveCandidate) => {
    const id = frameIndex;
    const label = `Capture ${id}`;
    captures = [{ id, url: thumbnail, state: 'queued' as const, outcome: null }, ...captures].slice(0, LIVE_CAPTURE_STRIP);
    // Past the limit the pixels are not kept around: only a JPEG goes over, decoded when its turn comes.
    const sendPixels = inFlight.size < MAX_FRAMES_IN_FLIGHT;
    let markPosted = () => {};
    const previous = posted;
    posted = new Promise<void>((resolve) => {
      markPosted = resolve;
    });
    const task: Promise<void> = previous
      .then(async () => {
        let request: Promise<ExtractOutput>;
        try {
          request = extractLiveInWorker(frameIndex, time, sendPixels ? image : null, sendPixels ? null : await encodeJpeg(image), database);
        } finally {
          markPosted();
        }
        return request;
      })
      .then(
        (output) => finish(label, output),
        (error: unknown): LiveOutcome => {
          cb.onLog(`${label}: ${error instanceof Error ? error.message : String(error)}`, 'warn');
          return { kind: 'unmatched' };
        },
      )
      .then((outcome) => {
        inFlight.delete(task);
        captures = captures.map((entry) => (entry.id === id ? { ...entry, state: 'done', outcome } : entry));
        publish();
      });
    inFlight.add(task);
    publish();
  };

  await resetLiveLayout();
  cb.onLog('Screen share scan started');
  publish();
  try {
    await scanStableFramesLive(
      stream,
      {
        holdSec: LIVE_HOLD_SEC,
        onCandidate: recognize,
        onState: (state) => {
          capture = state;
          publish();
        },
        onSize: (width, height) => {
          size = { width, height };
          cb.onLog(`Capture size ${width}x${height}`);
          publish();
        },
      },
      signal,
    );
  } finally {
    await Promise.all(inFlight);
  }
  cb.onLog(`Screen share scan finished: ${results.length} recognized, ${skipped} non-student frames skipped`);
  return results;
}
