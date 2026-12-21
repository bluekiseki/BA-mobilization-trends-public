import { describe, expect, it } from 'vitest';
import { createKeyframeRanges } from './videoDecoder.client';

describe('WASM decoder keyframe ranges', () => {
  it('creates ordered, exclusive ranges at keyframe boundaries', () => {
    expect(createKeyframeRanges([0, 2, 4, 6, 8, 10], 12, 3)).toEqual([{ startSeconds: 0, endSeconds: 4 }, { startSeconds: 4, endSeconds: 8 }, { startSeconds: 8 }]);
  });

  it('uses one unbounded session when there is only one worker', () => {
    expect(createKeyframeRanges([0, 4], 8, 1)).toEqual([{ startSeconds: 0 }]);
  });
});
