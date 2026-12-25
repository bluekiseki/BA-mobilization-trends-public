// Main-thread side of extract.worker.ts: model loading and student extraction run in the worker.
import type { ModelLoadMessages } from './modelLoader.client';
import { createWorkerRpc } from '../core/workerRpc';
import type { ExtractEvent, ExtractOutput, ExtractRequest, FramePayload } from './extractProtocol';
import type { CandidateFrame, FixedLayout, StudentRecord } from './types';

interface Callbacks {
  onProgress?: (step: string, percent: number) => void;
  onLog?: (message: string) => void;
}

let loaded = false;
let loadingPromise: Promise<void> | null = null;
let sentDatabase: StudentRecord[] | null = null;

const { call } = createWorkerRpc<ExtractRequest, ExtractEvent, ExtractOutput | null, Callbacks>({
  create: () => new Worker(new URL('./extract.worker.ts', import.meta.url), { type: 'module' }),
  crashMessage: 'Student scanner worker crashed',
  onEvent: (message, callbacks) => {
    if (message.event === 'progress') callbacks.onProgress?.(message.step, message.percent);
    else callbacks.onLog?.(message.message);
  },
  onCrash: () => {
    loaded = false;
    loadingPromise = null;
    sentDatabase = null;
  },
});

export function isModelsLoaded(): boolean {
  return loaded;
}

export function loadAllModels(onProgress: (step: string, percent: number) => void, onLog: (msg: string) => void, messages: ModelLoadMessages): Promise<void> {
  loadingPromise ??= call({ action: 'load', messages }, { onProgress, onLog }).then(
    () => {
      loaded = true;
    },
    (error: unknown) => {
      loadingPromise = null;
      throw error;
    },
  );
  return loadingPromise;
}

// The roster is sent once per array, not with every frame.
function ensureDatabase(database: StudentRecord[]): void {
  if (database === sentDatabase) return;
  sentDatabase = database;
  void call({ action: 'database', database }, {}).catch(() => {
    sentDatabase = null;
  });
}

// `image` is transferred to the worker and unusable afterwards. Without it the worker decodes
// `blob`; without `blob` it encodes the JPEG itself.
function framePayload(frameIndex: number, time: number, image: ImageData | null, blob: Blob | null): { frame: FramePayload; transfer: Transferable[] } {
  const frame: FramePayload = { frameIndex, time, blob: blob ?? undefined };
  if (!image) return { frame, transfer: [] };
  return { frame: { ...frame, pixels: { width: image.width, height: image.height, data: image.data } }, transfer: [image.data.buffer] };
}

// The worker's object URL is not shared; the preview URL is made here from the frame's JPEG.
function withPreview(output: ExtractOutput | null): ExtractOutput {
  if (!output) throw new Error('Student scanner worker returned no result');
  if (output.result) output.result.previewUrl = URL.createObjectURL(output.blob);
  return output;
}

export async function extractInWorker(candidate: CandidateFrame, image: ImageData | null, database: StudentRecord[], layout: FixedLayout | null): Promise<ExtractOutput> {
  ensureDatabase(database);
  const { frame, transfer } = framePayload(candidate.frameIndex, candidate.time, image, candidate.blob);
  return withPreview(await call({ action: 'extract', frame, layout }, {}, transfer));
}

export async function resetLiveLayout(): Promise<void> {
  await call({ action: 'liveReset' }, {});
}

// Posts the frame synchronously (so frames reach the worker in call order) and resolves with its result.
export function extractLiveInWorker(frameIndex: number, time: number, image: ImageData | null, blob: Blob | null, database: StudentRecord[]): Promise<ExtractOutput> {
  ensureDatabase(database);
  const { frame, transfer } = framePayload(frameIndex, time, image, blob);
  return call({ action: 'liveExtract', frame }, {}, transfer).then(withPreview);
}
