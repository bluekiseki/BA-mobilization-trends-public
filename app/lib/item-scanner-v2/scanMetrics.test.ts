import { describe, expect, it } from 'vitest';
import { calculateVideoEstimate, cumulativeElapsedMs } from './scanMetrics';

describe('calculateVideoEstimate', () => {
  it('estimates remaining video time from measured processing speed', () => {
    expect(calculateVideoEstimate(true, 10, 30, 5_000)).toEqual({ videoSpeed: 2, etaMs: 10_000 });
  });

  it('keeps ETA unknown for streams and videos with unknown duration', () => {
    expect(calculateVideoEstimate(true, 10, null, 5_000)).toEqual({ videoSpeed: 2, etaMs: null });
  });

  it('does not report image speed or ETA', () => {
    expect(calculateVideoEstimate(false, 10, 30, 5_000)).toEqual({ videoSpeed: null, etaMs: null });
  });

  it('waits for a meaningful media interval before showing ETA', () => {
    expect(calculateVideoEstimate(true, 0.5, 30, 5_000)).toEqual({ videoSpeed: 0.1, etaMs: null });
  });
});

describe('cumulativeElapsedMs', () => {
  it('adds active time across batches without counting the idle gap', () => {
    const afterFirstBatch = cumulativeElapsedMs(0, 1_000, 4_000);
    expect(cumulativeElapsedMs(afterFirstBatch, 20_000, 23_000)).toBe(6_000);
  });

  it('does not change elapsed time while no batch is active', () => {
    expect(cumulativeElapsedMs(6_000, null, 50_000)).toBe(6_000);
  });
});
