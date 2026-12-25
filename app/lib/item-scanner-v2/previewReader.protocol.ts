import type { IconRecognition, QuantityRecognition, VideoCell } from './videoRecognition';

/** One cell crop to read for the live preview; `data` is a copy of the crop's RGBA pixels. */
export interface PreviewReadJob {
  id: number;
  data: ArrayBuffer;
  width: number;
  height: number;
  cell: VideoCell;
}

export type PreviewReaderRequest = { type: 'read'; jobs: PreviewReadJob[] };

export type PreviewReaderResponse = { type: 'result'; id: number; icon: IconRecognition; quantity: QuantityRecognition } | { type: 'done' } | { type: 'error'; message: string };
