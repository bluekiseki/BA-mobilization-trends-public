import { describe, expect, it } from 'vitest';
import { allocateGifts, type GiftAllocationInput } from './giftAllocation';

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function filledBy(input: GiftAllocationInput, counts: number[][]) {
  return input.deficits.reduce(
    (sum, d, s) =>
      sum +
      Math.min(
        d,
        counts.reduce((e, row, g) => e + row[s] * input.value[g][s], 0),
      ),
    0,
  );
}

function expectValid(input: GiftAllocationInput, counts: number[][]) {
  counts.forEach((row, g) => {
    for (const k of row) expect(Number.isInteger(k) && k >= 0).toBe(true);
    expect(row.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(input.owned[g]);
  });
}

function brute({ deficits, owned, value }: GiftAllocationInput): number {
  const received = deficits.map(() => 0);
  let best = 0;
  const rec = (g: number, s: number, left: number) => {
    if (g === owned.length) {
      best = Math.max(
        best,
        deficits.reduce((sum, d, i) => sum + Math.min(d, received[i]), 0),
      );
      return;
    }
    if (s === deficits.length - 1) {
      received[s] += left * value[g][s];
      rec(g + 1, 0, owned[g + 1] ?? 0);
      received[s] -= left * value[g][s];
      return;
    }
    for (let k = 0; k <= left; k++) {
      received[s] += k * value[g][s];
      rec(g, s + 1, left - k);
      received[s] -= k * value[g][s];
    }
  };
  rec(0, 0, owned[0] ?? 0);
  return best;
}

describe('allocateGifts', () => {
  it('gives a gift to the student it fills more, not to the one it is worth most to', () => {
    // X needs 180, Y needs 240. Highest-value-first would hand C to X (240, 60 wasted) and D to Y (120).
    const input = {
      deficits: [180, 240],
      owned: [1, 1],
      value: [
        [240, 180],
        [180, 120],
      ],
    };
    const result = allocateGifts(input);
    expect(result.filled).toBe(360);
    expect(result.counts).toEqual([
      [0, 1],
      [1, 0],
    ]);
  });

  it('skips students already at the goal and gifts nobody can use', () => {
    const input = {
      deficits: [0, 100],
      owned: [5, 0],
      value: [
        [60, 60],
        [240, 240],
      ],
    };
    const result = allocateGifts(input);
    expect(result.counts).toEqual([
      [0, 2],
      [0, 0],
    ]);
    expect(result.filled).toBe(100);
    expect(allocateGifts({ deficits: [0], owned: [3], value: [[20]] }).filled).toBe(0);
  });

  it('stays within one gift of the true optimum on small random inputs', () => {
    const values = [20, 40, 60, 80, 120, 180, 240];
    for (let seed = 1; seed <= 400; seed++) {
      const r = rng(seed);
      const ri = (lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
      const S = ri(2, 3);
      const G = ri(2, 4);
      const input = {
        deficits: Array.from({ length: S }, () => ri(1, 40) * 10),
        owned: Array.from({ length: G }, () => ri(0, 4)),
        value: Array.from({ length: G }, () => Array.from({ length: S }, () => values[ri(0, values.length - 1)])),
      };
      const result = allocateGifts(input);
      const optimum = brute(input);
      expectValid(input, result.counts);
      expect(result.filled).toBe(filledBy(input, result.counts));
      expect(result.filled).toBeLessThanOrEqual(optimum);
      expect(result.upperBound).toBeGreaterThanOrEqual(optimum - 1e-6);
      expect(optimum - result.filled).toBeLessThanOrEqual(240);
    }
  });

  it('handles a full roster quickly and close to the upper bound', () => {
    const r = rng(7);
    const ri = (lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
    const S = 40;
    const value: number[][] = [];
    const owned: number[] = [];
    for (let g = 0; g < 36; g++) {
      value.push(Array.from({ length: S }, () => [20, 20, 20, 40, 40, 60, 80][ri(0, 6)]));
      owned.push(ri(0, 80));
    }
    for (let g = 0; g < 12; g++) {
      value.push(Array.from({ length: S }, () => [120, 120, 180, 240][ri(0, 3)]));
      owned.push(ri(0, 20));
    }
    const input = { deficits: Array.from({ length: S }, () => ri(100, 20000)), owned, value };
    const start = performance.now();
    const result = allocateGifts(input);
    const ms = performance.now() - start;
    expectValid(input, result.counts);
    expect(result.upperBound - result.filled).toBeLessThanOrEqual(240);
    expect(ms).toBeLessThan(500);
  });
});
