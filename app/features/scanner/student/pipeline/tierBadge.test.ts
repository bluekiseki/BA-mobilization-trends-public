import { describe, expect, it } from 'vitest';
import { badgeBlueFraction, NO_BADGE_BLUE_FRACTION, resizeBadgeBgr, softmax, TIER_BADGE_HEIGHT, TIER_BADGE_WIDTH } from './tierBadge';

const solid = (width: number, height: number, [r, g, b]: [number, number, number]) => {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i += 1) data.set([r, g, b, 255], i * 4);
  return { width, height, data, colorSpace: 'srgb' } as ImageData;
};

describe('tier badge preprocessing', () => {
  it('keeps a solid colour and swaps to BGR order, for both down- and up-scaling', () => {
    for (const [w, h] of [
      [144, 64],
      [36, 16],
      [53, 21],
    ]) {
      const out = resizeBadgeBgr(solid(w, h, [10, 120, 230]));
      expect(out).toHaveLength(TIER_BADGE_WIDTH * TIER_BADGE_HEIGHT * 3);
      expect([out[0], out[1], out[2]]).toEqual([230, 120, 10]);
      expect([out[out.length - 3], out[out.length - 2], out[out.length - 1]]).toEqual([230, 120, 10]);
    }
  });
  it('averages by area when downscaling by an integer factor', () => {
    const image = solid(144, 64, [0, 0, 0]);
    for (let y = 0; y < 64; y += 1) for (let x = 0; x < 144; x += 1) if (x % 2 === 0) image.data.set([200, 200, 200, 255], (y * 144 + x) * 4);
    expect(resizeBadgeBgr(image)[0]).toBe(100);
  });
  it('tells a blue badge from an empty slot', () => {
    expect(badgeBlueFraction(resizeBadgeBgr(solid(60, 28, [40, 110, 220])))).toBeGreaterThan(0.9);
    expect(badgeBlueFraction(resizeBadgeBgr(solid(60, 28, [235, 235, 238])))).toBeLessThan(NO_BADGE_BLUE_FRACTION);
    expect(badgeBlueFraction(resizeBadgeBgr(solid(60, 28, [150, 150, 150])))).toBe(0);
    expect(badgeBlueFraction(resizeBadgeBgr(solid(60, 28, [220, 60, 40])))).toBe(0);
  });
  it('softmax sums to one and keeps the order', () => {
    const p = softmax([1, 3, 2]);
    expect(p.reduce((a, b) => a + b, 0)).toBeCloseTo(1);
    expect(p.indexOf(Math.max(...p))).toBe(1);
  });
});
