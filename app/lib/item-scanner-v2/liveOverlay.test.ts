import { describe, expect, it } from 'vitest';
import { buildLiveOverlay, quantityValue } from './liveOverlay';
import type { VideoObservation, VideoRecognitionResult } from './videoRecognition';

const observation = (id: number, x: number, y: number): VideoObservation => ({
  id,
  row: 0,
  col: id,
  cell: { x, y, w: 40, h: 30 },
});

const result = (id: number, text: string | null, uncertain = false, iconConfidence = 0.9): VideoRecognitionResult => ({
  id,
  row: 0,
  col: id,
  icon: 'Item_1',
  iconConfidence,
  text,
  quantityConfidence: 0.8,
  iconAttempts: 1,
  quantityAttempts: 1,
  sourceFrameIndices: [2],
  iconSourceFrameIndices: [2],
  quantitySourceFrameIndices: [2],
  iconUnresolved: uncertain,
  quantityUnresolved: false,
});

describe('buildLiveOverlay', () => {
  it('uses current observation coordinates and cached recognition values', () => {
    expect(buildLiveOverlay(640, 360, [observation(7, 12, 24)], [result(7, 'x1,234')])).toEqual({
      width: 640,
      height: 360,
      cells: [{ id: 7, x: 12, y: 24, width: 40, height: 30, quantity: 1234, uncertain: false }],
    });
  });

  it('marks missing results uncertain and clears empty frames', () => {
    expect(buildLiveOverlay(640, 360, [observation(8, 1, 2)], [])?.cells[0].uncertain).toBe(true);
    expect(buildLiveOverlay(640, 360, [observation(9, 1, 2)], [result(9, '5', false, 0.7)])?.cells[0].uncertain).toBe(true);
    expect(buildLiveOverlay(640, 360, [], [])).toBeNull();
  });
});

describe('quantityValue', () => {
  it('reads a trailing K as thousands', () => {
    expect(quantityValue('x12K')).toBe(12000);
    expect(quantityValue('x345')).toBe(345);
    expect(quantityValue(null)).toBeNull();
  });
});
