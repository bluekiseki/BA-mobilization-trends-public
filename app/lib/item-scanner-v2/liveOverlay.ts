import type { VideoObservation, VideoRecognitionResult } from './videoRecognition.ts';
import { needsIconReview, passesIconDiscardThreshold } from './recognitionPolicy';

export interface LiveOverlayCell {
  id: number;
  x: number;
  y: number;
  width: number;
  height: number;
  quantity: number | null;
  uncertain: boolean;
}

export interface LiveOverlay {
  width: number;
  height: number;
  cells: LiveOverlayCell[];
}

export function quantityValue(text: string | null): number | null {
  if (!text) return null;
  const normalized = text.replace(/[０-９]/g, (digit) => String(digit.charCodeAt(0) - 0xff10));
  const digits = normalized.replace(/[^0-9]/g, '');
  // A trailing "K" (e.g. "x12K") means thousands.
  const value = Number(digits) * (/K\s*$/i.test(normalized) ? 1000 : 1);
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

export function buildLiveOverlay(width: number, height: number, observations: VideoObservation[], results: readonly VideoRecognitionResult[]): LiveOverlay | null {
  if (observations.length === 0) return null;
  const resultsById = new Map(results.map((result) => [result.id, result]));
  return {
    width,
    height,
    cells: observations.map((observation) => {
      const result = resultsById.get(observation.id);
      return {
        id: observation.id,
        x: observation.cell.x,
        y: observation.cell.y,
        width: observation.cell.w,
        height: observation.cell.h,
        quantity: quantityValue(result?.text ?? null),
        uncertain:
          !result ||
          !passesIconDiscardThreshold(result.iconConfidence, result.iconMargin) ||
          needsIconReview(result.iconConfidence, result.iconMargin) ||
          result.iconUnresolved ||
          result.quantityUnresolved,
      };
    }),
  };
}
