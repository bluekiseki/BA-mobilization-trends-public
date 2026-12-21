import { describe, expect, it } from 'vitest';
import { connectedComponents, median, reshapeBox } from './image';

describe('image primitives', () => {
  it('computes odd and even medians like numpy', () => {
    expect(median([9, 1, 5])).toBe(5);
    expect(median([4, 1, 3, 2])).toBe(2.5);
  });

  it('finds 8-connected components and bounds', () => {
    const mask = new Uint8Array([1, 1, 0, 0, 0, 1, 0, 1, 0, 0, 1, 1]);
    const components = connectedComponents(mask, 4, 3);
    expect(components).toHaveLength(1);
    expect(components[0]).toMatchObject({ x: 0, y: 0, width: 4, height: 3, area: 6 });
  });

  it('reshapes a box around its centre to a target aspect', () => {
    const box = reshapeBox({ x: 10, y: 20, width: 88, height: 90 }, 304 / 240, 1.1);
    expect(box.height).toBeCloseTo(99);
    expect(box.width / box.height).toBeCloseTo(304 / 240);
    expect(box.x + box.width / 2).toBeCloseTo(54);
    expect(box.y + box.height / 2).toBeCloseTo(65);
  });
});
