// Reads live-preview crops off the main thread, so icon matching and quantity OCR never stall the page or frame tracking.
import { loadBrowserReaders } from './videoBrowserModels';
import type { PreviewReaderRequest, PreviewReaderResponse } from './previewReader.protocol';

const send = (message: PreviewReaderResponse): void => {
  self.postMessage(message);
};

// Models load once, as soon as the worker starts; the first batch waits for them.
const readers = loadBrowserReaders();
let queue: Promise<void> = Promise.resolve();

self.addEventListener('message', (event: MessageEvent<PreviewReaderRequest>) => {
  const request = event.data;
  if (request.type !== 'read') return;
  queue = queue.then(async () => {
    try {
      const { readIcon, readQuantity } = await readers;
      for (const job of request.jobs) {
        const image = { data: new Uint8Array(job.data), width: job.width, height: job.height };
        // Each result is posted on its own so cells appear as soon as they are read.
        send({ type: 'result', id: job.id, icon: readIcon(image, job.cell), quantity: readQuantity(image, job.cell) });
      }
      send({ type: 'done' });
    } catch (error) {
      send({ type: 'error', message: error instanceof Error ? error.message : String(error) });
    }
  });
});
