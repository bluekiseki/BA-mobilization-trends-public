import type { RpcMessage } from '../core/workerRpc';
import type { ModelLoadMessages } from './modelLoader.client';
import type { ExtractionTiming, FixedLayout, StudentRecord, StudentResult } from './types';

// Pixels travel as a transferable buffer; the worker rebuilds the ImageData. At least one of
// `blob` (JPEG) and `pixels` is set: without pixels the worker decodes the JPEG, without a JPEG
// it encodes one for the review preview.
export interface FramePayload {
  frameIndex: number;
  time: number;
  blob?: Blob;
  pixels?: { width: number; height: number; data: Uint8ClampedArray<ArrayBuffer> };
}

export type ExtractRequest =
  | { id: number; action: 'load'; messages: ModelLoadMessages }
  | { id: number; action: 'database'; database: StudentRecord[] }
  | { id: number; action: 'extract'; frame: FramePayload; layout: FixedLayout | null }
  | { id: number; action: 'liveReset' }
  | { id: number; action: 'liveExtract'; frame: FramePayload };

export interface ExtractOutput {
  // null: the frame is not a student profile screen (live scans only).
  result: StudentResult | null;
  timing: ExtractionTiming | null;
  // Set on the frame that locked the live layout.
  votedLayout?: number;
  // The frame's JPEG (encoded in the worker when only pixels were sent), for the review preview.
  blob: Blob;
}

export type ExtractEvent = { id: number; event: 'progress'; step: string; percent: number } | { id: number; event: 'log'; message: string };

export type ExtractResponse = RpcMessage<ExtractEvent, ExtractOutput | null>;
