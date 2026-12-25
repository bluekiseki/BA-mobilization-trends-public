// Runs model loading and per-frame student extraction off the main thread, so screen capture,
// video decoding and the page stay responsive while OCR and image analysis run.
import { loadAllModels } from './modelLoader.client';
import { extractStudentFromImage, LayoutNotFoundError } from './pipeline/extract';
import { encodeJpeg, loadImageData } from './pipeline/image';
import { locateAnchors, voteFixedLayout } from './pipeline/layout';
import { loadReferencePortrait } from './portraitLoader';
import { createSerialQueue, toErrorEnvelope } from '../core/workerRpc';
import type { ExtractOutput, ExtractRequest, ExtractResponse, FramePayload } from './extractProtocol';
import type { CandidateFrame, ExtractionTiming, FixedLayout, StudentRecord } from './types';

// Layout is voted from the first few student pages seen, then locked until the capture size changes.
const LIVE_LAYOUT_MIN_SAMPLES = 3;
const LIVE_LAYOUT_MAX_SAMPLES = 5;

let database: StudentRecord[] = [];
const live: { layout: FixedLayout | null; width: number; height: number; samples: ImageData[] } = { layout: null, width: 0, height: 0, samples: [] };

const post = (message: ExtractResponse) => self.postMessage(message);

const decode = async (frame: FramePayload): Promise<{ image: ImageData; candidate: CandidateFrame }> => {
  if (frame.pixels) {
    const image = new ImageData(frame.pixels.data, frame.pixels.width, frame.pixels.height);
    return { image, candidate: { frameIndex: frame.frameIndex, time: frame.time, blob: frame.blob ?? (await encodeJpeg(image)) } };
  }
  if (!frame.blob) throw new Error('Frame has neither pixels nor JPEG');
  return { image: await loadImageData(frame.blob), candidate: { frameIndex: frame.frameIndex, time: frame.time, blob: frame.blob } };
};

const extract = async (image: ImageData, candidate: CandidateFrame, layout: FixedLayout | null): Promise<ExtractOutput> => {
  let timing: ExtractionTiming | null = null;
  const result = await extractStudentFromImage(
    image,
    candidate,
    database,
    layout,
    (value) => {
      timing = value;
    },
    loadReferencePortrait,
  );
  // An object URL made here belongs to the worker; the main thread makes its own from the blob.
  URL.revokeObjectURL(result.previewUrl);
  result.previewUrl = '';
  return { result, timing, blob: candidate.blob };
};

const extractLive = async (frame: FramePayload): Promise<ExtractOutput> => {
  const { image, candidate } = await decode(frame);
  if (live.layout && (image.width !== live.width || image.height !== live.height)) {
    live.layout = null;
    live.samples = [];
  }
  // With a locked layout extraction no longer looks for the UI, so check here that the held frame
  // is a student profile page (not another window or menu). Without one, extraction's own
  // detection does this and throws LayoutNotFoundError.
  if (live.layout && !locateAnchors(image)) return { result: null, timing: null, blob: candidate.blob };
  try {
    const output = await extract(image, candidate, live.layout);
    if (!live.layout) {
      live.samples = [...live.samples, image].slice(-LIVE_LAYOUT_MAX_SAMPLES);
      if (live.samples.length >= LIVE_LAYOUT_MIN_SAMPLES) {
        live.layout = voteFixedLayout(live.samples, LIVE_LAYOUT_MIN_SAMPLES);
        if (live.layout) {
          live.width = image.width;
          live.height = image.height;
          live.samples = [];
          output.votedLayout = live.layout.votes;
        }
      }
    }
    return output;
  } catch (error) {
    if (error instanceof LayoutNotFoundError) return { result: null, timing: null, blob: candidate.blob };
    throw error;
  }
};

const handle = async (request: ExtractRequest): Promise<ExtractOutput | null> => {
  switch (request.action) {
    case 'load':
      await loadAllModels(
        (step, percent) => post({ id: request.id, event: 'progress', step, percent }),
        (message) => post({ id: request.id, event: 'log', message }),
        request.messages,
      );
      return null;
    case 'database':
      database = request.database;
      return null;
    case 'extract': {
      const { image, candidate } = await decode(request.frame);
      return extract(image, candidate, request.layout);
    }
    case 'liveReset':
      live.layout = null;
      live.samples = [];
      return null;
    case 'liveExtract':
      return extractLive(request.frame);
  }
};

// Requests are handled one at a time: ONNX Runtime Web cannot run two sessions at once, and the
// live layout state must see frames in order.
const enqueue = createSerialQueue();
self.addEventListener('message', (event: MessageEvent<ExtractRequest>) => {
  const request = event.data;
  enqueue(async () => {
    try {
      post({ id: request.id, result: await handle(request) });
    } catch (error) {
      post({ id: request.id, error: toErrorEnvelope(error) });
    }
  });
});
