import type { IconRecognition, QuantityRecognition, VideoCell } from './videoRecognition';
import type { RgbaImage } from './gridDetector';
import type { PreviewReaderRequest, PreviewReaderResponse } from './previewReader.protocol';

export interface PreviewReaderCallbacks {
  onResult: (id: number, icon: IconRecognition, quantity: QuantityRecognition) => void;
  /** The last batch is fully read; a new one can be sent. */
  onIdle: () => void;
  /** The worker failed; it is disposed and live previews must be read on the main thread again. */
  onError: (error: Error) => void;
}

export interface PreviewReader {
  readonly busy: boolean;
  read: (jobs: readonly { id: number; image: RgbaImage; cell: VideoCell }[]) => void;
  dispose: () => void;
}

/** Starts the live-preview reader worker, or returns null when workers are unavailable. One batch is in flight at a time. */
export function createPreviewReader(callbacks: PreviewReaderCallbacks): PreviewReader | null {
  if (typeof Worker === 'undefined') return null;
  let worker: Worker;
  try {
    worker = new Worker(new URL('./previewReader.worker.ts', import.meta.url), { type: 'module' });
  } catch (error) {
    console.warn('Live preview worker is unavailable; reading on the main thread.', error);
    return null;
  }
  let busy = false;
  let disposed = false;
  const fail = (error: Error): void => {
    if (disposed) return;
    reader.dispose();
    callbacks.onError(error);
  };
  worker.addEventListener('message', (event: MessageEvent<PreviewReaderResponse>) => {
    if (disposed) return;
    const message = event.data;
    if (message.type === 'result') callbacks.onResult(message.id, message.icon, message.quantity);
    else if (message.type === 'done') {
      busy = false;
      callbacks.onIdle();
    } else fail(new Error(message.message));
  });
  worker.addEventListener('error', (event) => fail(new Error(event.message || 'Live preview worker failed.')));
  const reader: PreviewReader = {
    get busy() {
      return busy;
    },
    read(jobs) {
      if (disposed || jobs.length === 0) return;
      busy = true;
      // Copy the pixels: the stored crops stay with the recognizer for the final pass.
      const payload = jobs.map(({ id, image, cell }) => ({ id, data: new Uint8Array(image.data).buffer, width: image.width, height: image.height, cell }));
      const request: PreviewReaderRequest = { type: 'read', jobs: payload };
      worker.postMessage(
        request,
        payload.map((job) => job.data),
      );
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      busy = false;
      worker.terminate();
    },
  };
  return reader;
}
